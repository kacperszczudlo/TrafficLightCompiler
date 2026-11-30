# TrafficLight DSL: prezentacja, wszystkie punkty z listy

## Lista kontrolna: punkt z notatek → rozdział

| Punkt z notatek | Rozdział |
|---|---|
| co chcemy osiągnąć, ma być wizja | 1 |
| co ten język ma zapisywać, język ma opisywać mikroczynności | 2 |
| język formalny, zamienić to na język formalny | 3 |
| napisać gramatykę | 4 |
| skorzystać z ANTLR, żeby ANTLR wygenerował kod z języka formalnego | 5 |
| zbudować parser | 6 |
| język i co chcemy otrzymać | 7 |
| czy jest poprawny co zapiszemy | 8 |
| przykłady | 9 |
| co ma być na wyjściu, i co na wyjściu, yes/no czy generowanie kodu | 10 |

**Plan wystąpienia (5 minut):**
- rozdziały 1–2: 1 min,
- rozdziały 3–5: 1,5 min,
- rozdziały 6–7: 1 min,
- rozdziały 8–10: 1,5 min,
- rozdział 11: odpowiedzi na pytania.

Części oznaczone **„kod, jeśli zapytają”** pokazuje się tylko wtedy, gdy prowadzący zapyta o implementację.

---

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

## 4. Napisać gramatykę

Gramatyka jest w pliku [grammar/TrafficLight.g4](../grammar/TrafficLight.g4). Formalnie to **G = (N, T, P, S)**:
- **N**, nieterminale: 11 reguł parsera: `program`, `intersection`, `directionsSection`, `directionDef`, `signalType`, `collisionsSection`, `collisionDef`, `cycleSection`, `stepDef`, `stateAssignment`, `lightState`,
- **T**, terminale: 35 typów tokenów i `EOF`, wszystkie wypisane w rozdziale 3.2,
- **P**, produkcje: reguły z pliku, czyli 38 produkcji po rozpisaniu na BNF,
- **S**, symbol startowy: `program`.

**Reguły parsera**, czyli budowa programu z tokenów:

```antlr
program           : intersection EOF ;
intersection      : 'skrzyzowanie' STRING_LITERAL '{' directionsSection collisionsSection? cycleSection '}' ;
directionsSection : 'kierunki' '{' directionDef* '}' ;
directionDef      : ID ':' signalType ';' ;
signalType        : 'pojazdy' | 'samochody' | 'piesi' | 'tramwaje' | 'kolej' | 'rowery' ;
collisionsSection : 'kolizje' '{' collisionDef* '}' ;
collisionDef      : ID '<->' ID ';' ;
cycleSection      : 'cykl' '{' stepDef* '}' ;
stepDef           : 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' stateAssignment* '}' ;
stateAssignment   : ID ':' lightState ';' ;
lightState        : 'CZERWONE' | 'CZERWONE_ZOLTE' | 'ZIELONE' | 'ZOLTE' | 'ZOLTE_MIGAJACE' | 'WYLACZONE'   // podstawowe (pojazdy, samochody, rowery)
                  | 'ZIELONE_MIGAJACE'                                                                // piesi
                  | 'TRAM_STOJ' | 'TRAM_JAZDA' | 'TRAM_UWAGA'                                         // tramwaje
                  | 'PRZEJAZD_OTWARTY' | 'PRZEJAZD_OSTRZEZENIE' | 'PRZEJAZD_ZAMKNIETY' ;              // przejazd kolejowy
```

