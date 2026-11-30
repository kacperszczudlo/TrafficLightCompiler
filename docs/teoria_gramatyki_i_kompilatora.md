# TrafficLight DSL: gramatyka, ANTLR i kompilator (esencja na 5 minut)

**Plan wystąpienia:**
- punkty 1–2 (1 min),
- punkty 3–5 (1,5 min),
- punkty 6–7 (1 min),
- punkty 8–9 (1,5 min),
- punkt 10 to odpowiedzi na pytania.

---

## 1. Wizja: co chcemy osiągnąć

- **Problem.** Programy sterowników świateł pisze się ręcznie, w C albo dla sterowników PLC. Łatwo wtedy przez pomyłkę dać zielone dwóm kierunkom, których tory się przecinają.
- **Rozwiązanie.** Własny **język formalny** (DSL), w którym opisuje się skrzyżowanie, oraz **kompilator**, który:
  1. sprawdza, czy opis jest poprawny i bezpieczny, i odpowiada **YES albo NO**,
  2. przy YES **generuje kod** sterownika.

## 2. Co język zapisuje: mikroczynności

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

Z czego zbudowany jest cykl:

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

## 3. Język formalny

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

## 4. Gramatyka: jak jest zdefiniowana

Gramatyka jest w pliku [grammar/TrafficLight.g4](../grammar/TrafficLight.g4). Formalnie to **G = (N, T, P, S)**:
- **N**, nieterminale: 11 reguł parsera: `program`, `intersection`, `directionsSection`, `directionDef`, `signalType`, `collisionsSection`, `collisionDef`, `cycleSection`, `stepDef`, `stateAssignment`, `lightState`,
- **T**, terminale: 35 typów tokenów i `EOF`, wszystkie wypisane w punkcie 3,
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

**Reguły leksera**, czyli budowa tokenów ze znaków:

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

## 5. Typ gramatyki i co z niego wynika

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

## 6. ANTLR i parser: z gramatyki generujemy kod

Polecenie:

```
java -jar antlr-4.13.2-complete.jar -Dlanguage=Python3 -visitor -o src/generated grammar/TrafficLight.g4
```

Co powstaje w `src/generated`:
- `TrafficLightLexer.py`: lekser,
- `TrafficLightParser.py`: parser,
- `TrafficLightVisitor.py`: szkielet do budowy AST.

**Jak gramatyka zamienia się w kod** (parser rekurencyjnie zstępujący):

| W gramatyce | W wygenerowanym kodzie |
|---|---|
| reguła `stepDef` | metoda `stepDef()` |
| token `'krok'` | `self.match(TrafficLightParser.T__15)`, gdzie `T__15` to token `'krok'`: sprawdź i zjedz token |
| `X?` | `if` na następnym tokenie, np. `if _la==13:` (13 = `'kolizje'`) |
| `X*` | `while` na następnym tokenie, np. `while _la==35:` (35 = `ID`) |
| `A \| B` | wybór alternatywy po jednym tokenie |

**Co robi parser:**
- czyta tokeny od lewej i sprawdza, czy ich kolejność zgadza się z regułami,
- każda reguła to funkcja, a funkcje wywołują się nawzajem. **Stos wywołań to stos automatu ze stosem**,
- przy wyborze (`*`, `?`, `|`) podgląda 1 następny token. Na przykład `kolizje` oznacza „wejdź w sekcję kolizji”, a `cykl` oznacza „pomiń ją”,
- wynik to **drzewo wyprowadzenia** (korzeń `program`, węzły = reguły, liście = tokeny) albo błąd składniowy z numerem linii i kolumny.

ANTLR 4 używa algorytmu ALL(\*) (Parr, Harwell, Fisher, OOPSLA 2014). U nas wszystkie decyzje są LL(1), dlatego w wygenerowanym parserze nie ma ani jednego wywołania `adaptivePredict`.

## 7. Co z czego wynika: cały proces

```
tekst .traffic
  → LEKSER   (wyrażenia regularne)       → tokeny                 błąd → NO
  → PARSER   (gramatyka bezkontekstowa)  → drzewo wyprowadzenia   błąd → NO
  → AST      (Visitor)                   → kierunki, kolizje, kroki
  → ANALIZA SEMANTYCZNA                  → czy bezpieczny?        błąd → NO
  → YES → GENERATOR KODU                 → automat Moore'a (JSON) + sterownik.py
```

1. Język jest nieskończony, więc potrzebny jest skończony opis: **gramatyka**.
2. Tokeny nie mają zagnieżdżeń, więc wystarczą **wyrażenia regularne**. Robi to lekser.
3. Program ma bloki w blokach: skrzyżowanie zawiera sekcje, `cykl` zawiera kroki, a krok zawiera przypisania. Dlatego potrzebna jest **gramatyka bezkontekstowa**. Robi to parser i buduje drzewo.
4. Gramatyka bezkontekstowa nie widzi **kontekstu**: czy kierunek zadeklarowano i jakiego jest typu. To sprawdza **analiza semantyczna**.
5. Poprawny program jest **tłumaczony** przez drzewo na automat i kod.

