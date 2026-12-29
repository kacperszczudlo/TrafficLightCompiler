"""Kompilator TrafficLight DSL: punkt wejścia CLI i funkcja używana przez GUI oraz testy.

Przetwarza program `.traffic` w pięciu etapach: lekser, parser, AST,
weryfikacja semantyczna i generacja automatu Moore'a wraz ze sterownikiem.
"""

import json
import sys
import argparse
from typing import Any, Dict, List, Optional, Tuple, TypedDict

from antlr4 import InputStream, CommonTokenStream
from antlr4.error.ErrorListener import ErrorListener

from src.generated.TrafficLightLexer import TrafficLightLexer
from src.generated.TrafficLightParser import TrafficLightParser
from src.ast_builder import AstBuilderVisitor
from src.semantic_validator import SemanticValidator, SemanticError
from src.dfa_generator import DfaGenerator
from src.code_generator import PythonCodeGenerator


class CompileResult(TypedDict):
    """Wynik kompilacji zwracany przez `compile_source_string`.

    Attributes:
        valid: True, gdy program jest poprawny i bezkolizyjny (VALID: YES).
        error_type: Nazwa klasy błędu, np. "SyntaxError" albo
            "CollisionConflictException". None, gdy `valid` jest True.
        error_message: Opis błędu z numerem linii. None, gdy `valid` jest True.
        logs: Komunikaty kolejnych etapów kompilacji, ostatni to werdykt.
        dfa: Automat Moore'a (IR). None przy błędzie leksykalnym lub
            składniowym, dostępny także przy błędzie semantycznym.
        target_code: Kod sterownika Pythona. None, gdy `valid` jest False.
    """

    valid: bool
    error_type: Optional[str]
    error_message: Optional[str]
    logs: List[str]
    dfa: Optional[Dict[str, Any]]
    target_code: Optional[str]


class CompilerErrorListener(ErrorListener):
    """Zbiera błędy leksera i parsera ANTLR zamiast wypisywać je na konsolę.

    Attributes:
        errors: Sformatowane komunikaty błędów w kolejności zgłoszenia.
    """

    def __init__(self) -> None:
        """Tworzy listener z pustą listą błędów."""
        super().__init__()
        self.errors: List[str] = []

    def syntaxError(self, recognizer, offendingSymbol, line: int, column: int, msg: str, e) -> None:
        """Zapisuje błąd zgłoszony przez ANTLR.

        Args:
            recognizer: Lekser albo parser, który zgłosił błąd.
            offendingSymbol: Token powodujący błąd (może być None).
            line: Numer linii błędu, liczony od 1.
            column: Numer kolumny błędu, liczony od 0.
            msg: Opis błędu wygenerowany przez ANTLR.
            e: Wyjątek ANTLR związany z błędem (może być None).
        """
        self.errors.append(f"Błąd składniowy [linia {line}:{column}]: {msg}")


def compile_source_string(source_code: str) -> CompileResult:
    """Kompiluje program `.traffic` przekazany jako tekst.

    Uruchamia pięć etapów: lekser, parser, budowę AST, weryfikację
    semantyczną i generację automatu oraz sterownika. Błąd leksykalny lub
    składniowy kończy kompilację bez AST. Błąd semantyczny blokuje kod
    sterownika, ale zwraca automat, żeby GUI mogło zasymulować usterkę.

    Args:
        source_code: Pełny tekst programu w języku TrafficLight DSL.

    Returns:
        Słownik `CompileResult` ze statusem, typem i opisem błędu, logami,
        automatem Moore'a oraz kodem sterownika. Funkcja nie zgłasza
        wyjątków dla błędnych programów, błąd opisuje `error_type`. Gdy
        `source_code` nie jest tekstem, `error_type` to "TypeError".
    """
    logs: List[str] = []

    def log(msg: str) -> None:
        logs.append(msg)

    if not isinstance(source_code, str):
        message = f"Kod źródłowy musi być tekstem (str), otrzymano: {type(source_code).__name__}."
        log(f"[!] {message}")
        log("[-] VALID: NO: nieprawidłowy typ danych wejściowych (TypeError).")
        return {
            "valid": False,
            "error_type": "TypeError",
            "error_message": message,
            "logs": logs,
            "dfa": None,
            "target_code": None
        }

    log("[1/5] Skanowanie leksykalne (Lexer)...")
    input_stream = InputStream(source_code)
    lexer = TrafficLightLexer(input_stream)
    lexer_error_listener = CompilerErrorListener()
    lexer.removeErrorListeners()
    lexer.addErrorListener(lexer_error_listener)

    stream = CommonTokenStream(lexer)

    log("[2/5] Analiza składniowa (Parser)...")
    parser = TrafficLightParser(stream)
    parser_error_listener = CompilerErrorListener()
    parser.removeErrorListeners()
    parser.addErrorListener(parser_error_listener)

    tree = parser.program()

    all_syntax_errors = lexer_error_listener.errors + parser_error_listener.errors
    if all_syntax_errors:
        for err in all_syntax_errors:
            log(f"[!] {err}")
        log(f"[-] VALID: NO: błąd składniowy (SyntaxError: {len(all_syntax_errors)} błędów).")
        return {
            "valid": False,
            "error_type": "SyntaxError",
            "error_message": "\n".join(all_syntax_errors),
            "logs": logs,
            "dfa": None,
            "target_code": None
        }

    log("[3/5] Budowa abstrakcyjnego drzewa składniowego (AST)...")
    ast_builder = AstBuilderVisitor()
    ast = ast_builder.visit(tree)
    log(f"      Zbudowano węzeł: '{ast.name}' ({len(ast.directions)} kierunków, {len(ast.steps)} kroków cyklu)")

    log("[4/5] Weryfikacja semantyczna i dowód bezkolizyjności...")
    validator = SemanticValidator()
    is_valid = True
    sem_error_type: Optional[str] = None
    sem_error_msg: Optional[str] = None

    try:
        validator.validate(ast)
        log("      Weryfikacja zakończona SUKCESEM (brak kolizji, poprawne fazy i czasy).")
    except SemanticError as e:
        is_valid = False
        sem_error_type = e.__class__.__name__
        sem_error_msg = str(e)
        log(f"[!] BŁĄD SEMANTYCZNY: {sem_error_msg}")

    log("[5/5] Generowanie modelu automatu Moore'a (IR)...")
    dfa_dict = DfaGenerator.generate(ast)
    target_code: Optional[str] = None

    if not is_valid:
        log("      [*] Wygenerowano model DFA, aby można było zobaczyć usterkę w symulacji.")
        log("      [!] Generowanie kodu sterownika zablokowane.")
        log("[-] VALID: NO: program narusza reguły bezpieczeństwa.")
    else:
        target_code = PythonCodeGenerator.generate_from_dfa(dfa_dict)
        log(f"      Wygenerowano automat DFA z {len(dfa_dict.get('states', []))} stanami.")
        log("      Wygenerowano autonomiczny sterownik Python.")
        log("[+] VALID: YES: program spełnia wszystkie kryteria bezpieczeństwa.")

    return {
        "valid": is_valid,
        "error_type": sem_error_type,
        "error_message": sem_error_msg,
        "logs": logs,
        "dfa": dfa_dict,
        "target_code": target_code
    }


