# TrafficLight DSL: szczegółowe omówienie

## 1. Co chcemy osiągnąć: wizja

- **Problem.** Programy sterowników świateł pisze się ręcznie, w C albo dla sterowników PLC. Łatwo wtedy przez pomyłkę dać zielone dwóm kierunkom, których tory się przecinają.
- **Rozwiązanie.** Własny **język formalny** (DSL), w którym opisuje się skrzyżowanie, oraz **kompilator**, który:
  1. sprawdza, czy opis jest poprawny i bezpieczny, i odpowiada **YES albo NO**,
  2. przy YES **generuje kod** sterownika.

---

## 2. Co język ma zapisywać: mikroczynności

Program składa się z trzech sekcji:

| Sekcja | Co zapisuje | Przykład |
|---|---|---|
| `kierunki` | sygnalizatory i ich typy: pojazdy (synonim: samochody), piesi, tramwaje, kolej, rowery | `Wlot_Zachod: pojazdy;` |
| `kolizje` | pary kierunków, które nie mogą jechać naraz | `Wlot_Zachod <-> Wlot_Poludnie;` |
| `cykl` | kroki z czasem i stanami świateł, powtarzane w pętli | `krok(czas: 25s) { Wlot_Zachod: ZIELONE; Wlot_Wschod: ZIELONE; Wlot_Poludnie: CZERWONE; Wlot_Polnoc: CZERWONE; Tramwaj_Linia_WE: TRAM_JAZDA; Tramwaj_Linia_NS: TRAM_STOJ; Piesi_Przejscia: CZERWONE; }` |

Typy sygnalizatorów i wszystkie 13 stanów świateł:

| Typ | Dozwolone stany |
|---|---|
| `pojazdy`, `samochody`, `rowery` | `CZERWONE`, `CZERWONE_ZOLTE`, `ZIELONE`, `ZOLTE`, `ZOLTE_MIGAJACE`, `WYLACZONE` |
| `piesi` | `CZERWONE`, `ZIELONE`, `ZIELONE_MIGAJACE`, `WYLACZONE` |
| `tramwaje` | `TRAM_STOJ`, `TRAM_JAZDA`, `TRAM_UWAGA`, `WYLACZONE` |
| `kolej` | `PRZEJAZD_OTWARTY`, `PRZEJAZD_OSTRZEZENIE`, `PRZEJAZD_ZAMKNIETY`, `WYLACZONE` |

**Mikroczynność** to jedno przypisanie, czyli „ustaw sygnalizator w stan”: `Wlot_Zachod: ZIELONE;`

**Krok** to mikroczynności obowiązujące jednocześnie przez czas t. Krok musi ustawić stan każdego zadeklarowanego kierunku. Pierwszy krok cyklu ronda:

```
krok(czas: 25s) {
    Wlot_Zachod: ZIELONE;
    Wlot_Wschod: ZIELONE;
    Wlot_Poludnie: CZERWONE;
    Wlot_Polnoc: CZERWONE;
    Tramwaj_Linia_WE: TRAM_JAZDA;
    Tramwaj_Linia_NS: TRAM_STOJ;
    Piesi_Przejscia: CZERWONE;
}
```

**Cykl** to ciąg kroków; po ostatnim kroku wraca pierwszy. Cały cykl z pliku [examples/rondo_autorskie.traffic](../examples/rondo_autorskie.traffic) ma 7 kroków. Każdy wiersz tabeli to jeden krok, a każda kolumna to jeden sygnalizator:

| Krok | Czas | Wlot_Zachod | Wlot_Wschod | Wlot_Poludnie | Wlot_Polnoc | Tramwaj_Linia_WE | Tramwaj_Linia_NS | Piesi_Przejscia |
|---|---|---|---|---|---|---|---|---|
| 1 | 25s | ZIELONE | ZIELONE | CZERWONE | CZERWONE | TRAM_JAZDA | TRAM_STOJ | CZERWONE |
| 2 | 3s | ZOLTE | ZOLTE | CZERWONE | CZERWONE | TRAM_UWAGA | TRAM_STOJ | CZERWONE |
| 3 | 2s | CZERWONE | CZERWONE | CZERWONE_ZOLTE | CZERWONE_ZOLTE | TRAM_STOJ | TRAM_STOJ | CZERWONE |
| 4 | 22s | CZERWONE | CZERWONE | ZIELONE | ZIELONE | TRAM_STOJ | TRAM_JAZDA | CZERWONE |
| 5 | 3s | CZERWONE | CZERWONE | ZOLTE | ZOLTE | TRAM_STOJ | TRAM_UWAGA | CZERWONE |
| 6 | 15s | CZERWONE | CZERWONE | CZERWONE | CZERWONE | TRAM_STOJ | TRAM_STOJ | ZIELONE |
| 7 | 3s | CZERWONE_ZOLTE | CZERWONE_ZOLTE | CZERWONE | CZERWONE | TRAM_STOJ | TRAM_STOJ | CZERWONE |

Po kroku 7 sterownik wraca do kroku 1. Cały cykl trwa 73 s.

---

## 3. Język formalny: zamiana wizji na język formalny

### 3.1. Każde pojęcie z wizji dostaje konstrukcję w języku