## 8. Czy to, co zapiszemy, jest poprawne? Trzy poziomy sprawdzania

Przykłady to pojedyncze zmiany w [examples/rondo_autorskie.traffic](../examples/rondo_autorskie.traffic). Komunikaty są prawdziwe:

| Poziom | Kto sprawdza | Zapis | Wynik |
|---|---|---|---|
| leksykalny | lekser | `krok(czas: 25)`, czyli brak jednostki | NO: `token recognition error at: '25)'` |
| składniowy | parser | `Wlot_Zachod ZIELONE;`, czyli brak `:` | NO: `missing ':' at 'ZIELONE'` |
| semantyczny | walidator | `Piesi_Przejscia: TRAM_JAZDA;`, czyli stan tramwajowy dla pieszych | NO: `InvalidLightStateForTypeException` |
| semantyczny | walidator | `Wlot_Zachod: ZIELONE;` i `Wlot_Poludnie: ZIELONE;` w jednym kroku, choć zadeklarowano `Wlot_Zachod <-> Wlot_Poludnie;` | NO: `CollisionConflictException` |
| — | — | cały plik bez zmian | **YES** |

**Co sprawdza semantyka:**
- czy kierunki są zadeklarowane,
- czy każdy krok ustawia wszystkie kierunki,
- czy stan pasuje do typu sygnalizatora,
- czy nie ma kolizji,
- czy przejścia faz są bezpieczne, np. po `ZIELONE` musi być `ZOLTE` przez co najmniej 2 s,
- czy czas kroku jest większy od 0,
- czy cykl ma co najmniej 2 kroki.

**Dlaczego tego nie sprawdza gramatyka:**
- To, czy `TRAM_JAZDA` jest dozwolone, zależy od deklaracji w innym miejscu pliku, czyli od **kontekstu**. Gramatyka bezkontekstowa go nie widzi.
- „Deklaracja przed użyciem” to wzorzec { w c w }: to samo słowo musi wystąpić dwa razy. Taki język **nie jest bezkontekstowy**, co dowodzi lemat o pompowaniu (Dragon Book §4.3.5).
- Dlatego **L(programy poprawne) ⊂ L(G)**. Gramatyka opisuje programy dobrze zbudowane, a semantyka wybiera spośród nich bezpieczne.

## 9. Co na wyjściu: YES/NO czy generowanie kodu? Oba

1. **Werdykt**, czyli odpowiedź na pytanie „czy program ∈ L?”:
   - `VALID: YES` i kod wyjścia 0,
   - albo `VALID: NO`, rodzaj błędu, linia i kolumna oraz kod wyjścia 1.
2. **Generowanie kodu**, tylko przy YES:
   - **automat Moore'a** M = (Q, Σ, Δ, δ, λ, q₀) w JSON:
     - każdy krok to stan qᵢ,
     - kolejność kroków to przejście δ(qᵢ, TICK) = q₍ᵢ₊₁₎ mod n,
     - światła w kroku to wyjście λ(qᵢ),
     - czas kroku to `duration_ms`;
   - **sterownik.py**: program, który wykonuje ten automat w czasie rzeczywistym.

Pierwszy z 7 stanów automatu wygenerowanego z `rondo_autorskie.traffic`:

```json
{"id": 0, "duration_ms": 25000,
 "outputs": {"Wlot_Zachod": "GREEN", "Wlot_Wschod": "GREEN", "Wlot_Poludnie": "RED", "Wlot_Polnoc": "RED",
             "Tramwaj_Linia_WE": "TRAM_GO", "Tramwaj_Linia_NS": "TRAM_STOP", "Piesi_Przejscia": "RED"},
 "next_state": 1}
```

W projekcie są **dwa różne automaty**:
- **automat skończony w lekserze**: rozpoznaje tokeny, jest narzędziem kompilatora,
- **automat Moore'a na wyjściu**: model sterownika, czyli produkt kompilacji.

## 10. Szybkie odpowiedzi na pytania

- **Typ gramatyki?** Bezkontekstowa (typ 2) dla składni i regularna (typ 3) dla tokenów.
- **Jednoznaczna?** Tak, bo jest LL(1).
- **Jaki parser generuje ANTLR?** Rekurencyjnie zstępujący, z algorytmem ALL(\*). U nas wystarcza LL(1).
- **Drzewo parsowania a AST?** Drzewo parsowania ma wszystkie tokeny, także `{` i `;`. AST zawiera tylko znaczenie: kierunki, kolizje i kroki.
- **Czy język jest naprawdę bezkontekstowy?** Gramatyka tak. Sam język składniowy jest nawet regularny, bo głębokość klamer jest stała i nie ma samozagnieżdżenia. Parser stosujemy, bo daje drzewo potrzebne do generacji kodu.
- **Dlaczego `krok` nie może być nazwą kierunku?** W lekserze słowa kluczowe mają pierwszeństwo przed `ID`.