def compile_traffic(
    source_path: str,
    output_target_path: Optional[str] = None,
    dfa_json_path: Optional[str] = None,
    verbose: bool = False,
) -> Tuple[bool, Optional[CompileResult]]:
    """Kompiluje plik `.traffic` i zapisuje wyniki na dysk.

    Wypisuje logi kompilacji na konsolę, a ich ostatnią linią jest werdykt
    `VALID: YES` albo `VALID: NO`. Gdy program jest błędny, nic nie
    zapisuje. Bez `output_target_path` i `dfa_json_path` wypisuje automat
    jako JSON na konsolę.

    Args:
        source_path: Ścieżka do pliku źródłowego `.traffic`.
        output_target_path: Ścieżka zapisu sterownika Pythona, np.
            "sterownik.py". None oznacza brak zapisu.
        dfa_json_path: Ścieżka zapisu automatu w formacie JSON. None
            oznacza brak zapisu.
        verbose: Czy wypisać automat JSON także przy zapisie do plików.

    Returns:
        Para `(sukces, wynik)`. Przy błędzie odczytu pliku wynik to None,
        przy błędzie kompilacji `(False, None)`, a przy sukcesie
        `(True, CompileResult)`.
    """
    print(f"[*] Wczytywanie pliku źródłowego: {source_path}")
    try:
        with open(source_path, "r", encoding="utf-8") as f:
            code = f.read()
    except (OSError, UnicodeDecodeError) as e:
        print(f"[!] Błąd odczytu pliku: {e}")
        return False, None

    result = compile_source_string(code)

    for line in result["logs"]:
        print(line)

    if not result["valid"]:
        return False, None

    if output_target_path and result["target_code"] is not None:
        with open(output_target_path, "w", encoding="utf-8") as f:
            f.write(result["target_code"])
        print(f"\n[+] Pomyślnie wygenerowano kod sterownika Python: {output_target_path}")

    if dfa_json_path:
        with open(dfa_json_path, "w", encoding="utf-8") as f:
            json.dump(result["dfa"], f, indent=2, ensure_ascii=False)
        print(f"[+] Zapisano model automatu DFA do: {dfa_json_path}")

    if verbose or (not output_target_path and not dfa_json_path):
        print("\n--- Reprezentacja pośrednia DFA (IR JSON) ---")
        print(json.dumps(result["dfa"], indent=2, ensure_ascii=False))

    return True, result


def main() -> None:
    """Obsługuje wywołanie z linii poleceń.

    Wczytuje argumenty, kompiluje plik i kończy proces kodem 1, gdy
    kompilacja się nie powiodła.
    """
    parser = argparse.ArgumentParser(description="TrafficLightCompiler - Kompilator języka sygnalizacji świetlnej")
    parser.add_argument("source", help="Ścieżka do pliku źródłowego .traffic")
    parser.add_argument("-o", "--output", help="Ścieżka do wyjściowego kodu sterownika Python (np. sterownik.py)", default=None)
    parser.add_argument("--dfa-json", help="Ścieżka do zapisu reprezentacji pośredniej IR w formacie JSON", default=None)
    parser.add_argument("-v", "--verbose", help="Wypisz szczegółowe informacje i model DFA na konsolę", action="store_true")

    args = parser.parse_args()
    success, _ = compile_traffic(args.source, args.output, args.dfa_json, args.verbose)
    if not success:
        sys.exit(1)


if __name__ == "__main__":
    main()