| Pojęcie z wizji | Jak zapisujemy je w języku | Reguła gramatyki lub token |
|---|---|---|
| skrzyżowanie, czyli cały program | słowo `skrzyzowanie`, nazwa w cudzysłowie i trzy sekcje w klamrach | `intersection` |
| sygnalizator i jego typ | `Wlot_Zachod: pojazdy;` | `directionDef`, `signalType` |
| wszystkie sygnalizatory skrzyżowania | sekcja `kierunki` | `directionsSection` |
| para kierunków, które się wykluczają | `Wlot_Zachod <-> Wlot_Poludnie;` | `collisionDef` |
| relacja kolizji | sekcja `kolizje` (opcjonalna) | `collisionsSection` |
| mikroczynność | `Wlot_Zachod: ZIELONE;` | `stateAssignment` |
| stan światła | jedno z 13 słów, np. `ZIELONE` | `lightState` |
| czas trwania | `25s`, `500ms`, `2m` | token `TIME_LITERAL` |
| krok | `krok(czas: 25s)` i przypisania w klamrach | `stepDef` |
| cykl | sekcja `cykl` z krokami | `cycleSection` |
| nazwa sygnalizatora | `Wlot_Zachod` | token `ID` |
| nazwa skrzyżowania | `"Rondo_Autorskie"` | token `STRING_LITERAL` |

### 3.2. Alfabet i język

**Alfabet Σ** to 35 typów tokenów i `EOF`. Pełna lista:

| Grupa | Tokeny | Ile |
|---|---|---|
| słowa kluczowe | `skrzyzowanie`, `kierunki`, `kolizje`, `cykl`, `krok`, `czas` | 6 |
| typy sygnalizatorów | `pojazdy`, `samochody`, `piesi`, `tramwaje`, `kolej`, `rowery` | 6 |
| stany świateł | `CZERWONE`, `CZERWONE_ZOLTE`, `ZIELONE`, `ZOLTE`, `ZOLTE_MIGAJACE`, `WYLACZONE`, `ZIELONE_MIGAJACE`, `TRAM_STOJ`, `TRAM_JAZDA`, `TRAM_UWAGA`, `PRZEJAZD_OTWARTY`, `PRZEJAZD_OSTRZEZENIE`, `PRZEJAZD_ZAMKNIETY` | 13 |
| symbole | `{`, `}`, `(`, `)`, `:`, `;`, `<->` | 7 |
| tokeny zmienne (opisane wyrażeniami regularnymi) | `ID`: nazwa, np. `Wlot_Zachod`; `TIME_LITERAL`: czas, np. `25s`; `STRING_LITERAL`: tekst w cudzysłowie, np. `"Rondo_Autorskie"` | 3 |
| koniec pliku | `EOF` | 1 |

Razem 6 + 6 + 13 + 7 = 32 tokeny stałe i 3 tokeny zmienne, czyli 35 typów tokenów, oraz `EOF`.

- **Język L ⊆ Σ\*** to zbiór wszystkich poprawnie zbudowanych programów.
- L jest **nieskończony**, bo zawsze można dopisać kolejny krok. Nie da się go wypisać, więc potrzebny jest **skończony opis, czyli gramatyka**.

---

## 4. Gramatyka

Gramatyka jest w pliku [grammar/TrafficLight.g4](../grammar/TrafficLight.g4). Formalnie to **G = (N, T, P, S)**:
- **N**, nieterminale: 11 reguł parsera: `program`, `intersection`, `directionsSection`, `directionDef`, `signalType`, `collisionsSection`, `collisionDef`, `cycleSection`, `stepDef`, `stateAssignment`, `lightState`,
- **T**, terminale: 35 typów tokenów i `EOF`, wszystkie wypisane w rozdziale 3.2,
- **P**, produkcje: reguły z pliku, czyli 38 produkcji po rozpisaniu na BNF,
- **S**, symbol startowy: `program`.

**Reguły parsera**, czyli budowa programu z tokenów:

```antlr
// cały plik: jedno skrzyżowanie i koniec pliku
program           : intersection EOF ;
// skrzyżowanie: nazwa i trzy sekcje w stałej kolejności, kolizje są opcjonalne
intersection      : 'skrzyzowanie' STRING_LITERAL '{' directionsSection collisionsSection? cycleSection '}' ;
// sekcja kierunków: dowolnie wiele deklaracji
directionsSection : 'kierunki' '{' directionDef* '}' ;
// deklaracja kierunku, np. Wlot_Zachod: pojazdy;
directionDef      : ID ':' signalType ';' ;
// typ sygnalizatora
signalType        : 'pojazdy' | 'samochody' | 'piesi' | 'tramwaje' | 'kolej' | 'rowery' ;
// sekcja kolizji: dowolnie wiele par
collisionsSection : 'kolizje' '{' collisionDef* '}' ;
// para kolizyjna, np. Wlot_Zachod <-> Wlot_Poludnie;
collisionDef      : ID '<->' ID ';' ;
// sekcja cyklu: dowolnie wiele kroków
cycleSection      : 'cykl' '{' stepDef* '}' ;
// krok: czas trwania i przypisania stanów
stepDef           : 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' stateAssignment* '}' ;
// przypisanie stanu, czyli mikroczynność, np. Wlot_Zachod: ZIELONE;
stateAssignment   : ID ':' lightState ';' ;
// stan światła: 13 możliwości
lightState        : 'CZERWONE' | 'CZERWONE_ZOLTE' | 'ZIELONE' | 'ZOLTE' | 'ZOLTE_MIGAJACE' | 'WYLACZONE'   // pojazdy, samochody, rowery
                  | 'ZIELONE_MIGAJACE'                                                                // piesi
                  | 'TRAM_STOJ' | 'TRAM_JAZDA' | 'TRAM_UWAGA'                                         // tramwaje
                  | 'PRZEJAZD_OTWARTY' | 'PRZEJAZD_OSTRZEZENIE' | 'PRZEJAZD_ZAMKNIETY' ;              // przejazd kolejowy
```

