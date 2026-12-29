# TrafficLightCompiler

[![Python](https://img.shields.io/badge/Python-3.12-blue.svg)](https://www.python.org/)
[![Parser](https://img.shields.io/badge/Parser-ANTLR_4.13.2-DD0031.svg)](https://www.antlr.org/)
[![Frontend](https://img.shields.io/badge/GUI-Vite_%2B_TypeScript_%2B_Konva-646CFF.svg)](https://vite.dev/)
[![Server](https://img.shields.io/badge/Server-Python_http.server-3776AB.svg)](run_gui.py)
[![Output](https://img.shields.io/badge/Output-Moore_FSM_%2B_JSON-2E7D32.svg)](docs/prezentacja.md#10-co-na-wyjściu-yesno-czy-generowanie-kodu-oba)
[![Tests](https://img.shields.io/badge/Tests-unittest_%2B_64--scenario_sim-0A9EDC.svg)](run_tests.bat)
[![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF.svg)](.github/workflows/ci.yml)
[![Docker](https://img.shields.io/badge/Deploy-Docker-2496ED.svg)](Dockerfile)
[![License](https://img.shields.io/badge/License-Academic-yellow.svg)](LICENSE)

Kompilator języka dziedzinowego (DSL) do opisu sygnalizacji świetlnej (samochody, piesi, tramwaje, kolej). Sprawdza brak kolizji w cyklu i generuje automat Moore'a oraz sterownik w Pythonie. Projekt z przedmiotu Języki formalne i kompilatory 2.

## Dokumentacja

* [Szczegółowe omówienie](docs/prezentacja.md): założenia projektu, język i gramatyka, generowanie parsera w ANTLR, etapy kompilacji z fragmentami kodu, reguły semantyczne i dowód bezkolizyjności, automat Moore'a i format JSON.
* [Przykłady](examples/): programy `.traffic`.

## Uruchomienie

Wymagania: Python 3.12, Node.js 22 (tylko do zbudowania GUI).

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Kompilacja z linii poleceń:

```powershell
python compiler.py examples/rondo_autorskie.traffic -o sterownik.py
python sterownik.py --dry-run
python compiler.py examples/rondo_autorskie.traffic --dfa-json automat.json
```

Kod wyjścia `0` oznacza program poprawny i bezkolizyjny, `1` błąd (z numerem linii i przyczyną).

GUI z symulatorem 2D (`http://localhost:8000`):

```powershell
cd gui
npm install
npm run build
cd ..
python run_gui.py
```

Testy:

```powershell
python -m unittest discover -s tests -v
cd gui; npm test
```

Regeneracja parsera po zmianie `grammar/TrafficLight.g4` (wymaga Javy): `.\generate_parser.ps1`

## Licencja

Projekt akademicki, szczegóły w pliku [LICENSE](LICENSE).
