# TrafficLightCompiler — ściągawka do prezentacji (≤ 5 min)

---

## 1. Gramatyka — [`grammar/TrafficLight.g4`](grammar/TrafficLight.g4)

Definiujemy program jako jedno `skrzyzowanie`, które zawiera:
- **kierunki** *(obowiązkowe)* — `ID : typ;`
  - `pojazdy`, `samochody`, `rowery`, `piesi`, `tramwaje`, `kolej`
- **kolizje** *(opcjonalne)* — `ID <-> ID;`
- **cykl** *(obowiązkowy)* — kroki `krok (czas: TIME_LITERAL)` w `ms` / `s` / `m` z przypisaniem `ID : stan;`

```antlr
intersection
    : 'skrzyzowanie' STRING_LITERAL '{'
        directionsSection
        collisionsSection?
        cycleSection
      '}'
    ;
```

---

## 2. Input → Output

- **Input:** kod źródłowy w języku **DSL** (np. [`examples/rondo_autorskie.traffic`](examples/rondo_autorskie.traffic) / pliki `.traffic`)
- **Output:** [`compiler.py`](compiler.py) + [`src/code_generator.py`](src/code_generator.py)
  - status **`VALID: YES / NO`** (po walidacji składniowej i semantycznej bezkolizyjności; przy błędach zwraca typ i opis błędu)
  - model deterministycznego automatu skończonego **Moore'a (DFA)** w słowniku / **JSON**
  - przy `VALID: YES` — wygenerowany, samodzielny **sterownik w Pythonie** (przy `VALID: NO` kod produkcyjny jest blokowany, ale DFA trafia do GUI do symulacji błędu)

---

## 3. Lexer i Parser — [`grammar/TrafficLight.g4#L82-L104`](grammar/TrafficLight.g4#L82-L104)

- **Lexer** ([`src/generated/TrafficLightLexer.py`](src/generated/TrafficLightLexer.py)) — tnie tekst na tokeny (słowa kluczowe, `ID`, `TIME_LITERAL`, `STRING_LITERAL`), pomijając białe znaki i komentarze (`-> skip`).
- **Parser** ([`src/generated/TrafficLightParser.py`](src/generated/TrafficLightParser.py)) — sprawdza kolejność tokenów według reguł gramatyki i buduje drzewo składniowe (Parse Tree).

```antlr
// ==========================================
// REGUŁY LEKSERA (grammar/TrafficLight.g4)
// ==========================================
TIME_LITERAL   : [0-9]+ ('ms' | 's' | 'm') ;
STRING_LITERAL : '"' (~["\\] | '\\' .)* '"' ;
ID             : [a-zA-Z_][a-zA-Z0-9_]* ;
COMMENT_LINE   : '//' ~[\r\n]* -> skip ;
COMMENT_BLOCK  : '/*' .*? '*/' -> skip ;
WS             : [ \t\r\n]+ -> skip ;
```

---

## 4. ANTLR4

Generuje klasy [`TrafficLightLexer`](src/generated/TrafficLightLexer.py) i [`TrafficLightParser`](src/generated/TrafficLightParser.py) do [`src/generated/`](src/generated/) (skryptami [`generate_parser.ps1`](generate_parser.ps1) / [`generate_parser.bat`](generate_parser.bat)):

```powershell
java -jar tools/antlr-4.13.2-complete.jar -Dlanguage=Python3 -visitor -o src/generated grammar/TrafficLight.g4
```