**Reguły leksera**, czyli budowa tokenów ze znaków ([grammar/TrafficLight.g4, linie 82-104](../grammar/TrafficLight.g4#L82-L104)):

```antlr
TIME_LITERAL   : [0-9]+ ('ms' | 's' | 'm') ;     // czas, np. 25s, 500ms, 2m
STRING_LITERAL : '"' (~["\\] | '\\' .)* '"' ;    // tekst w cudzysłowie, np. "Rondo_Autorskie"
ID             : [a-zA-Z_][a-zA-Z0-9_]* ;        // nazwa, np. Wlot_Zachod
COMMENT_LINE   : '//' ~[\r\n]* -> skip ;         // komentarz jednoliniowy, wyrzucany
COMMENT_BLOCK  : '/*' .*? '*/' -> skip ;         // komentarz blokowy, wyrzucany
WS             : [ \t\r\n]+ -> skip ;            // spacje, tabulatory, nowe linie, wyrzucane
```

**Jak czytać zapis:**
- `:` znaczy „składa się z”,
- `*` znaczy „0 lub więcej razy”,
- `+` znaczy „1 lub więcej razy”,
- `?` znaczy „opcjonalnie”,
- `|` znaczy „albo”,
- `'krok'` znaczy „dokładnie ten tekst”,
- `[0-9]` znaczy „jeden znak z podanego zakresu”,
- `~["\\]` znaczy „dowolny znak oprócz `"` i `\`”,
- `.` znaczy „dowolny znak”, a `.*?` znaczy „jak najmniej dowolnych znaków”,
- `-> skip` znaczy „wyrzuć i nie przekazuj do parsera”.

**Typ gramatyki i co z niego wynika:**

| Poziom | Typ w hierarchii Chomsky'ego | Automat, który go rozpoznaje | Element kompilatora |
|---|---|---|---|
| tokeny (reguły leksera) | typ 3: regularna | automat skończony | **lekser** |
| składnia (reguły parsera) | typ 2: bezkontekstowa | automat ze stosem | **parser** |
| sens (deklaracje, typy, kolizje) | poza gramatyką bezkontekstową | program z tablicą symboli | **analiza semantyczna** |

**Własności naszej gramatyki:**
- jest **LL(1)**: parser decyduje, patrząc tylko na 1 następny token, a tabela LL(1) nie ma żadnego konfliktu,
- jest więc **jednoznaczna**: każdy program ma dokładnie jedno drzewo wyprowadzenia,
- **nie ma lewostronnej rekurencji**,
- parsowanie odbywa się **w czasie liniowym**, bez cofania się.

---

## 5. ANTLR generowanie kodu z języka formalnego

Polecenie (skrypt [generate_parser.ps1](../generate_parser.ps1)):

```
java -jar tools/antlr-4.13.2-complete.jar -Dlanguage=Python3 -visitor -o src/generated grammar/TrafficLight.g4
```

Co powstaje w [src/generated/](../src/generated/):
- [TrafficLightLexer.py](../src/generated/TrafficLightLexer.py): lekser,
- [TrafficLightParser.py](../src/generated/TrafficLightParser.py): parser,
- [TrafficLightVisitor.py](../src/generated/TrafficLightVisitor.py): szkielet do budowy AST.

**Jak gramatyka zamienia się w kod** (parser rekurencyjnie zstępujący):

| W gramatyce | W wygenerowanym kodzie |
|---|---|
| reguła `stepDef` | metoda `stepDef()` |
| token `'krok'` | `self.match(TrafficLightParser.T__15)`, gdzie `T__15` to token `'krok'`: sprawdź i zjedz token |
| `X?` | `if` na następnym tokenie, np. `if _la==13:` (13 = `'kolizje'`) |
| `X*` | `while` na następnym tokenie, np. `while _la==35:` (35 = `ID`) |
| `A \| B` | wybór alternatywy po jednym tokenie |

ANTLR 4 używa algorytmu ALL(\*) (Parr, Harwell, Fisher, OOPSLA 2014). U nas wszystkie decyzje są LL(1), dlatego w wygenerowanym parserze nie ma ani jednego wywołania `adaptivePredict`.

---

## 6. Parser

### 6.1. Co robi parser

- Czyta tokeny od lewej i sprawdza, czy ich kolejność zgadza się z regułami.
- Każda reguła to funkcja, a funkcje wywołują się nawzajem. **Stos wywołań to stos automatu ze stosem.**
- Przy wyborze (`*`, `?`, `|`) podgląda 1 następny token. Na przykład `kolizje` oznacza „wejdź w sekcję kolizji”, a `cykl` oznacza „pomiń ją”.
- Wynik to **drzewo wyprowadzenia** (parse tree: korzeń `program`, węzły = reguły, liście = tokeny) albo błąd składniowy z numerem linii i kolumny.

### 6.2. Jak parser jest uruchamiany w kodzie

Import wygenerowanych klas i klasa zbierająca błędy leksera i parsera ([compiler.py, linie 7-68](../compiler.py#L7-L68)):

```python
import sys
import argparse
from antlr4 import InputStream, CommonTokenStream                    # klasy z biblioteki ANTLR (runtime)
from antlr4.error.ErrorListener import ErrorListener                 # bazowa klasa do odbierania błędów

from src.generated.TrafficLightLexer import TrafficLightLexer        # lekser wygenerowany przez ANTLR
from src.generated.TrafficLightParser import TrafficLightParser      # parser wygenerowany przez ANTLR
from src.ast_builder import AstBuilderVisitor                        # budowa AST
from src.semantic_validator import SemanticValidator, SemanticError  # analiza semantyczna
from src.dfa_generator import DfaGenerator                           # generator automatu Moore'a
from src.code_generator import PythonCodeGenerator                   # generator sterownika

class CompilerErrorListener(ErrorListener):                          # zbiera błędy leksera i parsera
    def __init__(self):
        super().__init__()
        self.errors = []                                             # lista komunikatów o błędach

    def syntaxError(self, recognizer, offendingSymbol, line, column, msg, e):  # ANTLR wywołuje tę metodę przy każdym błędzie
        self.errors.append(f"Błąd składniowy [linia {line}:{column}]: {msg}")  # zapisuje linię, kolumnę i opis
```

Uruchomienie leksera i parsera w funkcji `compile_source_string` ([compiler.py, linie 92-121](../compiler.py#L92-L121)):

```python
    log("[1/5] Skanowanie leksykalne (Lexer)...")
    input_stream = InputStream(source_code)         # tekst programu
    lexer = TrafficLightLexer(input_stream)         # wygenerowany lekser
    lexer_error_listener = CompilerErrorListener()
    lexer.removeErrorListeners()                    # wyłącza domyślne wypisywanie błędów
    lexer.addErrorListener(lexer_error_listener)    # zbiera błędy leksykalne

    stream = CommonTokenStream(lexer)               # strumień tokenów z leksera do parsera

    log("[2/5] Analiza składniowa (Parser)...")
    parser = TrafficLightParser(stream)             # wygenerowany parser
    parser_error_listener = CompilerErrorListener()
    parser.removeErrorListeners()                   # wyłącza domyślne wypisywanie błędów
    parser.addErrorListener(parser_error_listener)  # zbiera błędy składniowe

    tree = parser.program()                         # parsowanie od reguły startowej program, wynik: drzewo

    all_syntax_errors = lexer_error_listener.errors + parser_error_listener.errors  # błędy leksykalne i składniowe razem
    if all_syntax_errors:                           # choć jeden błąd oznacza VALID: NO
        for err in all_syntax_errors:
            log(f"[!] {err}")
        log(f"[-] VALID: NO: błąd składniowy (SyntaxError: {len(all_syntax_errors)} błędów).")
        return {                                    # koniec bez AST, automatu i sterownika
            "valid": False,
            "error_type": "SyntaxError",
            "error_message": "\n".join(all_syntax_errors),
            "logs": logs,
            "dfa": None,
            "target_code": None
        }
```

Gdy lekser albo parser zgłosi choć jeden błąd, funkcja od razu zwraca `valid: False` z typem `SyntaxError` i nie buduje AST.

### 6.3. AST, czyli wynik po parserze

[AstBuilderVisitor](../src/ast_builder.py) zamienia drzewo parsera na **AST**. Jest to czysta reprezentacja programu, bez `{ }`, `( )`, `;`, `:` i słów kluczowych:
- **`IntersectionNode`**: nazwa skrzyżowania (`name`), słownik kierunków z typami (`directions`, czyli tablica symboli), lista kolizji (`collisions`), lista kroków (`steps`),
- **`StepNode`**: czas kroku w milisekundach (`duration_ms`), czas w zapisie źródłowym (`duration_raw`), mapa przypisań świateł (`assignments`) i numer linii (`line`),
- **`parse_duration_to_ms`**: zamienia zapis czasu na milisekundy, np. `25s` na `25000`.

Struktury z [src/ast_nodes.py](../src/ast_nodes.py) (w pliku mają dodatkowo docstringi opisujące pola):

```python
from dataclasses import dataclass, field
from typing import Dict, List, Tuple

def parse_duration_to_ms(duration_str: str) -> int:
    """Konwertuje literał czasu (np. '25s', '500ms', '2m') na milisekundy."""
    duration_str = duration_str.strip()
    if duration_str.endswith("ms"):                            # milisekundy
        return int(duration_str[:-2])
    elif duration_str.endswith("s"):                           # sekundy
        return int(duration_str[:-1]) * 1000
    elif duration_str.endswith("m"):                           # minuty
        return int(duration_str[:-1]) * 60 * 1000
    else:
        # domyslnie w sekundach jesli brak jednostki
        return int(duration_str) * 1000

@dataclass
class StepNode:                                                # jeden krok cyklu
    duration_ms: int                                           # czas w milisekundach
    duration_raw: str                                          # czas jak w pliku, np. "25s"
    assignments: Dict[str, str] = field(default_factory=dict)  # kierunek -> stan światła
    line: int = 0                                              # numer linii w pliku

@dataclass
class IntersectionNode:                                        # całe skrzyżowanie
    name: str                                                  # nazwa skrzyżowania
    directions: Dict[str, str] = field(default_factory=dict)  # identyfikator -> 'pojazdy' | 'piesi'
    collisions: List[Tuple[str, str]] = field(default_factory=list)  # [(A, B), ...]
    steps: List[StepNode] = field(default_factory=list)        # kroki cyklu w kolejności
    line: int = 1
```

---

## 7. Język i co chcemy otrzymać: wejście → wyjście

- **Wejście:** plik tekstowy `.traffic` z programem w naszym języku, np. [examples/rondo_autorskie.traffic](../examples/rondo_autorskie.traffic).
- **Wyjście:**
  - werdykt **`VALID: YES`** albo **`VALID: NO`** z typem błędu, opisem, linią i kolumną ([compiler.py](../compiler.py)),
  - **automat Moore'a** w postaci słownika lub pliku JSON ([src/dfa_generator.py](../src/dfa_generator.py)),
  - przy `VALID: YES` samodzielny **sterownik w Pythonie** ([src/code_generator.py](../src/code_generator.py)).

**Cały proces:**

```
tekst .traffic
  → LEKSER   (wyrażenia regularne)       → tokeny                 błąd → NO
  → PARSER   (gramatyka bezkontekstowa)  → drzewo wyprowadzenia   błąd → NO
  → AST      (Visitor)                   → kierunki, kolizje, kroki
  → ANALIZA SEMANTYCZNA                  → czy bezpieczny?        błąd → NO
  → YES → GENERATOR KODU                 → automat Moore'a (JSON) + sterownik.py
```

**Co z czego wynika:**
1. Język jest nieskończony, więc potrzebny jest skończony opis: **gramatyka**.
2. Tokeny nie mają zagnieżdżeń, więc wystarczą **wyrażenia regularne**. Robi to lekser.
3. Program ma bloki w blokach: skrzyżowanie zawiera sekcje, `cykl` zawiera kroki, a krok zawiera przypisania. Dlatego potrzebna jest **gramatyka bezkontekstowa**. Robi to parser i buduje drzewo.
4. Gramatyka bezkontekstowa nie widzi **kontekstu**: czy kierunek zadeklarowano i jakiego jest typu. To sprawdza **analiza semantyczna**.
5. Poprawny program jest **tłumaczony** przez drzewo na automat i kod.

---

## 8. Czy jest poprawne to, co zapiszemy

**Trzy poziomy sprawdzania:**

| Poziom | Kto sprawdza | Co sprawdza |
|---|---|---|
| leksykalny | lekser | czy każdy kawałek tekstu jest poprawnym tokenem |
| składniowy | parser | czy tokeny stoją w kolejności zgodnej z gramatyką |
| semantyczny | walidator ([src/semantic_validator.py](../src/semantic_validator.py)) | czy program ma sens i jest bezpieczny |

**Co sprawdza semantyka** (w tej kolejności, [SemanticValidator.validate](../src/semantic_validator.py#L69-L94)), i jakie wyjątki zgłasza:

| Sprawdzenie | Wyjątek przy błędzie |
|---|---|
| czy zadeklarowano jakikolwiek kierunek | `SemanticError` |
| czy kierunki w sekcji `kolizje` są zadeklarowane | `UndeclaredDirectionError` |
| czy cykl ma co najmniej 2 kroki i każdy krok trwa dłużej niż 0 | `CycleTooShortError`, `InvalidTimeDurationError` |
| czy kroki używają tylko zadeklarowanych kierunków i ustawiają wszystkie | `UndeclaredDirectionError`, `IncompleteStepDefinitionError` |
| czy stan pasuje do typu sygnalizatora (tabela w rozdziale 2) | `InvalidLightStateForTypeException` |
| czy dwa kolidujące kierunki nie mają naraz sygnału „wolno jechać” | `CollisionConflictException` |
| czy przejścia faz są bezpieczne, np. po `ZIELONE` musi być `ZOLTE` przez co najmniej 2 s | `InvalidPhaseTransitionError`, `InvalidTimeDurationError` |

**Szczegóły reguł semantycznych:**
- **Unikalność:** każdy identyfikator w sekcji `kierunki` musi być unikalny.
- **Sygnały „wolno jechać”** (używane przy sprawdzaniu kolizji):

| Typ | Stany zezwalające na ruch |
|---|---|
| `pojazdy`, `samochody`, `rowery` | `ZIELONE`, `CZERWONE_ZOLTE` |
| `piesi` | `ZIELONE`, `ZIELONE_MIGAJACE` |
| `tramwaje` | `TRAM_JAZDA` |
| `kolej` | `PRZEJAZD_ZAMKNIETY`, `PRZEJAZD_OSTRZEZENIE` |

- **Przejścia faz pojazdów:** po `ZIELONE` musi być `ZOLTE` trwające co najmniej 2 s (zakaz `ZIELONE → CZERWONE`), a przed `ZIELONE` po `CZERWONE` wymagane jest `CZERWONE_ZOLTE`.
- **Cykliczność:** przejścia sprawdzane są także na granicy cyklu, czyli z ostatniego kroku do pierwszego.
- **Czas i długość:** każdy krok trwa ściśle więcej niż 0, a cykl ma co najmniej 2 kroki.
- **Znaczenie stanów:** `ZOLTE` to zakaz wjazdu poza przypadkiem braku możliwości bezpiecznego zatrzymania, `CZERWONE_ZOLTE` to przygotowanie do ruszenia, `TRAM_STOJ` to pozioma belka, `TRAM_JAZDA` to pionowa lub ukośna belka, a `TRAM_UWAGA` to kropka.

**Niezmiennik bezpieczeństwa.** Relacje kolizji tworzą symetryczną macierz C ∈ {0, 1}^(k×k) z zerową przekątną: C(i, j) = 1, gdy tory kierunków i oraz j się przecinają. Niech G(q) to zbiór kierunków z sygnałem „wolno jechać” w stanie q. Kompilator sprawdza dla każdego stanu q: **∀ i, j ∈ G(q): C(i, j) = 0**. Jedna para z C(i, j) = 1 przerywa kompilację wyjątkiem `CollisionConflictException`.

**Dlaczego tego nie sprawdza gramatyka:**
- To, czy `TRAM_JAZDA` jest dozwolone, zależy od deklaracji w innym miejscu pliku, czyli od **kontekstu**. Gramatyka bezkontekstowa go nie widzi.
- „Deklaracja przed użyciem” to wzorzec { w c w }: to samo słowo musi wystąpić dwa razy. Taki język **nie jest bezkontekstowy**, co dowodzi lemat o pompowaniu (Dragon Book §4.3.5).
- Dlatego **L(programy poprawne) ⊂ L(G)**. Gramatyka opisuje programy dobrze zbudowane, a semantyka wybiera spośród nich bezpieczne.

---

## 9. Przykłady

### 9.1. Przykłady zapisu i odpowiedź kompilatora

Pojedyncze zmiany w pliku [examples/rondo_autorskie.traffic](../examples/rondo_autorskie.traffic) i odpowiedź kompilatora:

| Poziom | Zapis | Wynik |
|---|---|---|
| leksykalny | `krok(czas: 25)`, czyli brak jednostki | NO: `token recognition error at: '25)'` |
| składniowy | `Wlot_Zachod ZIELONE;`, czyli brak `:` | NO: `missing ':' at 'ZIELONE'` |
| semantyczny | `Piesi_Przejscia: TRAM_JAZDA;`, czyli stan tramwajowy dla pieszych | NO: `InvalidLightStateForTypeException` |
| semantyczny | `Wlot_Zachod: ZIELONE;` i `Wlot_Poludnie: ZIELONE;` w jednym kroku, choć zadeklarowano `Wlot_Zachod <-> Wlot_Poludnie;` | NO: `CollisionConflictException` |
| brak | cały plik bez zmian | **YES** |

### 9.2. Przykłady z kodu: 5 etapów kompilatora

**① Orkiestrator: `compile_source_string`** ([compiler.py, linie 71-164](../compiler.py#L71-L164))
- **Przyjmuje:** `source_code: str`
- **Zwraca:** `CompileResult` (typowany słownik, `TypedDict`) z kluczami `valid`, `error_type`, `error_message`, `logs`, `dfa`, `target_code`
- **Co robi:** spina 5 etapów: lekser, parser, AST, walidator, generator automatu i sterownika. Przy błędzie składniowym kończy od razu (rozdział 6.2). Przy błędzie semantycznym blokuje `target_code`, ale zwraca `dfa`, żeby GUI mogło zasymulować błąd.

Etapy 3-5 ([compiler.py, linie 123-155](../compiler.py#L123-L155)):

```python
    log("[3/5] Budowa abstrakcyjnego drzewa składniowego (AST)...")
    ast_builder = AstBuilderVisitor()                                  # etap 3: drzewo zamieniane na AST
    ast = ast_builder.visit(tree)
    log(f"      Zbudowano węzeł: '{ast.name}' ({len(ast.directions)} kierunków, {len(ast.steps)} kroków cyklu)")

    log("[4/5] Weryfikacja semantyczna i dowód bezkolizyjności...")
    validator = SemanticValidator()                                    # etap 4: analiza semantyczna
    is_valid = True
    sem_error_type: Optional[str] = None
    sem_error_msg: Optional[str] = None

    try:
        validator.validate(ast)                                        # zgłasza wyjątek przy pierwszym błędzie
        log("      Weryfikacja zakończona SUKCESEM (brak kolizji, poprawne fazy i czasy).")
    except SemanticError as e:                                         # błąd semantyczny oznacza VALID: NO
        is_valid = False
        sem_error_type = e.__class__.__name__                          # nazwa wyjątku, np. CollisionConflictException
        sem_error_msg = str(e)                                         # opis błędu
        log(f"[!] BŁĄD SEMANTYCZNY: {sem_error_msg}")

    log("[5/5] Generowanie modelu automatu Moore'a (IR)...")
    dfa_dict = DfaGenerator.generate(ast)                              # etap 5: AST zamieniane na automat Moore'a
    target_code: Optional[str] = None

    if not is_valid:                                                   # kod sterownika jest blokowany, automat zostaje dla GUI
        log("      [*] Wygenerowano model DFA, aby można było zobaczyć usterkę w symulacji.")
        log("      [!] Generowanie kodu sterownika zablokowane.")
        log("[-] VALID: NO: program narusza reguły bezpieczeństwa.")
    else:                                                              # sterownik powstaje tylko przy VALID: YES
        target_code = PythonCodeGenerator.generate_from_dfa(dfa_dict)  # automat zamieniany na kod sterownika
        log(f"      Wygenerowano automat DFA z {len(dfa_dict.get('states', []))} stanami.")
        log("      Wygenerowano autonomiczny sterownik Python.")
        log("[+] VALID: YES: program spełnia wszystkie kryteria bezpieczeństwa.")
```

**② Budowa AST: `AstBuilderVisitor`** ([src/ast_builder.py, linie 10-157](../src/ast_builder.py#L10-L157))
- **Przyjmuje:** węzły drzewa ANTLR, np. `ProgramContext`, `IntersectionContext`, `StepDefContext`
- **Zwraca:** `IntersectionNode` z listą `StepNode`
- **Co robi:** wyciąga dane programu z drzewa ANTLR i buduje niezależne AST.

Skrzyżowanie ([src/ast_builder.py, linie 18-50](../src/ast_builder.py#L18-L50)):

```python
class AstBuilderVisitor(TrafficLightVisitor):                  # dziedziczy po wygenerowanym Visitorze
    def visitProgram(self, ctx: TrafficLightParser.ProgramContext) -> IntersectionNode:  # reguła program
        return self.visit(ctx.intersection())

    def visitIntersection(self, ctx: TrafficLightParser.IntersectionContext) -> IntersectionNode:  # reguła intersection
        # STRING_LITERAL: '"Centrum_Pilsudskiego"' -> 'Centrum_Pilsudskiego'
        raw_name = ctx.STRING_LITERAL().getText()
        name = raw_name.strip('"')                             # usuwa cudzysłowy

        node = IntersectionNode(name=name, line=ctx.start.line)

        # directions
        node.directions = self.visit(ctx.directionsSection())  # słownik: kierunek -> typ

        # collisions (optional)
        if ctx.collisionsSection():                            # sekcja kolizji jest opcjonalna
            node.collisions = self.visit(ctx.collisionsSection())
        else:
            node.collisions = []

        # cycle
        node.steps = self.visit(ctx.cycleSection())            # lista kroków

        return node
```

Krok i mikroczynność ([src/ast_builder.py, linie 125-157](../src/ast_builder.py#L125-L157)):

```python
    def visitStepDef(self, ctx: TrafficLightParser.StepDefContext):  # reguła stepDef
        raw_time = ctx.TIME_LITERAL().getText()                      # np. "25s"
        duration_ms = parse_duration_to_ms(raw_time)                 # "25s" -> 25000
        step = StepNode(
            duration_ms=duration_ms,
            duration_raw=raw_time,
            line=ctx.start.line
        )
        for sa in ctx.stateAssignment():                             # każda mikroczynność w kroku
            dir_id, state = self.visit(sa)
            step.assignments[dir_id] = state                         # zapis: kierunek -> stan
        return step

    def visitStateAssignment(self, ctx: TrafficLightParser.StateAssignmentContext):  # reguła stateAssignment, czyli mikroczynność
        dir_id = ctx.ID().getText()                                  # nazwa kierunku
        state = ctx.lightState().getText()                           # stan światła
        return dir_id, state
```

**③ Weryfikacja semantyczna: `SemanticValidator`** ([src/semantic_validator.py](../src/semantic_validator.py))
- **Przyjmuje:** `node: IntersectionNode`
- **Zwraca:** `None` albo zgłasza wyjątek. Bazowy jest `SemanticError`, a 7 szczegółowych to `UndeclaredDirectionError`, `IncompleteStepDefinitionError`, `InvalidLightStateForTypeException`, `CollisionConflictException`, `InvalidPhaseTransitionError`, `InvalidTimeDurationError`, `CycleTooShortError`
- **Co robi:** sprawdza po kolei wszystko z tabeli w rozdziale 8. Dozwolone stany są w [ALLOWED_STATES_BY_TYPE](../src/semantic_validator.py#L48-L67), a przejścia faz sprawdza [_validate_transitions](../src/semantic_validator.py#L249-L310).

Kolejność sprawdzeń ([src/semantic_validator.py, linie 69-94](../src/semantic_validator.py#L69-L94)):

```python
    def validate(self, node: IntersectionNode) -> None:
        self._validate_directions(node)         # jest co najmniej jeden kierunek
        self._validate_collisions(node)         # kolizje dotyczą zadeklarowanych kierunków
        self._validate_cycle_structure(node)    # co najmniej 2 kroki, czas > 0
        self._validate_step_completeness(node)  # każdy krok ustawia wszystkie kierunki
        self._validate_light_states(node)       # stan pasuje do typu sygnalizatora
        self._validate_collision_safety(node)   # brak kolizji
        self._validate_transitions(node)        # bezpieczne przejścia faz
```

Sygnał „wolno jechać” i wykrywanie kolizji ([src/semantic_validator.py, linie 192-247](../src/semantic_validator.py#L192-L247)):

```python
    def _is_active_go_state(self, sig_type: str, state: str) -> bool:  # czy stan oznacza „wolno jechać”
        if sig_type in ("pojazdy", "samochody", "rowery"):
            return state in ("ZIELONE", "CZERWONE_ZOLTE")
        elif sig_type == "piesi":
            return state in ("ZIELONE", "ZIELONE_MIGAJACE")
        elif sig_type == "tramwaje":
            return state == "TRAM_JAZDA"
        elif sig_type == "kolej":
            return state in ("PRZEJAZD_ZAMKNIETY", "PRZEJAZD_OSTRZEZENIE")
        return False

    def _validate_collision_safety(self, node: IntersectionNode) -> None:
        conflict_pairs: Set[Tuple[str, str]] = set()                   # pary kolizyjne
        for u, v in node.collisions:
            conflict_pairs.add((u, v))
            conflict_pairs.add((v, u))                                 # relacja symetryczna: A <-> B oznacza też B <-> A

        for idx, step in enumerate(node.steps, start=1):               # każdy krok cyklu
            active_directions = [                                      # kierunki z sygnałem „wolno jechać”
                d for d, s in step.assignments.items()
                if self._is_active_go_state(node.directions[d], s)
            ]
            for i in range(len(active_directions)):                    # każda para aktywnych kierunków
                for j in range(i + 1, len(active_directions)):
                    d1 = active_directions[i]
                    d2 = active_directions[j]
                    if (d1, d2) in conflict_pairs:                     # oba kolidujące kierunki mają „wolno jechać”: błąd
                        raise CollisionConflictException(
                            f"Krok {idx} (linia {step.line}): wykryto konflikt kolizyjny! "
                            f"Kierunki '{d1}' ({step.assignments[d1]}) i '{d2}' ({step.assignments[d2]}) "
                            f"mają jednocześnie sygnał zezwalający na ruch pomimo zadeklarowanej kolizji."
                        )
```

**④ Generator automatu Moore'a: `DfaGenerator.generate`** ([src/dfa_generator.py, linie 40-76](../src/dfa_generator.py#L40-L76))
- **Przyjmuje:** `node: IntersectionNode`
- **Zwraca:** słownik z kluczami `name`, `directions` i `states`. Każdy stan ma `id`, `duration_ms`, `outputs` (stany przetłumaczone przez [STATE_MAP](../src/dfa_generator.py#L8-L22), np. `ZIELONE` na `GREEN`) i `next_state`
- **Co robi:** zamienia AST w deterministyczny automat skończony Moore'a: krok to stan, a następny stan to `(idx + 1) % n`.

```python
    @staticmethod
    def generate(node: IntersectionNode) -> Dict[str, Any]:
        directions_output = {                     # typy kierunków po angielsku (TYPE_MAP)
            d: TYPE_MAP.get(t, t) for d, t in node.directions.items()
        }

        states_output = []                        # lista stanów automatu
        n = len(node.steps)                       # liczba stanów
        for idx, step in enumerate(node.steps):   # każdy krok to jeden stan
            outputs = {                           # stany świateł po angielsku (STATE_MAP)
                d: STATE_MAP.get(s, s) for d, s in step.assignments.items()
            }
            states_output.append({
                "id": idx,                        # numer stanu
                "duration_ms": step.duration_ms,  # czas trwania stanu
                "outputs": outputs,               # wyjście automatu: światła w tym stanie
                "next_state": (idx + 1) % n       # przejście: następny krok, po ostatnim pierwszy
            })

        return {
            "name": node.name,
            "directions": directions_output,
            "states": states_output
        }
```

**⑤ Generator kodu docelowego: `PythonCodeGenerator.generate_from_dfa`** ([src/code_generator.py, linie 28-203](../src/code_generator.py#L28-L203))
- **Przyjmuje:** `dfa: Dict[str, Any]`
- **Zwraca:** `str`, czyli samodzielny skrypt Pythona z tabelami `DIRECTIONS` i `STATES`, klasą `TrafficLightController` i opcjami `--cycles`, `--speed`, `--dry-run`
- **Co robi:** wstawia tabelę stanów automatu do szablonu sterownika.

Początek metody i szablonu ([src/code_generator.py, linie 28-67](../src/code_generator.py#L28-L67)):

```python
    @staticmethod
    def generate_from_dfa(dfa: Dict[str, Any]) -> str:
        name = dfa.get("name", "SterownikSkrzyzowania")  # nazwa skrzyżowania
        directions_json = json.dumps(dfa.get("directions", {}), indent=4, ensure_ascii=False)  # kierunki jako tekst JSON
        states_json = json.dumps(dfa.get("states", []), indent=4, ensure_ascii=False)  # tabela stanów jako tekst JSON
        num_states = len(dfa.get("states", []))          # liczba stanów
        total_cycle_ms = sum(s.get("duration_ms", 0) for s in dfa.get("states", []))  # czas całego cyklu w ms
        total_cycle_s = total_cycle_ms / 1000.0          # czas całego cyklu w s

        code = f'''#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=============================================================================
KOD DOCELOWY WYGENEROWANY AUTOMATYCZNIE PRZEZ TrafficLightCompiler
Skrzyzowanie: {name}
Liczba stanow automatu Moore'a: {num_states}
Calkowity czas trwania cyklu: {total_cycle_s:.1f}s ({total_cycle_ms} ms)
=============================================================================
"""

import sys
import time
import argparse
from datetime import datetime

# Definicja kierunkow i ich typow
DIRECTIONS = {directions_json}

# Tabela przejsc deterministycznego automatu skonczonego Moore'a
STATES = {states_json}
```

Dalej szablon zawiera funkcję `format_signal`, klasę `TrafficLightController` z metodą `run()`, która po upływie `duration_ms` przechodzi do stanu `next_state`, oraz funkcję `main()` z opcjami `--cycles`, `--speed` i `--dry-run`.

---

## 10. Co na wyjściu: YES/NO czy generowanie kodu? Oba

1. **Werdykt**, czyli odpowiedź na pytanie „czy program ∈ L?”:
   - `VALID: YES` i kod wyjścia 0,
   - albo `VALID: NO`, typ błędu, linia i kolumna oraz kod wyjścia 1.
2. **Generowanie kodu**:
   - **automat Moore'a** M = (Q, Σ, Δ, δ, λ, q₀) w JSON:
     - każdy krok to stan qᵢ,
     - kolejność kroków to przejście δ(qᵢ, TICK) = q₍ᵢ₊₁₎ mod n,
     - światła w kroku to wyjście λ(qᵢ),
     - czas kroku to `duration_ms`;
   - **sterownik.py**: program, który wykonuje ten automat w czasie rzeczywistym.

Pełna definicja automatu to szóstka M = (Q, Σ, Δ, δ, λ, q₀), gdzie:
- Q to skończony zbiór stanów (kolejne kroki cyklu),
- Σ to alfabet zdarzeń wejściowych: `TICK_TIMEOUT` (upłynął czas kroku), `EMERGENCY_STOP` (sygnał awaryjny, np. żółte migające) i `RESET` (powrót do q₀),
- Δ to alfabet wyjściowy, czyli wektory stanów wszystkich sygnalizatorów,
- δ: Q × Σ → Q to funkcja przejścia, w pracy cyklicznej δ(qᵢ, `TICK_TIMEOUT`) = q₍ᵢ₊₁₎ mod n,
- λ: Q → Δ to funkcja wyjścia, czyli światła w danym stanie,
- q₀ to stan początkowy, czyli pierwszy krok cyklu.

Wyjścia zależą wyłącznie od bieżącego stanu, dlatego jest to automat typu Moore'a. Warunek bezkolizyjności tego modelu opisuje niezmiennik z rozdziału 8.

**Co powstaje w którym przypadku:**

| Wynik kompilacji | Werdykt | Automat Moore'a | sterownik.py |
|---|---|---|---|
| program poprawny | `VALID: YES` | tak | tak |
| błąd semantyczny | `VALID: NO` | tak, trafia do GUI do symulacji błędu | nie, kod produkcyjny jest blokowany |
| błąd leksykalny lub składniowy | `VALID: NO` | nie | nie |

Pierwszy z 7 stanów automatu wygenerowanego z `rondo_autorskie.traffic`:

```json
{"id": 0, "duration_ms": 25000,
 "outputs": {"Wlot_Zachod": "GREEN", "Wlot_Wschod": "GREEN", "Wlot_Poludnie": "RED", "Wlot_Polnoc": "RED",
             "Tramwaj_Linia_WE": "TRAM_GO", "Tramwaj_Linia_NS": "TRAM_STOP", "Piesi_Przejscia": "RED"},
 "next_state": 1}
```

Polecenia:

| Polecenie | Co robi |
|---|---|
| `python compiler.py examples/rondo_autorskie.traffic -o sterownik.py` | werdykt i wygenerowany sterownik |
| `python compiler.py examples/rondo_autorskie.traffic --dfa-json automat.json` | werdykt i automat zapisany w JSON |
| `python sterownik.py --speed 2.0 --cycles 3` | sterownik 2 razy szybciej, przez 3 cykle |
| `python sterownik.py --dry-run` | jeden szybki cykl bez czekania |

W projekcie są **dwa różne automaty**:
- **automat skończony w lekserze**: rozpoznaje tokeny, jest narzędziem kompilatora,
- **automat Moore'a na wyjściu**: model sterownika, czyli produkt kompilacji.