**Reguły leksera**, czyli budowa tokenów ze znaków ([grammar/TrafficLight.g4, linie 82–104](../grammar/TrafficLight.g4#L82-L104)):

```antlr
TIME_LITERAL   : [0-9]+ ('ms' | 's' | 'm') ;     // 25s, 500ms, 2m
STRING_LITERAL : '"' (~["\\] | '\\' .)* '"' ;    // "Rondo_Autorskie"
ID             : [a-zA-Z_][a-zA-Z0-9_]* ;        // Wlot_Zachod
COMMENT_LINE   : '//' ~[\r\n]* -> skip ;        // komentarz jednoliniowy, wyrzucany
COMMENT_BLOCK  : '/*' .*? '*/' -> skip ;        // komentarz blokowy, wyrzucany
WS             : [ \t\r\n]+ -> skip ;           // spacje, tabulatory, nowe linie, wyrzucane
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

## 5. Skorzystać z ANTLR, żeby wygenerował kod z języka formalnego

Polecenie (skrypty [generate_parser.ps1](../generate_parser.ps1) i [generate_parser.bat](../generate_parser.bat)):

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

## 6. Zbudować parser

### 6.1. Co robi parser

- Czyta tokeny od lewej i sprawdza, czy ich kolejność zgadza się z regułami.
- Każda reguła to funkcja, a funkcje wywołują się nawzajem. **Stos wywołań to stos automatu ze stosem.**
- Przy wyborze (`*`, `?`, `|`) podgląda 1 następny token. Na przykład `kolizje` oznacza „wejdź w sekcję kolizji”, a `cykl` oznacza „pomiń ją”.
- Wynik to **drzewo wyprowadzenia** (parse tree: korzeń `program`, węzły = reguły, liście = tokeny) albo błąd składniowy z numerem linii i kolumny.

### 6.2. Jak parser jest uruchamiany w kodzie (kod, jeśli zapytają)

Fragment [compiler.py, linie 32–46](../compiler.py#L32-L46). Usunąłem wpisy do logów i dopisałem komentarze:

```python
input_stream = InputStream(source_code)                # tekst programu
lexer = TrafficLightLexer(input_stream)                # wygenerowany lekser
lexer_error_listener = CompilerErrorListener()
lexer.removeErrorListeners()
lexer.addErrorListener(lexer_error_listener)           # zbiera błędy leksykalne
stream = CommonTokenStream(lexer)                      # strumień tokenów z leksera do parsera
parser = TrafficLightParser(stream)                    # wygenerowany parser
parser_error_listener = CompilerErrorListener()
parser.removeErrorListeners()
parser.addErrorListener(parser_error_listener)         # zbiera błędy składniowe
tree = parser.program()                                # parsowanie od reguły startowej program
```

Błędy zbiera klasa [CompilerErrorListener](../compiler.py#L13-L19) (linia, kolumna, opis):

```python
class CompilerErrorListener(ErrorListener):
    def __init__(self):
        super().__init__()
        self.errors = []

    def syntaxError(self, recognizer, offendingSymbol, line, column, msg, e):
        self.errors.append(f"Błąd składniowy [linia {line}:{column}]: {msg}")
```

Jeśli którakolwiek lista błędów nie jest pusta, kompilator od razu zwraca `VALID: NO` z typem `SyntaxError` ([compiler.py, linie 48–60](../compiler.py#L48-L60)).

### 6.3. AST, czyli wynik po parserze (kod, jeśli zapytają)

[AstBuilderVisitor](../src/ast_builder.py) zamienia drzewo parsera na **AST** ([src/ast_nodes.py](../src/ast_nodes.py)). Jest to czysta reprezentacja programu, bez `{ }`, `( )`, `;`, `:` i słów kluczowych:
- **`IntersectionNode`**: nazwa skrzyżowania (`name`), słownik kierunków z typami (`directions`, czyli tablica symboli), lista kolizji (`collisions`), lista kroków (`steps`),
- **`StepNode`**: czas kroku w milisekundach (`duration_ms`), czas w zapisie źródłowym (`duration_raw`), mapa przypisań świateł (`assignments`) i numer linii (`line`).

```python
@dataclass
class StepNode:
    duration_ms: int
    duration_raw: str
    assignments: Dict[str, str] = field(default_factory=dict)
    line: int = 0

@dataclass
class IntersectionNode:
    name: str
    directions: Dict[str, str] = field(default_factory=dict)
    collisions: List[Tuple[str, str]] = field(default_factory=list)
    steps: List[StepNode] = field(default_factory=list)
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

**Co sprawdza semantyka** (w tej kolejności, [SemanticValidator.validate](../src/semantic_validator.py#L52-L59)), i jakie wyjątki zgłasza:

| Sprawdzenie | Wyjątek przy błędzie |
|---|---|
| czy zadeklarowano jakikolwiek kierunek | `SemanticError` |
| czy kierunki w sekcji `kolizje` są zadeklarowane | `UndeclaredDirectionError` |
| czy cykl ma co najmniej 2 kroki i każdy krok trwa dłużej niż 0 | `CycleTooShortError`, `InvalidTimeDurationError` |
| czy kroki używają tylko zadeklarowanych kierunków i ustawiają wszystkie | `UndeclaredDirectionError`, `IncompleteStepDefinitionError` |
| czy stan pasuje do typu sygnalizatora (tabela w rozdziale 2) | `InvalidLightStateForTypeException` |
| czy dwa kolidujące kierunki nie mają naraz sygnału „wolno jechać” | `CollisionConflictException` |
| czy przejścia faz są bezpieczne, np. po `ZIELONE` musi być `ZOLTE` przez co najmniej 2 s | `InvalidPhaseTransitionError`, `InvalidTimeDurationError` |

**Dlaczego tego nie sprawdza gramatyka:**
- To, czy `TRAM_JAZDA` jest dozwolone, zależy od deklaracji w innym miejscu pliku, czyli od **kontekstu**. Gramatyka bezkontekstowa go nie widzi.
- „Deklaracja przed użyciem” to wzorzec { w c w }: to samo słowo musi wystąpić dwa razy. Taki język **nie jest bezkontekstowy**, co dowodzi lemat o pompowaniu (Dragon Book §4.3.5).
- Dlatego **L(programy poprawne) ⊂ L(G)**. Gramatyka opisuje programy dobrze zbudowane, a semantyka wybiera spośród nich bezpieczne.

---

## 9. Przykłady

### 9.1. Przykłady zapisu i odpowiedź kompilatora

Pojedyncze zmiany w [examples/rondo_autorskie.traffic](../examples/rondo_autorskie.traffic). Komunikaty są prawdziwe:

| Poziom | Zapis | Wynik |
|---|---|---|
| leksykalny | `krok(czas: 25)`, czyli brak jednostki | NO: `token recognition error at: '25)'` |
| składniowy | `Wlot_Zachod ZIELONE;`, czyli brak `:` | NO: `missing ':' at 'ZIELONE'` |
| semantyczny | `Piesi_Przejscia: TRAM_JAZDA;`, czyli stan tramwajowy dla pieszych | NO: `InvalidLightStateForTypeException` |
| semantyczny | `Wlot_Zachod: ZIELONE;` i `Wlot_Poludnie: ZIELONE;` w jednym kroku, choć zadeklarowano `Wlot_Zachod <-> Wlot_Poludnie;` | NO: `CollisionConflictException` |
| — | cały plik bez zmian | **YES** |

### 9.2. Przykłady z kodu: 5 etapów kompilatora (kod, jeśli zapytają)

**① Orkiestrator: `compile_source_string`** ([compiler.py, linie 21–103](../compiler.py#L21-L103))
- **Przyjmuje:** `source_code: str`
- **Zwraca:** `dict` z kluczami `valid`, `error_type`, `error_message`, `logs`, `dfa`, `target_code`
- **Co robi:** spina 5 etapów: lekser, parser, AST, walidator, generator automatu i sterownika. Przy błędzie składniowym kończy od razu (`dfa` jest wtedy `None`). Przy błędzie semantycznym blokuje `target_code`, ale zwraca `dfa`, żeby GUI mogło zasymulować błąd.

Fragment z usuniętymi wpisami do logów:

```python
ast_builder = AstBuilderVisitor()
ast = ast_builder.visit(tree)

validator = SemanticValidator()
is_valid = True
try:
    validator.validate(ast)
except SemanticError as e:
    is_valid = False
    sem_error_type = e.__class__.__name__
    sem_error_msg = str(e)

dfa_dict = DfaGenerator.generate(ast)
target_code = None
if is_valid:
    target_code = PythonCodeGenerator.generate_from_dfa(dfa_dict)
```

**② Budowa AST: `AstBuilderVisitor`** ([src/ast_builder.py, linie 6–78](../src/ast_builder.py#L6-L78))
- **Przyjmuje:** węzły drzewa ANTLR, np. `ProgramContext`, `IntersectionContext`, `StepDefContext`
- **Zwraca:** `IntersectionNode` z listą `StepNode`; czas przelicza [parse_duration_to_ms](../src/ast_nodes.py#L4-L15), np. `"25s"` na `25000`
- **Co robi:** wyciąga dane programu z drzewa ANTLR i buduje niezależne AST.

```python
def visitIntersection(self, ctx: TrafficLightParser.IntersectionContext) -> IntersectionNode:
    raw_name = ctx.STRING_LITERAL().getText()
    name = raw_name.strip('"')
    node = IntersectionNode(name=name, line=ctx.start.line)
    node.directions = self.visit(ctx.directionsSection())
    if ctx.collisionsSection():
        node.collisions = self.visit(ctx.collisionsSection())
    else:
        node.collisions = []
    node.steps = self.visit(ctx.cycleSection())
    return node
```

**③ Weryfikacja semantyczna: `SemanticValidator.validate`** ([src/semantic_validator.py, linie 52–59](../src/semantic_validator.py#L52-L59))
- **Przyjmuje:** `node: IntersectionNode`
- **Zwraca:** `None` albo zgłasza wyjątek. Bazowy jest `SemanticError`, a 7 szczegółowych to `UndeclaredDirectionError`, `IncompleteStepDefinitionError`, `InvalidLightStateForTypeException`, `CollisionConflictException`, `InvalidPhaseTransitionError`, `InvalidTimeDurationError`, `CycleTooShortError`
- **Co robi:** sprawdza po kolei wszystko z tabeli w rozdziale 8. Dozwolone stany są w [ALLOWED_STATES_BY_TYPE](../src/semantic_validator.py#L31-L50), kolizje sprawdza [_validate_collision_safety](../src/semantic_validator.py#L125-L145), a przejścia faz [_validate_transitions](../src/semantic_validator.py#L147-L199).

```python
def validate(self, node: IntersectionNode) -> None:
    self._validate_directions(node)
    self._validate_collisions(node)
    self._validate_cycle_structure(node)
    self._validate_step_completeness(node)
    self._validate_light_states(node)
    self._validate_collision_safety(node)
    self._validate_transitions(node)
```

**④ Generator automatu Moore'a: `DfaGenerator.generate`** ([src/dfa_generator.py, linie 31–54](../src/dfa_generator.py#L31-L54))
- **Przyjmuje:** `node: IntersectionNode`
- **Zwraca:** słownik z kluczami `name`, `directions` i `states`. Każdy stan ma `id`, `duration_ms`, `outputs` (stany przetłumaczone przez [STATE_MAP](../src/dfa_generator.py#L5-L19), np. `ZIELONE` na `GREEN`) i `next_state`
- **Co robi:** zamienia AST w deterministyczny automat skończony Moore'a: krok to stan, a następny stan to `(idx + 1) % n`.

```python
for idx, step in enumerate(node.steps):
    outputs = {
        d: STATE_MAP.get(s, s) for d, s in step.assignments.items()
    }
    states_output.append({
        "id": idx,
        "duration_ms": step.duration_ms,
        "outputs": outputs,
        "next_state": (idx + 1) % n
    })
```

**⑤ Generator kodu docelowego: `PythonCodeGenerator.generate_from_dfa`** ([src/code_generator.py, linie 20–155](../src/code_generator.py#L20-L155))
- **Przyjmuje:** `dfa: Dict[str, Any]`
- **Zwraca:** `str`, czyli samodzielny skrypt Pythona z tabelami `DIRECTIONS` i `STATES`, klasą `TrafficLightController` i opcjami `--cycles`, `--speed`, `--dry-run`
- **Co robi:** wstawia tabelę stanów automatu do szablonu sterownika.

```python
directions_json = json.dumps(dfa.get("directions", {}), indent=4, ensure_ascii=False)
states_json = json.dumps(dfa.get("states", []), indent=4, ensure_ascii=False)
num_states = len(dfa.get("states", []))
total_cycle_ms = sum(s.get("duration_ms", 0) for s in dfa.get("states", []))
```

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

```
python compiler.py examples/rondo_autorskie.traffic -o sterownik.py        # werdykt + sterownik
python compiler.py examples/rondo_autorskie.traffic --dfa-json automat.json  # werdykt + automat w JSON
python sterownik.py --speed 2.0 --cycles 3                                 # sterownik 2x szybciej, 3 cykle
python sterownik.py --dry-run                                              # jeden szybki cykl bez czekania
```

W projekcie są **dwa różne automaty**:
- **automat skończony w lekserze**: rozpoznaje tokeny, jest narzędziem kompilatora,
- **automat Moore'a na wyjściu**: model sterownika, czyli produkt kompilacji.

---

## 11. Szybkie odpowiedzi na pytania

- **Typ gramatyki?** Bezkontekstowa (typ 2) dla składni i regularna (typ 3) dla tokenów.
- **Jednoznaczna?** Tak, bo jest LL(1).
- **Jaki parser generuje ANTLR?** Rekurencyjnie zstępujący, z algorytmem ALL(\*). U nas wystarcza LL(1).
- **Drzewo parsowania a AST?** Drzewo parsowania ma wszystkie tokeny, także `{` i `;`. AST zawiera tylko znaczenie: kierunki, kolizje i kroki.
- **Czy język jest naprawdę bezkontekstowy?** Gramatyka tak. Sam język składniowy jest nawet regularny, bo głębokość klamer jest stała i nie ma samozagnieżdżenia. Parser stosujemy, bo daje drzewo potrzebne do generacji kodu.
- **Dlaczego `krok` nie może być nazwą kierunku?** W lekserze słowa kluczowe mają pierwszeństwo przed `ID`.