**Najważniejsze elementy:**
- [`TrafficLightLexer(InputStream)`](src/generated/TrafficLightLexer.py) — zamienia znaki na tokeny, pomija białe znaki i komentarze.
- `CommonTokenStream(lexer)` ([`compiler.py#L38`](compiler.py#L38)) — przekazuje strumień tokenów z leksera do parsera.
- [`TrafficLightParser(stream).program()`](src/generated/TrafficLightParser.py) ([`compiler.py#L46`](compiler.py#L46)) — parsuje wejście od reguły startowej `program` i zwraca drzewo składniowe.
- [`CompilerErrorListener.syntaxError(...)`](compiler.py#L13-L19) — zbiera błędy leksykalne i składniowe (linia, kolumna, opis).
- [`AstBuilderVisitor.visit(tree)`](src/ast_builder.py#L6-L29) — zamienia drzewo parsera w obiekt [`IntersectionNode`](src/ast_nodes.py#L24-L30).

---

## 5. AST ([`src/ast_nodes.py`](src/ast_nodes.py))

Czysta reprezentacja struktury programu — bez `{ }`, `( )`, `;`, `:` czy słów kluczowych:
- **`IntersectionNode`** — nazwa skrzyżowania (`name`), słownik kierunków (`directions`), lista kolizji (`collisions`), lista kroków (`steps`).
- **`StepNode`** — czas kroku przeliczony na milisekundy (`duration_ms`) i mapa przypisań świateł (`assignments`).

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

## 6. Przykłady z kodu (5 kroków pipeline'u)

### ① Orkiestrator — `compile_source_string` ([`compiler.py#L21-L103`](compiler.py#L21-L103))
- **Przyjmuje:** `source_code: str`
- **Zwraca:** `dict` (`valid`, `error_type`, `error_message`, `logs`, `dfa`, `target_code`)
- **Co robi:** Spina 5 etapów: Lexer → Parser → AST → Walidator → Generator DFA/Pythona. Przy błędzie semantycznym blokuje `target_code`, ale zwraca `dfa` do GUI.

```python
tree = parser.program()
ast = AstBuilderVisitor().visit(tree)
validator.validate(ast)                 # rzuca SemanticError przy kolizji / złym przejściu
dfa_dict = DfaGenerator.generate(ast)
if is_valid:
    target_code = PythonCodeGenerator.generate_from_dfa(dfa_dict)
```

---

### ② Budowa AST — `AstBuilderVisitor` ([`src/ast_builder.py#L6-L78`](src/ast_builder.py#L6-L78))
- **Przyjmuje:** konteksty drzewa ANTLR4 (`ProgramContext`, `IntersectionContext`, `StepDefContext`)
- **Zwraca:** [`IntersectionNode`](src/ast_nodes.py#L24-L30) z listą [`StepNode`](src/ast_nodes.py#L17-L22) (czas przeliczony przez [`parse_duration_to_ms`](src/ast_nodes.py#L4-L15))
- **Co robi:** Odrywa dane programu od drzewa ANTLR i buduje niezależne AST.

```python
def visitIntersection(self, ctx: TrafficLightParser.IntersectionContext) -> IntersectionNode:
    node = IntersectionNode(name=ctx.STRING_LITERAL().getText().strip('"'), line=ctx.start.line)
    node.directions = self.visit(ctx.directionsSection())
    node.collisions = self.visit(ctx.collisionsSection()) if ctx.collisionsSection() else []
    node.steps = self.visit(ctx.cycleSection())
    return node
```

---

### ③ Weryfikacja semantyczna i kolizji — `SemanticValidator.validate` ([`src/semantic_validator.py#L52-L59`](src/semantic_validator.py#L52-L59))
- **Przyjmuje:** `node: IntersectionNode`
- **Zwraca:** `None` lub rzuca [`SemanticError`](src/semantic_validator.py#L4-L27) (`CollisionConflictException`, `InvalidPhaseTransitionError`, `InvalidTimeDurationError`, `IncompleteStepDefinitionError`)
- **Co robi:** Sprawdza kompletność kroków, dozwolone stany ([`ALLOWED_STATES_BY_TYPE`](src/semantic_validator.py#L31-L50)), brak jednoczesnego sygnału zezwalającego dla par kolizyjnych ([`_validate_collision_safety`](src/semantic_validator.py#L125-L145)) oraz obowiązkowe fazy przejściowe i min. 2s `ZOLTE` ([`_validate_transitions`](src/semantic_validator.py#L147-L199)).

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

---

### ④ Generator automatu Moore'a (IR) — `DfaGenerator.generate` ([`src/dfa_generator.py#L31-L54`](src/dfa_generator.py#L31-L54))
- **Przyjmuje:** `node: IntersectionNode`
- **Zwraca:** `Dict[str, Any]` (`{"name", "directions", "states"}`) — każdy stan ma `id`, `duration_ms`, `outputs` (z [`STATE_MAP`](src/dfa_generator.py#L5-L19)) i `next_state` (`(idx + 1) % n`)
- **Co robi:** Zamienia AST w deterministyczny automat skończony Moore'a.

```python
for idx, step in enumerate(node.steps):
    outputs = {d: STATE_MAP.get(s, s) for d, s in step.assignments.items()}
    states_output.append({
        "id": idx,
        "duration_ms": step.duration_ms,
        "outputs": outputs,
        "next_state": (idx + 1) % n
    })
```

---

### ⑤ Generator kodu docelowego — `PythonCodeGenerator.generate_from_dfa` ([`src/code_generator.py#L20-L155`](src/code_generator.py#L20-L155))
- **Przyjmuje:** `dfa: Dict[str, Any]`
- **Zwraca:** `str` — samodzielny, wykonywalny skrypt Pythona z klasą `TrafficLightController` i CLI (`--cycles`, `--speed`, `--dry-run`)
- **Co robi:** Wstrzykuje tabelę stanów DFA w szablon autonomicznego sterownika sygnalizacji.

```python
directions_json = json.dumps(dfa.get("directions", {}), indent=4, ensure_ascii=False)
states_json = json.dumps(dfa.get("states", []), indent=4, ensure_ascii=False)
# -> zwraca gotowy skrypt z DIRECTIONS, STATES i TrafficLightController.run(...)
```
