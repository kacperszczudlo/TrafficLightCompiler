#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Serwer aplikacji GUI i symulatora TrafficLightCompiler.
Opiera się wyłącznie na standardowej bibliotece Pythona (http.server),
co gwarantuje zerową zależność od zewnętrznych bibliotek (brak konieczności instalowania czegokolwiek z pip).

Katalog projektu jest dodawany do `sys.path`, żeby import `compiler` działał
niezależnie od katalogu, z którego uruchomiono skrypt.
"""

import os
import sys
import json
import socket
import webbrowser
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from typing import Tuple
from urllib.parse import urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from compiler import compile_source_string

def resolve_gui_dir() -> str:
    """Zwraca katalog z produkcyjnym buildem GUI (`gui/dist`).

    Returns:
        Bezwzględna ścieżka do katalogu `gui/dist`.

    Raises:
        SystemExit: Gdy `gui/dist/index.html` nie istnieje, z instrukcją budowy.
    """
    dist_dir = os.path.join(BASE_DIR, "gui", "dist")
    if not os.path.isfile(os.path.join(dist_dir, "index.html")):
        raise SystemExit(
            "Brak gui/dist, zbuduj UI: cd gui && npm install && npm run build"
        )
    return dist_dir


class TrafficCompilerHandler(SimpleHTTPRequestHandler):
    """Serwuje statyczne GUI oraz API kompilatora.

    Endpointy: `GET /api/examples`, `GET /healthz`, `POST /api/compile`.
    Pozostałe ścieżki są plikami z `gui/dist`.
    """

    def __init__(self, *args, **kwargs) -> None:
        """Ustawia katalog statyczny na `gui/dist`."""
        super().__init__(*args, directory=resolve_gui_dir(), **kwargs)

    def end_headers(self) -> None:
        """Dodaje nagłówki wyłączające cache przeglądarki i kończy nagłówki."""
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def do_GET(self) -> None:
        """Obsługuje `/api/examples`, `/healthz`, `/` oraz pliki statyczne."""
        parsed = urlparse(self.path)

        if parsed.path == "/api/examples":
            self.handle_get_examples()
            return
        elif parsed.path == "/healthz":
            body = b'{"status":"ok"}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        elif parsed.path == "/" or parsed.path == "/index.html":
            self.path = "/index.html"
            return super().do_GET()
        else:
            return super().do_GET()

    def do_POST(self) -> None:
        """Obsługuje `POST /api/compile`, inne ścieżki dają błąd 404."""
        parsed = urlparse(self.path)

        if parsed.path == "/api/compile":
            self.handle_post_compile()
            return
        else:
            self.send_error(404, "Nieznany endpoint API")

    def handle_get_examples(self) -> None:
        """Zwraca JSON: nazwa pliku -> treść każdego `examples/*.traffic`.

        Nieczytelny plik daje w treści komentarz z opisem błędu.
        """
        examples_dir = os.path.join(BASE_DIR, "examples")
        examples_data = {}

        if os.path.exists(examples_dir):
            for filename in sorted(os.listdir(examples_dir)):
                if filename.endswith(".traffic"):
                    filepath = os.path.join(examples_dir, filename)
                    try:
                        with open(filepath, "r", encoding="utf-8") as f:
                            examples_data[filename] = f.read()
                    except Exception as e:
                        examples_data[filename] = f"// Błąd odczytu: {e}"

        response_body = json.dumps(examples_data, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(response_body)))
        self.end_headers()
        self.wfile.write(response_body)

    def handle_post_compile(self) -> None:
        """Kompiluje kod z ciała żądania i zwraca `CompileResult` jako JSON.

        Ciało żądania: `{"code": "<tekst programu>"}`. Odpowiedź 200 niesie
        wynik kompilacji (także gdy program jest błędny). Wyjątek serwera
        daje odpowiedź 500 z `error_type` równym "ServerException". Gdy
        ciało nie jest obiektem JSON albo `code` nie jest tekstem, odpowiedź
        to 400 z `error_type` równym "TypeError".
        """
        try:
            content_length = int(self.headers.get("Content-Length", 0))
            post_data = self.rfile.read(content_length).decode("utf-8")
            payload = json.loads(post_data)
            source_code = payload.get("code", "") if isinstance(payload, dict) else None

            if not isinstance(source_code, str):
                message = 'Ciało żądania musi być obiektem JSON z tekstowym polem "code".'
                err_data = {
                    "valid": False,
                    "error_type": "TypeError",
                    "error_message": message,
                    "logs": [f"[!] {message}"],
                    "dfa": None,
                    "target_code": None
                }
                response_body = json.dumps(err_data, ensure_ascii=False).encode("utf-8")
                self.send_response(400)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(response_body)))
                self.end_headers()
                self.wfile.write(response_body)
                return

            result = compile_source_string(source_code)

            response_body = json.dumps(result, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(response_body)))
            self.end_headers()
            self.wfile.write(response_body)

        except Exception as e:
            err_data = {
                "valid": False,
                "error_type": "ServerException",
                "error_message": f"Wewnętrzny błąd serwera: {str(e)}",
                "logs": [f"[!] Wyjątek serwera: {str(e)}"],
                "dfa": None,
                "target_code": None
            }
            response_body = json.dumps(err_data, ensure_ascii=False).encode("utf-8")
            self.send_response(500)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(response_body)))
            self.end_headers()
            self.wfile.write(response_body)

def find_free_port(preferred_ports: Tuple[int, ...] = (8000, 8080, 8888, 5000)) -> int:
    """Wybiera wolny port TCP na localhost.

    Args:
        preferred_ports: Porty sprawdzane po kolei.

    Returns:
        Pierwszy wolny port z listy, a gdy wszystkie są zajęte, port
        przydzielony przez system.
    """
    for port in preferred_ports:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("", 0))
        return s.getsockname()[1]

def main() -> None:
    """Uruchamia serwer GUI.

    Zmienne środowiskowe: `PORT` (tryb chmurowy, host 0.0.0.0), `HOST`.
    Przeglądarka otwiera się automatycznie tylko lokalnie, czyli bez `PORT`
    i bez opcji `--no-browser`. Ctrl+C zatrzymuje serwer.
    """
    env_port = os.environ.get("PORT")
    is_cloud = env_port is not None
    port = int(env_port) if env_port else find_free_port()
    host = os.environ.get("HOST") or ("0.0.0.0" if is_cloud else "127.0.0.1")
    server_address = (host, port)
    httpd = ThreadingHTTPServer(server_address, TrafficCompilerHandler)

    url = f"http://{host}:{port}" if is_cloud else f"http://localhost:{port}"
    static_root = resolve_gui_dir()
    print("=" * 70)
    print("TrafficLightCompiler: GUI i symulator (Vite + Konva)")
    print(f"[*] Serwer: {url}")
    print(f"[*] Statyczne: {static_root}")
    print("[*] Dev UI: cd gui && npm run dev (API nadal przez ten serwer)")
    print("[*] Ctrl+C: stop")
    print("=" * 70)

    if not is_cloud and "--no-browser" not in sys.argv:
        try:
            webbrowser.open(url)
        except Exception:
            pass

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n[*] Zatrzymywanie serwera GUI...")
        httpd.server_close()
        print("[+] Serwer zatrzymany.")

if __name__ == "__main__":
    main()
