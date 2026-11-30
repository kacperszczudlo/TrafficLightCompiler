# Gramatyka języka TrafficLight i teoria kompilatora

**Wyjaśnienie od zera, krok po kroku**

> **Dla kogo.** Dla osoby, która nie miała wcześniej do czynienia z językami formalnymi ani z kompilatorami, a musi zrozumieć nasz projekt i opowiedzieć o nim na zajęciach.
>
> **Jak czytać.** Po kolei: każdy rozdział korzysta tylko z tego, co wyjaśniono wcześniej.
> - Części I–III tłumaczą wszystko po ludzku, na przykładach.
> - Część IV mówi to samo językiem teorii, czyli podaje definicje, których oczekuje wykładowca.
> - Część V opisuje, co dzieje się po sprawdzeniu składni: sens programu i wynik.
> - Część VI to ściąga na obronę, słowniczek i źródła.
>
> Ramki zaczynające się od **„→ Z tego wynika”** pokazują, jak jedna rzecz wynika z poprzedniej. To jest główna nić tego dokumentu. Nieznane słowo? Zajrzyj do słowniczka w rozdziale 28.
>
> **Skąd są przykłady.** Tokeny, drzewa, AST, komunikaty błędów, automat i kod sterownika pochodzą z uruchomienia prawdziwego kompilatora z tego repozytorium. Jego lekser i parser zostały wygenerowane przez ANTLR 4.13.2. Zbiory FIRST/FOLLOW, tabelę LL(1), wyprowadzenie i przebieg automatu ze stosem policzył program pomocniczy na podstawie naszej gramatyki w postaci BNF (rozdział 15). Tokeny dostarczył mu prawdziwy lekser. Nic nie zostało wpisane z pamięci.

---

## Spis treści

**Część I. Intuicja: o co w ogóle chodzi**
1. Po co jest ten projekt
2. Program Mini, na którym pracujemy
3. Analogia z językiem polskim
4. Trzy sita, czyli jak kompilator sprawdza program

**Część II. Gramatyka: jak działa**

5. Jak czytać regułę gramatyki
6. Mapa reguł
7. Reguły parsera po kolei
8. Reguły leksera po kolei
9. Wszystkie tokeny języka

**Część III. Gramatyka w akcji**

10. Lekser: jak tekst zamienia się w tokeny
11. Parser: jak sprawdzana jest kolejność tokenów
12. Drzewo wyprowadzenia
13. Co dokładnie generuje ANTLR

**Część IV. Teoria formalna**

14. Alfabet, słowo, język
15. Gramatyka formalna
16. Wyprowadzenie
17. Hierarchia Chomsky'ego
18. Jednoznaczność, FIRST, FOLLOW i LL(1)
19. Parser jako automat ze stosem
20. Algorytm ALL(\*) w ANTLR 4

**Część V. Od drzewa do wyniku**

21. AST, czyli drzewo abstrakcyjne
22. Analiza semantyczna: czego gramatyka nie potrafi
23. Wyjście, część 1: YES albo NO
24. Wyjście, część 2: automat Moore'a i kod sterownika
25. Pytanie‑pułapka: czy nasz język jest bezkontekstowy

**Część VI. Ściąga**

26. Pytania na obronę i krótkie odpowiedzi
27. Znane rozbieżności do poprawienia
28. Słowniczek
29. Źródła

**Dodatki**

- A. Stos reguł dla każdego tokenu programu Mini
- B. Pełny plik sterownik.py wygenerowany dla programu Mini
- C. Polecenia do pokazania na zajęciach

---

# Część I. Intuicja: o co w ogóle chodzi

## 1. Po co jest ten projekt

### Problem

Światłami na skrzyżowaniu steruje **sterownik**: mały komputer, który co jakiś czas przełącza sygnalizatory. Jego program zwykle pisze się ręcznie, w języku C albo w specjalnych językach sterowników przemysłowych (PLC). Łatwo przy tym o pomyłkę, która może skończyć się wypadkiem. Wystarczy przez nieuwagę dać zielone światło dwóm kierunkom, których tory jazdy się przecinają.

### Pomysł

Zamiast pisać program sterownika ręcznie, opisujemy skrzyżowanie w prostym języku zaprojektowanym specjalnie do tego celu. Taki język nazywa się **językiem dziedzinowym** (ang. *DSL, Domain-Specific Language*). Opisujemy w nim, **co** ma się dziać na skrzyżowaniu, a nie **jak** to zaprogramować.

Resztą zajmuje się **kompilator**, czyli program, który:

1. czyta nasz opis,
2. sprawdza, czy opis jest poprawnie zapisany i czy jest bezpieczny, i odpowiada **YES** albo **NO**,
3. jeśli odpowiedź brzmi YES, sam **generuje** program sterownika.

### Co opisujemy w języku

Każdy program w naszym języku składa się z trzech części, czyli **sekcji**:

| Sekcja | Co w niej zapisujemy | Przykład | Co przykład znaczy |
|---|---|---|---|
| `kierunki` | jakie sygnalizatory są na skrzyżowaniu i jakiego są typu | `P1: piesi;` | „P1 to sygnalizator dla pieszych” |
| `kolizje` | które kierunki nie mogą dostać zielonego jednocześnie | `P1 <-> P2;` | „P1 i P2 się wykluczają” |
| `cykl` | kolejne kroki: ile trwają i jakie światła się w nich palą | `krok(czas: 10s) { P1: ZIELONE; P2: CZERWONE; }` | „przez 10 sekund P1 ma zielone, a P2 czerwone” |

Dostępne typy sygnalizatorów:
- `pojazdy` i `samochody` (to synonimy): zwykłe trzykomorowe światła,
- `piesi`: światła dla pieszych,
- `tramwaje`: sygnalizatory tramwajowe,
- `kolej`: przejazd kolejowy z rogatkami,
- `rowery`: światła dla rowerów.

### Mikroczynności

Najmniejsza rzecz, jaką da się zapisać w naszym języku, to jedna elementarna czynność sterownika: „ustaw ten sygnalizator w ten stan”. Nazywamy ją **mikroczynnością**. Z mikroczynności budujemy coraz większe całości:

| Poziom | Zapis w języku | Znaczenie |
|---|---|---|
| mikroczynność | `P1: ZIELONE;` | ustaw sygnalizator P1 na zielone |
| krok | `krok(czas: 10s) { P1: ZIELONE; P2: CZERWONE; }` | zestaw mikroczynności obowiązujących jednocześnie przez 10 sekund |
| cykl | `cykl { krok(czas: 10s) { P1: ZIELONE; P2: CZERWONE; } krok(czas: 10s) { P1: CZERWONE; P2: ZIELONE; } }` | ciąg kroków; po ostatnim kroku sterownik wraca do pierwszego i tak w kółko |

### Co jest na wyjściu

Wykładowca pyta: „yes/no czy generowanie kodu?”. Nasz kompilator robi **jedno i drugie**:

- **zawsze** wypisuje werdykt: `VALID: YES` (program kończy się kodem wyjścia 0) albo `VALID: NO` (kod wyjścia 1) z opisem błędu: w której linii, w której kolumnie i co jest źle;
- **przy YES** dodatkowo generuje:
  - **automat Moore'a** zapisany w formacie JSON, czyli matematyczny model działania sterownika,
  - gotowy program w Pythonie, **sterownik.py**, który ten automat wykonuje w czasie rzeczywistym.

> **→ Z tego wynika:** nasz język opisuje *program sterownika*, złożony z mikroczynności pogrupowanych w kroki. Kompilator jest jednocześnie „sprawdzaczem”, który odpowiada YES albo NO, i „tłumaczem”, który zamienia opis na działający kod.

---

## 2. Program Mini, na którym pracujemy

Przez cały dokument używamy jednego, celowo małego programu o nazwie **Mini**. Ma dwa przejścia dla pieszych, które się wykluczają, i cykl z dwoma krokami. Oto ten program z komentarzami. Komentarz zaczyna się od `//` i jest tylko dla ludzi.

```
skrzyzowanie "Mini" {          // nazwa skrzyżowania
    kierunki {                 // SEKCJA 1: jakie mamy sygnalizatory
        P1: piesi;             //   P1 to sygnalizator dla pieszych
        P2: piesi;             //   P2 to też sygnalizator dla pieszych
    }
    kolizje {                  // SEKCJA 2: kto z kim nie może mieć zielonego naraz
        P1 <-> P2;             //   P1 i P2 się wykluczają
    }
    cykl {                     // SEKCJA 3: co się dzieje w czasie
        krok(czas: 10s) {      //   krok 1 trwa 10 sekund:
            P1: ZIELONE;       //     P1 ma zielone
            P2: CZERWONE;      //     P2 ma czerwone
        }
        krok(czas: 10s) {      //   krok 2 trwa 10 sekund:
            P1: CZERWONE;      //     P1 ma czerwone
            P2: ZIELONE;       //     P2 ma zielone
        }
    }                          // po kroku 2 sterownik wraca do kroku 1
}
```

Kompilator wyrzuca komentarze na samym początku pracy (rozdział 8). Dlatego dalej używamy tej samej wersji **bez komentarzy**. Numery linii przydadzą się w następnych rozdziałach:

```
 1  skrzyzowanie "Mini" {
 2      kierunki {
 3          P1: piesi;
 4          P2: piesi;
 5      }
 6      kolizje {
 7          P1 <-> P2;
 8      }
 9      cykl {
10          krok(czas: 10s) {
11              P1: ZIELONE;
12              P2: CZERWONE;
13          }
14          krok(czas: 10s) {
15              P1: CZERWONE;
16              P2: ZIELONE;
17          }
18      }
19  }
20  (koniec pliku)
```

Ten program jest **poprawny**: kompilator odpowiada na niego `VALID: YES`. W każdym kroku dokładnie jeden z kierunków P1 i P2 ma zielone, więc kolizja nigdy nie występuje.

Większy, prawdziwy przykład, czyli rondo z czterema wlotami, dwiema liniami tramwajowymi i przejściami dla pieszych, jest w pliku [examples/rondo_autorskie.traffic](../examples/rondo_autorskie.traffic).

---

## 3. Analogia z językiem polskim

Każdy język, także polski, ma kilka „pięter”:

1. **Litery**: a, b, c, …
2. **Słowa**, zbudowane z liter: „Ala”, „ma”, „kota”. Nie każdy ciąg liter jest słowem. „mx” słowem nie jest.
3. **Zdania**, zbudowane ze słów według reguł gramatyki, na przykład „zdanie = podmiot + orzeczenie + dopełnienie”. Nie każdy ciąg słów jest zdaniem. W „Ala kota.” brakuje orzeczenia.
4. **Sens.** Zdanie może być zbudowane poprawnie, a mimo to nie mieć sensu. Słynny przykład Noama Chomsky'ego, twórcy teorii z rozdziału 17, brzmi: *„Colorless green ideas sleep furiously”*, czyli „Bezbarwne zielone idee śpią wściekle”. Gramatycznie wszystko się zgadza, ale zdanie nie ma sensu.

Nasz język ma dokładnie takie same piętra:

| Piętro | Język polski | Nasz język | Kto to sprawdza w kompilatorze |
|---|---|---|---|
| znaki | litery | litery, cyfry, `{`, `}`, `:`, `;` i inne znaki | nikt osobno, znaki czyta lekser |
| słowa | „Ala”, „ma”, „kota” | **tokeny**: `krok`, `ZIELONE`, `P1`, `10s`, `{` | **lekser** |
| zdania | zdanie zbudowane według reguł | program zbudowany według **gramatyki** | **parser** |
| sens | czy zdanie ma sens | czy program ma sens i jest bezpieczny | **analiza semantyczna** |
| przekład | tłumaczenie tekstu na angielski | wygenerowanie programu sterownika | **generator kodu** |

Są więc trzy rodzaje błędów. Wszystkie przykłady z prawej kolumny zostały sprawdzone na naszym kompilatorze:

| Rodzaj błędu | Po polsku | W naszym języku |
|---|---|---|
| **leksykalny**: złe „słowo” | „Ala m@ kota”: takiego słowa nie ma | `krok(czas: 10)`: `10` bez jednostki nie jest żadnym tokenem |
| **składniowy**: zła budowa | „Ala kota.”: brakuje orzeczenia | `P1 ZIELONE;`: brakuje dwukropka |
| **semantyczny**: brak sensu | „Bezbarwne zielone idee śpią wściekle” | `P1: TRAM_JAZDA;`: sygnał tramwajowy dla przejścia dla pieszych |

> **→ Z tego wynika:** kompilator musi sprawdzać program na kilku piętrach, po kolei. Każde piętro wyłapuje inny rodzaj błędów. Gramatyka, o której jest ten dokument, opisuje piętra „słowa” i „zdania”.

---

## 4. Trzy sita, czyli jak kompilator sprawdza program

Program przechodzi przez trzy sita. Każde zatrzymuje inny rodzaj błędu. Jeśli program przejdzie przez wszystkie trzy, kompilator mówi YES i generuje kod.

```
  Tekst programu (plik .traffic)
        │
        ▼
  ┌─────────────────────────────────┐
  │ SITO 1: LEKSER                  │  dzieli tekst na tokeny („słowa”)
  │ (wygenerowany przez ANTLR)      │  zatrzymuje: nieznane znaki i słowa  →  błąd leksykalny
  └─────────────────────────────────┘
        │  ciąg tokenów, np.  'skrzyzowanie'  STRING_LITERAL  '{'  'kierunki'  '{'  ID  ':'  'piesi'  ';'
        │  (pełna lista dla programu Mini jest w rozdziale 10)
        ▼
  ┌─────────────────────────────────┐
  │ SITO 2: PARSER                  │  sprawdza kolejność tokenów według gramatyki
  │ (wygenerowany przez ANTLR)      │  zatrzymuje: złą budowę programu  →  błąd składniowy
  └─────────────────────────────────┘
        │  drzewo wyprowadzenia (rozdział 12)
        ▼
  BUDOWA AST (napisana ręcznie)        z drzewa zostaje samo znaczenie (rozdział 21)
        │
        ▼
  ┌─────────────────────────────────┐
  │ SITO 3: ANALIZA SEMANTYCZNA     │  sprawdza sens i bezpieczeństwo
  │ (napisana ręcznie)              │  zatrzymuje: kolizje, złe typy, złe przejścia  →  błąd semantyczny
  └─────────────────────────────────┘
        │
        ├──── błąd na którymkolwiek sicie  →  VALID: NO  (kod wyjścia 1)
        ▼
  VALID: YES  (kod wyjścia 0)
        │
        ▼
  GENERATOR KODU (napisany ręcznie)  →  automat Moore'a (JSON)  +  sterownik.py
```

Uwaga do szczegółów: przy błędzie **semantycznym** kompilator i tak buduje model automatu, żeby interfejs graficzny mógł pokazać, do jakiej kolizji by doszło. Nie generuje wtedy jednak pliku sterownik.py. Przy błędzie leksykalnym albo składniowym nie powstaje nic, bo nie ma z czego budować.

Które części kompilatora wygenerowało narzędzie, a które napisano ręcznie:

| Element kompilatora | Plik | Skąd się wziął |
|---|---|---|
| lekser (sito 1) | [src/generated/TrafficLightLexer.py](../src/generated/TrafficLightLexer.py) | **wygenerowany automatycznie** przez ANTLR z reguł leksera |
| parser (sito 2) | [src/generated/TrafficLightParser.py](../src/generated/TrafficLightParser.py) | **wygenerowany automatycznie** przez ANTLR z reguł parsera |
| szkielet „wizytatora” drzewa | [src/generated/TrafficLightVisitor.py](../src/generated/TrafficLightVisitor.py) | **wygenerowany automatycznie** (opcja `-visitor`) |
| budowa AST | [src/ast_builder.py](../src/ast_builder.py) i [src/ast_nodes.py](../src/ast_nodes.py) | napisana ręcznie |
| analiza semantyczna (sito 3) | [src/semantic_validator.py](../src/semantic_validator.py) | napisana ręcznie |
| generator automatu | [src/dfa_generator.py](../src/dfa_generator.py) | napisany ręcznie |
| generator sterownika | [src/code_generator.py](../src/code_generator.py) | napisany ręcznie |
| całość, czyli 5 etapów po kolei | [compiler.py](../compiler.py) | napisana ręcznie |

> **→ Z tego wynika:** żeby dostać lekser i parser, piszemy tylko **gramatykę**. Na tym polega sens użycia ANTLR: z opisu języka formalnego, czyli z gramatyki, narzędzie samo generuje kod, który ten język rozpoznaje. To jest dokładnie punkt z notatek: „żeby ANTLR wygenerował kod z języka formalnego”.

---

# Część II. Gramatyka: jak działa

## 5. Jak czytać regułę gramatyki

**Gramatyka** to zbiór **reguł**. Każda reguła mówi, z czego składa się jakiś kawałek programu. Działa to jak instrukcja składania mebli: „Krok składa się z: słowa `krok`, nawiasu, słowa `czas`, …”.

Cała nasza gramatyka jest w jednym pliku: [grammar/TrafficLight.g4](../grammar/TrafficLight.g4), który ma 104 linie. Format `.g4` to zapis narzędzia ANTLR w wersji 4. Pierwsza linia pliku to `grammar TrafficLight;`. Oznacza ona gramatykę **łączoną**: w jednym pliku są reguły i dla leksera, i dla parsera.

### Budowa reguły

Każda reguła wygląda tak:

```
nazwa
    : z czego się składa
    ;
```

Czytamy to: „**nazwa** składa się z …”. Dwukropek `:` znaczy „składa się z”, a średnik `;` kończy regułę.

### Legenda: co znaczą znaki w regułach

| Zapis w regule | Co znaczy | Przykład z naszej gramatyki |
|---|---|---|
| `'krok'` (w apostrofach) | w programie musi stać **dokładnie ten tekst** | `'krok'` pasuje tylko do `krok` |
| `ID`, `TIME_LITERAL` (WIELKIE LITERY) | **rodzaj słowa**, czyli token zdefiniowany osobną regułą leksera | `ID` pasuje do `P1`, `Wlot_Zachod` |
| `stepDef` (zaczyna się małą literą) | **odwołanie do innej reguły**: „tu ma stać cały krok” | `stepDef` w regule `cycleSection` |
| `A B C` (obok siebie) | najpierw A, potem B, potem C, w tej kolejności | `ID ':' signalType ';'` |
| `X*` | X może wystąpić **dowolnie wiele razy**: 0, 1, 2, … razy | `directionDef*`: dowolnie wiele deklaracji kierunków, także wcale |
| `X?` | X może wystąpić **raz albo wcale**, czyli jest opcjonalne | `collisionsSection?`: sekcja kolizji jest nieobowiązkowa |
| `A \| B` | **albo** A, **albo** B | `'piesi' \| 'kolej'` |
| `( … )` | nawiasy grupują kilka elementów | `('ms' \| 's' \| 'm')` |
| `EOF` | koniec pliku (ang. *End Of File*) | `program : intersection EOF ;` |
| `[0-9]` | jeden znak z podanego zakresu | `[0-9]`: jedna cyfra |
| `~[ … ]` | jeden dowolny znak **oprócz** wymienionych | `~[\r\n]`: dowolny znak oprócz końca linii |
| `.` | jeden dowolny znak | `'\\' .`: backslash i jakikolwiek znak za nim |
| `.*?` | dowolnie dużo dowolnych znaków, ale **jak najmniej**: do pierwszego miejsca, w którym da się zakończyć | `'/*' .*? '*/'`: komentarz kończy się na pierwszym `*/` |
| `-> skip` | wyrzuć znaleziony kawałek i nie przekazuj go dalej | spacje i komentarze |
| `//` w pliku .g4 | komentarz w samej gramatyce, ANTLR go ignoruje | `// Piesi` w regule `lightState` |

### Dwa rodzaje reguł

- Reguły, których nazwa zaczyna się **małą literą**, na przykład `program` czy `stepDef`, to **reguły parsera**. Mówią, jak z tokenów zbudować program. To jest „gramatyka zdań”. W pliku są w liniach 7–76.
- Reguły, których nazwa jest pisana **WIELKIMI LITERAMI**, na przykład `ID` czy `TIME_LITERAL`, to **reguły leksera**. Mówią, jak ze znaków zbudować token. To jest „pisownia słów”. W pliku są w liniach 82–104.

### Przykład: czytamy regułę `stepDef` krok po kroku

```antlr
stepDef
    : 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{'
        stateAssignment*
      '}'
    ;
```

**Po ludzku:** krok (`stepDef`) składa się z:
1. słowa `krok`,
2. nawiasu otwierającego `(`,
3. słowa `czas`,
4. dwukropka `:`,
5. jakiegoś czasu, czyli tokenu `TIME_LITERAL`, na przykład `10s`,
6. nawiasu zamykającego `)`,
7. klamry otwierającej `{`,
8. dowolnie wielu przypisań stanu (`stateAssignment*`), także zera,
9. klamry zamykającej `}`.

Tak reguła „przykłada się” do prawdziwego tekstu z linii 10–13 programu Mini:

```
reguła:   'krok'  '('  'czas'  ':'  TIME_LITERAL  ')'  '{'   stateAssignment*     '}'
            │      │     │      │        │         │    │          │              │
tekst:     krok    (    czas    :       10s        )    {    P1: ZIELONE;          }
                                                             P2: CZERWONE;
```

Część `stateAssignment*` objęła tu **dwa** przypisania: `P1: ZIELONE;` i `P2: CZERWONE;`.

**Co pasuje do tej reguły:**
- `krok(czas: 10s) { P1: ZIELONE; P2: CZERWONE; }`
- `krok(czas: 500ms) { }`: zero przypisań też jest dozwolone, bo `*` oznacza „0 lub więcej”
- `krok(czas:10s){P1:ZIELONE;P2:CZERWONE;}`: spacje i znaki nowej linii nie mają znaczenia, bo lekser je wyrzuca (rozdział 8)

**Co nie pasuje:**
- `krok(10s) { P1: ZIELONE; }`: brakuje słowa `czas` i dwukropka,
- `krok(czas: 10s) P1: ZIELONE;`: brakuje klamer,
- `Krok(czas: 10s) { P1: ZIELONE; }`: wielkość liter ma znaczenie, a `Krok` to nie jest słowo `krok`.

> **→ Z tego wynika:** reguła gramatyki to dokładny przepis na kawałek programu. Jeśli tekst nie trzyma się przepisu co do joty, czyli brakuje jednego znaku albo zamieniono kolejność, program jest niepoprawny składniowo.

---

## 6. Mapa reguł

Nasza gramatyka ma **11 reguł parsera**. Każda z nich składa się z mniejszych, jak rosyjskie matrioszki albo jak spis treści książki z rozdziałami i podrozdziałami:

```
program                                         cały plik
└── intersection                                skrzyżowanie
    ├── directionsSection                       sekcja „kierunki”           (obowiązkowa)
    │   └── directionDef      (0 lub więcej)    jedna deklaracja kierunku
    │       └── signalType                      typ sygnalizatora
    ├── collisionsSection                       sekcja „kolizje”            (opcjonalna)
    │   └── collisionDef      (0 lub więcej)    jedna para kolizyjna
    └── cycleSection                            sekcja „cykl”               (obowiązkowa)
        └── stepDef           (0 lub więcej)    jeden krok
            └── stateAssignment (0 lub więcej)  jedno przypisanie, czyli mikroczynność
                └── lightState                  stan światła
```

Nazwy reguł po angielsku i ich polskie znaczenie:

| Reguła | Po polsku | Linie w pliku .g4 |
|---|---|---|
| `program` | cały program (plik) | 7–9 |
| `intersection` | skrzyżowanie | 11–17 |
| `directionsSection` | sekcja kierunków | 19–21 |
| `directionDef` | definicja (deklaracja) kierunku | 23–25 |
| `signalType` | typ sygnalizatora | 27–34 |
| `collisionsSection` | sekcja kolizji | 36–38 |
| `collisionDef` | definicja kolizji | 40–42 |
| `cycleSection` | sekcja cyklu | 44–46 |
| `stepDef` | definicja kroku | 48–52 |
| `stateAssignment` | przypisanie stanu | 54–56 |
| `lightState` | stan światła | 58–76 |

**Ważna obserwacja na później.** Na tej mapie **żadna reguła nie zawiera samej siebie**, ani bezpośrednio, ani przez inne reguły. Mapa jest zwykłym drzewem i nigdy nie „zawraca” do góry. Powtórzenia biorą się wyłącznie ze znaku `*`. Z tej obserwacji wynika zaskakujący wniosek teoretyczny, opisany w rozdziale 25.

---

## 7. Reguły parsera po kolei

Każdą regułę opisujemy według tego samego schematu:
- reguła z pliku,
- co znaczy po ludzku,
- co do niej pasuje,
- co nie pasuje, z prawdziwym komunikatem kompilatora,
- co warto wiedzieć.

Numery w nawiasach, na przykład „(nr 13)”, wskazują przykłady z dużej tabeli w rozdziale 23.

### 7.1. `program`: cały plik

```antlr
program
    : intersection EOF
    ;
```

**Po ludzku:** cały plik to dokładnie jedno skrzyżowanie, a zaraz po nim musi być koniec pliku.

**Po co jest `EOF`?** `EOF` to specjalny token oznaczający koniec pliku. Dzięki niemu parser sprawdza, że **cały** plik jest programem. Bez `EOF` parser przeczytałby poprawne skrzyżowanie, uznał pracę za skończoną i nie zauważyłby śmieci dopisanych na końcu.

**Nie pasuje:** słowo `koniec` dopisane po ostatniej klamrze daje `extraneous input 'koniec' expecting <EOF>` (nr 16). Czytamy to: „nadmiarowe wejście `koniec`, oczekiwano końca pliku”.

### 7.2. `intersection`: skrzyżowanie

```antlr
intersection
    : 'skrzyzowanie' STRING_LITERAL '{'
        directionsSection
        collisionsSection?
        cycleSection
      '}'
    ;
```

**Po ludzku:** skrzyżowanie zaczyna się słowem `skrzyzowanie`, po nim jest nazwa w cudzysłowie i klamra `{`. W środku są sekcje w **ściśle określonej kolejności**:
1. kierunki: obowiązkowo,
2. kolizje: nieobowiązkowo, co oznacza znak `?`,
3. cykl: obowiązkowo.

Całość zamyka klamra `}`.

**Pasuje:** program Mini, a także program Mini bez sekcji `kolizje`.

**Nie pasuje:**
- `skrzyzowanie Mini {`: nazwa bez cudzysłowu jest tokenem `ID`, a reguła wymaga `STRING_LITERAL`. Komunikat: `mismatched input 'Mini' expecting STRING_LITERAL` (nr 13). Czytamy: „niepasujące wejście `Mini`, oczekiwano tekstu w cudzysłowie”.
- sekcja `kolizje` wpisana po sekcji `cykl`: `mismatched input 'kolizje' expecting '}'` (nr 14). Po cyklu gramatyka pozwala już tylko na klamrę zamykającą.
- brak sekcji `cykl`: `mismatched input '}' expecting {'kolizje', 'cykl'}` (nr 15). Parser sam wypisał, co mogło stać w tym miejscu: albo opcjonalne `kolizje`, albo obowiązkowy `cykl`.

**Warto wiedzieć:** kolejność sekcji wymusza **sama gramatyka**. Nie trzeba tego sprawdzać w żadnym ręcznie napisanym kodzie.

### 7.3. `directionsSection`: sekcja kierunków

```antlr
directionsSection
    : 'kierunki' '{' directionDef* '}'
    ;
```

**Po ludzku:** słowo `kierunki`, klamra `{`, potem dowolnie wiele deklaracji kierunków (także zero), klamra `}`.

**Pasuje:** `kierunki { P1: piesi; P2: piesi; }` oraz `kierunki { }`. Pusta sekcja jest dozwolona składniowo.

**Warto wiedzieć:** pusta sekcja jest poprawna **składniowo**, ale analiza semantyczna ją odrzuci komunikatem `Skrzyżowanie 'X' nie zawiera żadnych zadeklarowanych kierunków.` (nr 17). To pierwszy przykład podziału pracy, który wróci jeszcze wiele razy: gramatyka jest „łagodna”, a dokładne wymagania sprawdza semantyka.

### 7.4. `directionDef`: deklaracja kierunku

```antlr
directionDef
    : ID ':' signalType ';'
    ;
```

**Po ludzku:** nazwa kierunku, dwukropek, typ sygnalizatora, średnik. To jest **deklaracja**: „P1 jest sygnalizatorem dla pieszych”.

**Pasuje:** `P1: piesi;`, `Wlot_Zachod: pojazdy;`, `Tramwaj_Linia_WE: tramwaje;`.

**Nie pasuje:**
- `krok: piesi;`: `krok` jest słowem kluczowym, a nie nazwą. Komunikat: `mismatched input 'krok' expecting {'}', ID}` (nr 9). Parser oczekiwał albo nazwy (`ID`), czyli kolejnej deklaracji, albo `}`, czyli końca sekcji.
- `P2: autobusy;`: nie ma takiego typu. Komunikat: `mismatched input 'autobusy' expecting {'pojazdy', 'samochody', 'piesi', 'tramwaje', 'kolej', 'rowery'}` (nr 10). Parser wypisał wszystkie sześć dozwolonych typów, bo dokładnie tyle zna z reguły `signalType`.

### 7.5. `signalType`: typ sygnalizatora

```antlr
signalType
    : 'pojazdy'
    | 'samochody'
    | 'piesi'
    | 'tramwaje'
    | 'kolej'
    | 'rowery'
    ;
```

**Po ludzku:** typ to jedno z sześciu słów. Pionowa kreska `|` znaczy „albo”.

**Warto wiedzieć:** `pojazdy` i `samochody` to synonimy. Analiza semantyczna dopuszcza dla nich dokładnie te same stany, a generator zamienia oba na ten sam typ `vehicles_3color`. `rowery` mają te same dozwolone stany co pojazdy, ale w wyniku dostają osobny typ `bicycles_3color`.

### 7.6. `collisionsSection`: sekcja kolizji

```antlr
collisionsSection
    : 'kolizje' '{' collisionDef* '}'
    ;
```

**Po ludzku:** słowo `kolizje`, klamra, dowolnie wiele par kolizyjnych, klamra. Cała sekcja jest opcjonalna, bo w regule `intersection` stoi przy niej znak `?`.

### 7.7. `collisionDef`: para kolizyjna

```antlr
collisionDef
    : ID '<->' ID ';'
    ;
```

**Po ludzku:** nazwa, strzałka `<->`, nazwa, średnik. Znaczy: „tych dwóch kierunków nie wolno puścić jednocześnie”.

**Warto wiedzieć:**
- `<->` to **jeden** token złożony z trzech znaków. Rozdzielony spacją (`< ->`) przestaje nim być. Lekser zgłasza wtedy trzy błędy `token recognition error`, a parser dodatkowo `missing '<->' at 'P2'` (nr 5).
- Gramatyka **nie sprawdza**, czy nazwy w kolizji zostały zadeklarowane. `P1 <-> P3;` jest składniowo poprawne. Błąd zgłasza dopiero semantyka (nr 18). Dlaczego gramatyka nie może tego sprawdzić, wyjaśnia rozdział 22.

### 7.8. `cycleSection`: sekcja cyklu

```antlr
cycleSection
    : 'cykl' '{' stepDef* '}'
    ;
```

**Po ludzku:** słowo `cykl`, klamra, dowolnie wiele kroków, klamra.

**Warto wiedzieć:**
- Gramatyka dopuszcza cykl z jednym krokiem, a nawet bez kroków. Semantyka wymaga co najmniej dwóch (nr 19).
- Gramatyka nie mówi nic o tym, że po ostatnim kroku wraca się do pierwszego. To znaczenie nadaje cyklowi dopiero generator kodu (rozdział 24).

### 7.9. `stepDef`: krok

```antlr
stepDef
    : 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{'
        stateAssignment*
      '}'
    ;
```

**Po ludzku:** całą tę regułę omówiliśmy szczegółowo w rozdziale 5. Krok to słowo `krok`, w nawiasie `czas:` i długość kroku, a potem w klamrach dowolnie wiele przypisań stanu.

**Nie pasuje:** `Krok(czas: 10s)`. Wielkość liter ma znaczenie: `Krok` to zwykła nazwa (`ID`), a nie słowo kluczowe. Komunikat: `mismatched input 'Krok' expecting {'}', 'krok'}` (nr 12). W tym miejscu parser mógł przyjąć tylko kolejny krok albo koniec cyklu.

### 7.10. `stateAssignment`: przypisanie stanu, czyli mikroczynność

```antlr
stateAssignment
    : ID ':' lightState ';'
    ;
```

**Po ludzku:** nazwa kierunku, dwukropek, stan światła, średnik. To jest właśnie **mikroczynność**: „ustaw ten sygnalizator w ten stan”.

**Nie pasuje:**
- brak średnika (`P1: ZIELONE` i dalej `P2: CZERWONE;`): `missing ';' at 'P2'` (nr 7). Czytamy: „brakuje `;` przed `P2`”.
- brak dwukropka (`P1 ZIELONE;`): `missing ':' at 'ZIELONE'` (nr 8).

### 7.11. `lightState`: stan światła

```antlr
lightState
    // Podstawowe (samochody / pojazdy / rowery)
    : 'CZERWONE'
    | 'CZERWONE_ZOLTE'
    | 'ZIELONE'
    | 'ZOLTE'
    | 'ZOLTE_MIGAJACE'
    | 'WYLACZONE'
    // Piesi
    | 'ZIELONE_MIGAJACE'
    // Tramwaje (sygnalizatory STK)
    | 'TRAM_STOJ'
    | 'TRAM_JAZDA'
    | 'TRAM_UWAGA'
    // Przejazd kolejowy / rogatki
    | 'PRZEJAZD_OTWARTY'
    | 'PRZEJAZD_OSTRZEZENIE'
    | 'PRZEJAZD_ZAMKNIETY'
    ;
```

**Po ludzku:** stan światła to jedno z 13 słów.

**Nie pasuje:** `P1: zielone;`, czyli stan pisany małymi literami. Komunikat (nr 11) wypisuje wszystkie 13 dozwolonych stanów: `mismatched input 'zielone' expecting {'CZERWONE', 'CZERWONE_ZOLTE', 'ZIELONE', 'ZOLTE', 'ZOLTE_MIGAJACE', 'WYLACZONE', 'ZIELONE_MIGAJACE', 'TRAM_STOJ', 'TRAM_JAZDA', 'TRAM_UWAGA', 'PRZEJAZD_OTWARTY', 'PRZEJAZD_OSTRZEZENIE', 'PRZEJAZD_ZAMKNIETY'}`.

**Bardzo ważne.** Gramatyka pozwala **każdemu** kierunkowi przypisać **każdy** z 13 stanów, także pieszym sygnał tramwajowy `TRAM_JAZDA`. To nie jest przeoczenie, tylko konieczność. W miejscu `P1: TRAM_JAZDA;` parser nie wie, jakiego typu jest `P1`, bo zapisano to w zupełnie innym miejscu pliku, w sekcji `kierunki`. Gramatyka tego rodzaju, jakiej używamy (bezkontekstowa), z definicji nie potrafi „zajrzeć” w inne miejsce tekstu. Wyjaśniają to rozdziały 17 i 22. Dlatego to, czy stan pasuje do typu, sprawdza analiza semantyczna (nr 23).

Które stany są dozwolone dla którego typu. To sprawdza semantyka, nie gramatyka:

| Typ sygnalizatora | Dozwolone stany | Stany oznaczające „wolno jechać/iść” |
|---|---|---|
| `pojazdy`, `samochody`, `rowery` | `CZERWONE`, `CZERWONE_ZOLTE`, `ZIELONE`, `ZOLTE`, `ZOLTE_MIGAJACE`, `WYLACZONE` | `ZIELONE`, `CZERWONE_ZOLTE` |
| `piesi` | `CZERWONE`, `ZIELONE`, `ZIELONE_MIGAJACE`, `WYLACZONE` | `ZIELONE`, `ZIELONE_MIGAJACE` |
| `tramwaje` | `TRAM_STOJ`, `TRAM_JAZDA`, `TRAM_UWAGA`, `WYLACZONE` | `TRAM_JAZDA` |
| `kolej` | `PRZEJAZD_OTWARTY`, `PRZEJAZD_OSTRZEZENIE`, `PRZEJAZD_ZAMKNIETY`, `WYLACZONE` | `PRZEJAZD_ZAMKNIETY`, `PRZEJAZD_OSTRZEZENIE` |

Ostatnia kolumna jest potrzebna do wykrywania kolizji (rozdział 22). Pochodzi z funkcji `_is_active_go_state` w [src/semantic_validator.py](../src/semantic_validator.py#L114).

---

## 8. Reguły leksera po kolei

Reguły leksera opisują, jak ze **znaków** powstają **tokeny**. Oto wszystkie, linie 82–104 pliku:

```antlr
TIME_LITERAL
    : [0-9]+ ('ms' | 's' | 'm')
    ;

STRING_LITERAL
    : '"' (~["\\] | '\\' .)* '"'
    ;

ID
    : [a-zA-Z_][a-zA-Z0-9_]*
    ;

COMMENT_LINE
    : '//' ~[\r\n]* -> skip
    ;

COMMENT_BLOCK
    : '/*' .*? '*/' -> skip
    ;

WS
    : [ \t\r\n]+ -> skip
    ;
```

### 8.1. `TIME_LITERAL`: czas trwania

**Po ludzku:** jedna lub więcej cyfr (`[0-9]+`, gdzie plus znaczy „co najmniej raz”), a **zaraz za nimi, bez spacji**, jednostka:
- `ms`: milisekundy,
- `s`: sekundy,
- `m`: minuty.

**Pasuje:** `10s`, `500ms`, `2m`, `007s`, `0s`. Ten ostatni lekser przepuści, ale zero odrzuci semantyka (nr 20).

**Nie pasuje.** Każdy z tych przypadków sprawdzono na kompilatorze:
- `10`, czyli brak jednostki: `token recognition error at: '10)'` (nr 1). Lekser zaczął czytać `10`, czekał na jednostkę, trafił na `)` i nie znalazł żadnej pasującej reguły. Zgłasza cały kawałek, na którym utknął, i go pomija. Przez to parser nie dostaje czasu i zgłasza kolejne błędy.
- `10 s`, czyli spacja przed jednostką: `token recognition error at: '10 '` (nr 2).
- `1.5s`, czyli ułamek: `token recognition error at: '1.'` (nr 3). Ułamków nie ma, ale można napisać `1500ms`.
- `5min`: pułapka opisana w rozdziale 10.3 (nr 6).

### 8.2. `STRING_LITERAL`: tekst w cudzysłowie

**Po ludzku:**
1. cudzysłów `"`,
2. dowolnie wiele elementów, z których każdy to:
   - albo dowolny znak **oprócz** cudzysłowu i backslasha (`~["\\]`),
   - albo backslash i dowolny znak za nim (`'\\' .`), czyli „sekwencja ucieczki”, która pozwala wpisać cudzysłów do środka tekstu,
3. cudzysłów zamykający `"`.

**Gdzie używany:** wyłącznie jako nazwa skrzyżowania. Wolno w nim używać spacji i polskich liter, na przykład `"Rondo Grunwaldzkie"`.

**Nie pasuje:** `Mini` bez cudzysłowów, bo to jest token `ID` (nr 13).

### 8.3. `ID`: nazwa (identyfikator)

**Po ludzku:**
- pierwszy znak to litera (wielka albo mała, **bez polskich znaków**) albo podkreślenie `_`: `[a-zA-Z_]`,
- dalej dowolnie wiele liter, cyfr i podkreśleń: `[a-zA-Z0-9_]*`.

**Pasuje:** `P1`, `Wlot_Zachod`, `Tramwaj_Linia_WE`, `_test`, `A1B2`.

**Nie pasuje:**
- `1P`: nazwa nie może zaczynać się cyfrą,
- `Wlot-Zachod`: myślnik nie jest dozwolony,
- `Wlot_Żoliborz`: litera `Ż` nie należy do alfabetu reguły. Komunikat: `token recognition error at: 'Ż'`, a potem `extraneous input 'oliborz' expecting ':'` (nr 4). Lekser rozciął nazwę na `Wlot_`, błąd i `oliborz`.

**Warto wiedzieć:** wielkość liter ma znaczenie. `p1` i `P1` to dwie różne nazwy. `Krok` to nazwa, a `krok` to słowo kluczowe.

### 8.4. Komentarze i białe znaki: `COMMENT_LINE`, `COMMENT_BLOCK`, `WS`

- `COMMENT_LINE`: `//` i wszystko do końca linii.
- `COMMENT_BLOCK`: `/*`, potem jak najmniej dowolnych znaków, potem `*/`. Dlaczego „jak najmniej” (`.*?`)? Weźmy tekst `/* a */ P1: piesi; /* b */`. Gdyby komentarz brał **jak najwięcej** znaków, ciągnąłby się od pierwszego `/*` aż do ostatniego `*/` i połknąłby kod `P1: piesi;` stojący pomiędzy. Dzięki `.*?` kończy się na pierwszym `*/`. Z tego samego powodu komentarzy blokowych nie da się zagnieżdżać.
- `WS` (ang. *white space*): spacje, tabulatory i znaki nowej linii, jeden lub więcej.

Wszystkie trzy mają `-> skip`. Lekser je rozpoznaje i **wyrzuca**, więc parser nigdy ich nie widzi.

### 8.5. A gdzie są reguły dla `krok`, `ZIELONE`, `{`?

Nie ma ich wśród reguł leksera, bo nie trzeba ich pisać. Każdy tekst w apostrofach w regułach parsera, na przykład `'krok'`, `'{'` czy `'ZIELONE'`, ANTLR **sam** zamienia na osobny token. Nazywa je `T__0`, `T__1`, …, `T__31`. Są to tak zwane **tokeny niejawne**, a w naszej gramatyce jest ich 32. Pełna lista jest w następnym rozdziale.

---

## 9. Wszystkie tokeny języka

Każdy token ma numer typu. ANTLR zapisuje je w pliku [src/generated/TrafficLight.tokens](../src/generated/TrafficLight.tokens). Oto pełna lista:

| Typ (numer) | Token | Skąd się wziął | Co się z nim dzieje |
|---|---|---|---|
| 1 | `'skrzyzowanie'` | literał z reguły parsera (token niejawny `T__0`) | trafia do parsera |
| 2 | `'{'` | literał z reguły parsera (token niejawny `T__1`) | trafia do parsera |
| 3 | `'}'` | literał z reguły parsera (token niejawny `T__2`) | trafia do parsera |
| 4 | `'kierunki'` | literał z reguły parsera (token niejawny `T__3`) | trafia do parsera |
| 5 | `':'` | literał z reguły parsera (token niejawny `T__4`) | trafia do parsera |
| 6 | `';'` | literał z reguły parsera (token niejawny `T__5`) | trafia do parsera |
| 7 | `'pojazdy'` | literał z reguły parsera (token niejawny `T__6`) | trafia do parsera |
| 8 | `'samochody'` | literał z reguły parsera (token niejawny `T__7`) | trafia do parsera |
| 9 | `'piesi'` | literał z reguły parsera (token niejawny `T__8`) | trafia do parsera |
| 10 | `'tramwaje'` | literał z reguły parsera (token niejawny `T__9`) | trafia do parsera |
| 11 | `'kolej'` | literał z reguły parsera (token niejawny `T__10`) | trafia do parsera |
| 12 | `'rowery'` | literał z reguły parsera (token niejawny `T__11`) | trafia do parsera |
| 13 | `'kolizje'` | literał z reguły parsera (token niejawny `T__12`) | trafia do parsera |
| 14 | `'<->'` | literał z reguły parsera (token niejawny `T__13`) | trafia do parsera |
| 15 | `'cykl'` | literał z reguły parsera (token niejawny `T__14`) | trafia do parsera |
| 16 | `'krok'` | literał z reguły parsera (token niejawny `T__15`) | trafia do parsera |
| 17 | `'('` | literał z reguły parsera (token niejawny `T__16`) | trafia do parsera |
| 18 | `'czas'` | literał z reguły parsera (token niejawny `T__17`) | trafia do parsera |
| 19 | `')'` | literał z reguły parsera (token niejawny `T__18`) | trafia do parsera |
| 20 | `'CZERWONE'` | literał z reguły parsera (token niejawny `T__19`) | trafia do parsera |
| 21 | `'CZERWONE_ZOLTE'` | literał z reguły parsera (token niejawny `T__20`) | trafia do parsera |
| 22 | `'ZIELONE'` | literał z reguły parsera (token niejawny `T__21`) | trafia do parsera |
| 23 | `'ZOLTE'` | literał z reguły parsera (token niejawny `T__22`) | trafia do parsera |
| 24 | `'ZOLTE_MIGAJACE'` | literał z reguły parsera (token niejawny `T__23`) | trafia do parsera |
| 25 | `'WYLACZONE'` | literał z reguły parsera (token niejawny `T__24`) | trafia do parsera |
| 26 | `'ZIELONE_MIGAJACE'` | literał z reguły parsera (token niejawny `T__25`) | trafia do parsera |
| 27 | `'TRAM_STOJ'` | literał z reguły parsera (token niejawny `T__26`) | trafia do parsera |
| 28 | `'TRAM_JAZDA'` | literał z reguły parsera (token niejawny `T__27`) | trafia do parsera |
| 29 | `'TRAM_UWAGA'` | literał z reguły parsera (token niejawny `T__28`) | trafia do parsera |
| 30 | `'PRZEJAZD_OTWARTY'` | literał z reguły parsera (token niejawny `T__29`) | trafia do parsera |
| 31 | `'PRZEJAZD_OSTRZEZENIE'` | literał z reguły parsera (token niejawny `T__30`) | trafia do parsera |
| 32 | `'PRZEJAZD_ZAMKNIETY'` | literał z reguły parsera (token niejawny `T__31`) | trafia do parsera |
| 33 | `TIME_LITERAL` | jawna reguła leksera | trafia do parsera |
| 34 | `STRING_LITERAL` | jawna reguła leksera | trafia do parsera |
| 35 | `ID` | jawna reguła leksera | trafia do parsera |
| 36 | `COMMENT_LINE` | jawna reguła leksera | **pomijany** (`-> skip`) |
| 37 | `COMMENT_BLOCK` | jawna reguła leksera | **pomijany** (`-> skip`) |
| 38 | `WS` | jawna reguła leksera | **pomijany** (`-> skip`) |
| -1 | `EOF` | koniec pliku (dodawany automatycznie) | trafia do parsera |

**Podsumowanie:**
- 32 tokeny niejawne, czyli słowa kluczowe i symbole, oraz 3 jawne (`TIME_LITERAL`, `STRING_LITERAL`, `ID`) trafiają do parsera,
- 3 tokeny są pomijane (komentarze i białe znaki),
- do tego dochodzi `EOF`.

Parser widzi więc **35 typów tokenów i `EOF`**. To jest **alfabet**, którym posługuje się gramatyka parsera (rozdział 14).

Numery przydają się przy czytaniu wygenerowanego kodu. Na przykład `if _la==13:` znaczy „jeśli następny token to `kolizje`”, a `while _la==35:` znaczy „dopóki następny token to nazwa (`ID`)”.

---

# Część III. Gramatyka w akcji: jak kompilator czyta program

## 10. Lekser: jak tekst zamienia się w tokeny

### 10.1. Algorytm leksera po ludzku

Lekser czyta tekst od lewej do prawej, znak po znaku. W każdym miejscu robi to samo:

1. Sprawdza **wszystkie** reguły leksera, jawne i niejawne, i patrzy, które z nich pasują do tekstu zaczynającego się w tym miejscu.
2. Wybiera regułę, która pasuje do **najdłuższego** kawałka tekstu. To **zasada najdłuższego dopasowania** (ang. *maximal munch*).
3. Jeśli kilka reguł pasuje do kawałka **tej samej długości**, wygrywa reguła zdefiniowana **wcześniej**. Tokeny niejawne ze słów kluczowych są zawsze przed `ID`. Widać to po numerach: 1–32 to słowa kluczowe, a `ID` ma numer 35.
4. Wycina ten kawałek jako token. Jeśli to spacja albo komentarz (`-> skip`), wyrzuca go.
5. Jeśli **żadna** reguła nie pasuje, zgłasza błąd leksykalny `token recognition error`, pomija kłopotliwy kawałek i czyta dalej.

### 10.2. Przykład: linia 10 programu Mini, znak po znaku

Linia 10 to `        krok(czas: 10s) {`, czyli osiem spacji wcięcia, a potem tekst. Lekser postępuje tak:

| Krok | Tekst, od którego lekser zaczyna | Reguły, które pasują (i do jakiego kawałka) | Zwycięzca i powód | Wynik |
|---|---|---|---|---|
| 1 | `        krok(czas: 10s) {` | `WS`: 8 spacji | `WS`, jedyny kandydat | pominięty |
| 2 | `krok(czas: 10s) {` | `'krok'`: `krok` (4 znaki); `ID`: `krok` (4 znaki, bo `ID` nie może objąć nawiasu) | remis 4:4, wygrywa wcześniejsza reguła `'krok'` | token `'krok'` |
| 3 | `(czas: 10s) {` | `'('`: `(` | `'('` | token `'('` |
| 4 | `czas: 10s) {` | `'czas'`: `czas` (4 znaki); `ID`: `czas` (4 znaki) | remis, wygrywa słowo kluczowe `'czas'` | token `'czas'` |
| 5 | `: 10s) {` | `':'`: `:` | `':'` | token `':'` |
| 6 | ` 10s) {` | `WS`: 1 spacja | `WS` | pominięty |
| 7 | `10s) {` | `TIME_LITERAL`: `10s` (`ID` nie może zaczynać się cyfrą) | `TIME_LITERAL` | token `TIME_LITERAL(10s)` |
| 8 | `) {` | `')'`: `)` | `')'` | token `')'` |
| 9 | ` {` | `WS`: 1 spacja | `WS` | pominięty |
| 10 | `{` | `'{'`: `{` | `'{'` | token `'{'` |
| 11 | znak nowej linii i 12 spacji wcięcia linii 11 | `WS`: znak nowej linii i 12 spacji | `WS` | pominięty |

Z linii 10 powstało 7 tokenów: `'krok'`, `'('`, `'czas'`, `':'`, `TIME_LITERAL(10s)`, `')'`, `'{'`.

### 10.3. Pułapki, które wynikają z tych zasad

Każdy wiersz sprawdzono na kompilatorze:

| Tekst w programie | Co zrobi lekser | Dlaczego |
|---|---|---|
| `kroki` | jeden token `ID(kroki)` | najdłuższe dopasowanie: `ID` bierze 5 znaków, a `'krok'` tylko 4 |
| `5ms` | jeden token `TIME_LITERAL(5ms)` | `ms` jest dłuższe niż `m` |
| `5min` | `TIME_LITERAL(5m)` i `ID(in)` | najdłuższy pasujący czas to `5m`, czyli **5 minut**, a reszta `in` staje się nazwą. Parser zgłasza `extraneous input 'in' expecting ')'` (nr 6) |
| `krok` jako nazwa kierunku | token `'krok'`, nie `ID` | remis długości, wygrywa słowo kluczowe (nr 9) |
| `Krok` | `ID(Krok)` | wielkość liter ma znaczenie (nr 12) |
| `zielone` | `ID(zielone)` | stany trzeba pisać wielkimi literami (nr 11) |
| `Wlot_Żoliborz` | `ID(Wlot_)`, błąd na `Ż`, `ID(oliborz)` | `Ż` nie pasuje do żadnej reguły (nr 4) |
| `< ->` | trzy błędy leksykalne | `<->` jest tokenem tylko w całości (nr 5) |

### 10.4. Wynik dla całego programu Mini: wszystkie tokeny

| Linia | Tekst w pliku | Tokeny, które wychodzą z leksera |
|---|---|---|
| 1 | `skrzyzowanie "Mini" {` | `'skrzyzowanie'`  `STRING_LITERAL("Mini")`  `'{'` |
| 2 | `kierunki {` | `'kierunki'`  `'{'` |
| 3 | `P1: piesi;` | `ID(P1)`  `':'`  `'piesi'`  `';'` |
| 4 | `P2: piesi;` | `ID(P2)`  `':'`  `'piesi'`  `';'` |
| 5 | `}` | `'}'` |
| 6 | `kolizje {` | `'kolizje'`  `'{'` |
| 7 | `P1 <-> P2;` | `ID(P1)`  `'<->'`  `ID(P2)`  `';'` |
| 8 | `}` | `'}'` |
| 9 | `cykl {` | `'cykl'`  `'{'` |
| 10 | `krok(czas: 10s) {` | `'krok'`  `'('`  `'czas'`  `':'`  `TIME_LITERAL(10s)`  `')'`  `'{'` |
| 11 | `P1: ZIELONE;` | `ID(P1)`  `':'`  `'ZIELONE'`  `';'` |
| 12 | `P2: CZERWONE;` | `ID(P2)`  `':'`  `'CZERWONE'`  `';'` |
| 13 | `}` | `'}'` |
| 14 | `krok(czas: 10s) {` | `'krok'`  `'('`  `'czas'`  `':'`  `TIME_LITERAL(10s)`  `')'`  `'{'` |
| 15 | `P1: CZERWONE;` | `ID(P1)`  `':'`  `'CZERWONE'`  `';'` |
| 16 | `P2: ZIELONE;` | `ID(P2)`  `':'`  `'ZIELONE'`  `';'` |
| 17 | `}` | `'}'` |
| 18 | `}` | `'}'` |
| 19 | `}` | `'}'` |
| 20 | `(koniec pliku)` | `EOF` |

Razem: **58 tokenów** (łącznie z `EOF`). Spacje, wcięcia i znaki nowej linii zostały pominięte.

> **→ Z tego wynika:** po pracy leksera znika cała „kosmetyka”: spacje, wcięcia i komentarze. Parser dostaje czysty ciąg 58 tokenów i pracuje wyłącznie na nim. Dlatego w gramatyce parsera nigdzie nie ma spacji.

---

## 11. Parser: jak sprawdzana jest kolejność tokenów

### 11.1. Parser to zestaw funkcji, po jednej na regułę

ANTLR zamienia **każdą regułę parsera na funkcję** (metodę) w Pythonie. Reguła `program` staje się funkcją `program()`, reguła `stepDef` funkcją `stepDef()` i tak dalej. Każda funkcja robi dokładnie to, co mówi jej reguła:

- gdy reguła wymaga **tokenu**, na przykład `'krok'`, funkcja sprawdza, czy następny token to `'krok'`. Jeśli tak, „zjada” go i idzie dalej. Jeśli nie, zgłasza błąd składniowy;
- gdy reguła wymaga **innej reguły**, na przykład `stateAssignment`, funkcja **wywołuje** funkcję tej reguły i czeka, aż ta skończy.

Taki parser nazywa się **parserem rekurencyjnie zstępującym** (ang. *recursive descent parser*):
- **zstępujący**, bo zaczyna od samej góry mapy reguł, czyli od `program`, i schodzi w dół,
- **rekurencyjny**, bo funkcje wywołują się nawzajem.

### 11.2. Jak parser podejmuje decyzje: podgląd jednego tokenu

Czasem reguła daje wybór: `*` (powtórz albo skończ), `?` (jest albo nie ma) i `|` (która alternatywa). Wtedy parser **podgląda** następny token, ale go jeszcze nie zjada. W kodzie robi to wywołanie `self._input.LA(1)`, co znaczy „spójrz na 1 token do przodu” (ang. *lookahead*). Tak samo człowiek zerka na następne słowo, zanim zdecyduje, jak czytać zdanie.

| Miejsce w gramatyce | Pytanie, które zadaje sobie parser | Decyzja po podejrzeniu następnego tokenu |
|---|---|---|
| `collisionsSection?` w regule `intersection` | czy jest sekcja kolizji? | `kolizje`: wchodzi w sekcję; `cykl`: pomija ją |
| `directionDef*` | czy jest jeszcze jedna deklaracja? | `ID`: czyta kolejną; `}`: kończy listę |
| `collisionDef*` | czy jest jeszcze jedna para kolizyjna? | `ID`: czyta kolejną; `}`: kończy listę |
| `stepDef*` | czy jest jeszcze jeden krok? | `krok`: czyta kolejny; `}`: kończy listę |
| `stateAssignment*` | czy jest jeszcze jedno przypisanie? | `ID`: czyta kolejne; `}`: kończy listę |
| `signalType` | który z sześciu typów? | wybiera alternatywę, która zaczyna się od podejrzanego słowa |
| `lightState` | który z 13 stanów? | wybiera alternatywę, która zaczyna się od podejrzanego słowa |

W naszej gramatyce **jeden** podejrzany token zawsze wystarcza do podjęcia właściwej decyzji. Ta ważna własność nazywa się **LL(1)**. Rozdział 18 omawia ją dokładnie i dowodzi, że naprawdę zachodzi.

### 11.3. Stos: parser pamięta, gdzie jest

Gdy funkcja `intersection()` wywołuje `cycleSection()`, a ta wywołuje `stepDef()`, każda z nich czeka, aż wywołana funkcja skończy. Parser pamięta więc całą ścieżkę od `program` do reguły, w której właśnie jest. Ta ścieżka to **stos**. Wygląda jak stos talerzy:
- wejście do nowej reguły kładzie ją **na wierzch**,
- gdy reguła się kończy, zdejmuje się ją z wierzchu i wraca do poprzedniej.

Przykład: w chwili, gdy parser czyta słowo `ZIELONE` w linii 11 programu Mini, stos wygląda tak (od dołu do góry):

```
program → intersection → cycleSection → stepDef → stateAssignment → lightState
```

Jest na nim 6 reguł naraz: parser jest „w środku” sześciu matrioszek.

### 11.4. Przebieg parsera dla programu Mini, linia po linii

Kolumna „stos” pokazuje najgłębsze miejsce, do którego parser zszedł w danej linii (od dołu do góry). Stos dla każdego pojedynczego tokenu jest w Dodatku A.

| Linia | Tekst | Stos (od dołu do góry) | Co robi parser |
|---|---|---|---|
| 1 | `skrzyzowanie "Mini" {` | program → intersection | Start. Funkcja `program()` od razu wywołuje `intersection()`. Ta po kolei dopasowuje `'skrzyzowanie'`, `STRING_LITERAL("Mini")` i `'{'`. |
| 2 | `kierunki {` | program → intersection → directionsSection | `intersection()` wywołuje `directionsSection()`, która dopasowuje `'kierunki'` i `'{'`. |
| 3 | `P1: piesi;` | program → intersection → directionsSection → directionDef → signalType | Decyzja pętli `directionDef*`: następny token to `ID`, więc będzie deklaracja. `directionDef()` dopasowuje `ID(P1)` i `':'`, potem wywołuje `signalType()`. Ta widzi `'piesi'`, więc wybiera alternatywę `'piesi'`. Na końcu dopasowuje `';'`. |
| 4 | `P2: piesi;` | program → intersection → directionsSection → directionDef → signalType | Znowu decyzja pętli `directionDef*`: następny token to `ID`, więc druga deklaracja. `directionDef()` dopasowuje `ID(P2)` i `':'`, `signalType()` wybiera `'piesi'`, na końcu `';'`. |
| 5 | `}` | program → intersection → directionsSection | Decyzja pętli: następny token to `'}'`, a nie `ID`, więc lista deklaracji się kończy. `directionsSection()` dopasowuje `'}'` i kończy pracę (zdjęcie ze stosu). |
| 6 | `kolizje {` | program → intersection → collisionsSection | Decyzja `collisionsSection?`: następny token to `'kolizje'`, więc sekcja kolizji jest obecna. `collisionsSection()` dopasowuje `'kolizje'` i `'{'`. Gdyby następnym tokenem był `'cykl'`, parser pominąłby tę sekcję. |
| 7 | `P1 <-> P2;` | program → intersection → collisionsSection → collisionDef | Decyzja pętli `collisionDef*`: następny token to `ID`, więc para kolizyjna. `collisionDef()` dopasowuje `ID(P1)`, `'<->'`, `ID(P2)` i `';'`. |
| 8 | `}` | program → intersection → collisionsSection | Decyzja pętli: `'}'`, więc koniec listy par. `collisionsSection()` dopasowuje `'}'` i kończy pracę. |
| 9 | `cykl {` | program → intersection → cycleSection | `intersection()` wywołuje `cycleSection()`, która dopasowuje `'cykl'` i `'{'`. |
| 10 | `krok(czas: 10s) {` | program → intersection → cycleSection → stepDef | Decyzja pętli `stepDef*`: następny token to `'krok'`, więc będzie krok. `stepDef()` dopasowuje `'krok'`, `'('`, `'czas'`, `':'`, `TIME_LITERAL(10s)`, `')'` i `'{'`. |
| 11 | `P1: ZIELONE;` | program → intersection → cycleSection → stepDef → stateAssignment → lightState | Decyzja pętli `stateAssignment*`: następny token to `ID`, więc przypisanie. `stateAssignment()` dopasowuje `ID(P1)` i `':'`, wywołuje `lightState()`, która widzi `'ZIELONE'` i wybiera tę alternatywę. Na końcu `';'`. |
| 12 | `P2: CZERWONE;` | program → intersection → cycleSection → stepDef → stateAssignment → lightState | Decyzja pętli `stateAssignment*`: znowu `ID`, więc drugie przypisanie. `ID(P2)`, `':'`, `lightState()` wybiera `'CZERWONE'`, na końcu `';'`. |
| 13 | `}` | program → intersection → cycleSection → stepDef | Decyzja pętli: `'}'`, koniec przypisań. `stepDef()` dopasowuje `'}'` i kończy. Pierwszy krok jest wczytany. |
| 14 | `krok(czas: 10s) {` | program → intersection → cycleSection → stepDef | Decyzja pętli `stepDef*` w `cycleSection()`: następny token to znowu `'krok'`, więc drugi krok. `stepDef()` dopasowuje `'krok'`, `'('`, `'czas'`, `':'`, `TIME_LITERAL(10s)`, `')'` i `'{'`. |
| 15 | `P1: CZERWONE;` | program → intersection → cycleSection → stepDef → stateAssignment → lightState | Decyzja pętli `stateAssignment*`: `ID`, więc przypisanie. `ID(P1)`, `':'`, `lightState()` wybiera `'CZERWONE'`, na końcu `';'`. |
| 16 | `P2: ZIELONE;` | program → intersection → cycleSection → stepDef → stateAssignment → lightState | Decyzja pętli: `ID`, więc drugie przypisanie. `ID(P2)`, `':'`, `lightState()` wybiera `'ZIELONE'`, na końcu `';'`. |
| 17 | `}` | program → intersection → cycleSection → stepDef | Decyzja pętli: `'}'`, koniec przypisań. `stepDef()` dopasowuje `'}'` i kończy. Drugi krok jest wczytany. |
| 18 | `}` | program → intersection → cycleSection | Decyzja pętli `stepDef*`: następny token to `'}'`, a nie `'krok'`, więc kroków już nie ma. `cycleSection()` dopasowuje `'}'` i kończy. |
| 19 | `}` | program → intersection | `intersection()` dopasowuje swoją końcową klamrę `'}'` i kończy. |
| 20 | (koniec pliku) | program | `program()` dopasowuje `EOF`. Stos jest pusty i nie było żadnego błędu, więc tekst należy do języka. |

### 11.5. Co się dzieje przy błędzie

Gdy token nie pasuje do tego, czego oczekuje reguła, parser zgłasza błąd w postaci `Błąd składniowy [linia L:K]: …`. L to numer linii, a K to numer kolumny **liczony od zera**. Są cztery rodzaje komunikatów:

| Komunikat | Co znaczy | Przykład |
|---|---|---|
| `mismatched input 'X' expecting Y` | „dostałem X, a oczekiwałem Y”. Y to zbiór tokenów, które mogły tu stać; parser wylicza go z gramatyki (rozdział 18) | nr 9, 10, 11, 12, 13, 14, 15 |
| `missing 'X' at 'Y'` | parser zgaduje, że brakuje **jednego** tokenu X, „wstawia go w myślach” i czyta dalej | nr 7, 8 |
| `extraneous input 'X' expecting Y` | parser zgaduje, że token X jest **nadmiarowy**, pomija go i czyta dalej | nr 4, 6, 16 |
| `token recognition error at: '…'` | to błąd **leksera**, a nie parsera: żadna reguła leksera nie pasuje | nr 1, 2, 3, 4, 5 |

Takie „zgadywanie i czytanie dalej” to **odtwarzanie po błędzie** (ang. *error recovery*). ANTLR robi je automatycznie, dlatego w jednym przebiegu zgłasza czasem kilka błędów. Bywa też, że jeden prawdziwy błąd pociąga za sobą kolejne komunikaty. W przykładzie nr 1 jest jeden błąd i trzy komunikaty.

Uwaga: w naszym kompilatorze błędy leksera też są podpisane jako „Błąd składniowy”, a ich typ to `SyntaxError`. W teorii to osobna kategoria: błąd leksykalny (rozdział 27).

---

## 12. Drzewo wyprowadzenia

W szkole robi się **rozbiór logiczny zdania**: rysuje się, który wyraz jest podmiotem, który orzeczeniem, co od czego zależy. Parser robi to samo z programem. W trakcie pracy buduje **drzewo wyprowadzenia** (ang. *parse tree*, czyli drzewo parsowania):
- każde wywołanie funkcji reguły staje się **węzłem**,
- każdy zjedzony token staje się **liściem**.

Pełne drzewo dla programu Mini, prawdziwy wynik parsera:

```
program
├── intersection
│   ├── 'skrzyzowanie'
│   ├── STRING_LITERAL("Mini")
│   ├── '{'
│   ├── directionsSection
│   │   ├── 'kierunki'
│   │   ├── '{'
│   │   ├── directionDef
│   │   │   ├── ID(P1)
│   │   │   ├── ':'
│   │   │   ├── signalType
│   │   │   │   └── 'piesi'
│   │   │   └── ';'
│   │   ├── directionDef
│   │   │   ├── ID(P2)
│   │   │   ├── ':'
│   │   │   ├── signalType
│   │   │   │   └── 'piesi'
│   │   │   └── ';'
│   │   └── '}'
│   ├── collisionsSection
│   │   ├── 'kolizje'
│   │   ├── '{'
│   │   ├── collisionDef
│   │   │   ├── ID(P1)
│   │   │   ├── '<->'
│   │   │   ├── ID(P2)
│   │   │   └── ';'
│   │   └── '}'
│   ├── cycleSection
│   │   ├── 'cykl'
│   │   ├── '{'
│   │   ├── stepDef
│   │   │   ├── 'krok'
│   │   │   ├── '('
│   │   │   ├── 'czas'
│   │   │   ├── ':'
│   │   │   ├── TIME_LITERAL(10s)
│   │   │   ├── ')'
│   │   │   ├── '{'
│   │   │   ├── stateAssignment
│   │   │   │   ├── ID(P1)
│   │   │   │   ├── ':'
│   │   │   │   ├── lightState
│   │   │   │   │   └── 'ZIELONE'
│   │   │   │   └── ';'
│   │   │   ├── stateAssignment
│   │   │   │   ├── ID(P2)
│   │   │   │   ├── ':'
│   │   │   │   ├── lightState
│   │   │   │   │   └── 'CZERWONE'
│   │   │   │   └── ';'
│   │   │   └── '}'
│   │   ├── stepDef
│   │   │   ├── 'krok'
│   │   │   ├── '('
│   │   │   ├── 'czas'
│   │   │   ├── ':'
│   │   │   ├── TIME_LITERAL(10s)
│   │   │   ├── ')'
│   │   │   ├── '{'
│   │   │   ├── stateAssignment
│   │   │   │   ├── ID(P1)
│   │   │   │   ├── ':'
│   │   │   │   ├── lightState
│   │   │   │   │   └── 'CZERWONE'
│   │   │   │   └── ';'
│   │   │   ├── stateAssignment
│   │   │   │   ├── ID(P2)
│   │   │   │   ├── ':'
│   │   │   │   ├── lightState
│   │   │   │   │   └── 'ZIELONE'
│   │   │   │   └── ';'
│   │   │   └── '}'
│   │   └── '}'
│   └── '}'
└── EOF
```

**Jak czytać to drzewo:**
- **korzeń** (na samej górze) to symbol startowy `program`,
- **węzły wewnętrzne** to reguły (w teorii: nieterminale); jest ich tu 20,
- **liście** to tokeny (w teorii: terminale); jest ich tu 58, dokładnie tyle, ile tokenów dał lekser,
- **dzieci każdego węzła** to dokładnie prawa strona reguły, której użyto. Na przykład węzeł `directionDef` ma dzieci `ID(P1)`, `':'`, `signalType`, `';'`, czyli dokładnie to, co mówi reguła `directionDef : ID ':' signalType ';'`,
- **liście czytane od lewej do prawej** dają z powrotem cały program, tylko bez spacji i komentarzy.

Elementy powtórzone dzięki `*` są po prostu kolejnymi dziećmi tego samego węzła. Na przykład `directionsSection` ma dwoje dzieci `directionDef`. W wersji formalnej gramatyki (rozdział 15) zamiast tego pojawiłyby się dodatkowe węzły pomocnicze.

> **→ Z tego wynika:** drzewo jest **dowodem**, że program należy do języka, bo pokazuje, z jakich reguł go zbudowano. Jest też punktem wyjścia dla wszystkich dalszych etapów: budowy AST, analizy semantycznej i generacji kodu.

---

## 13. Co dokładnie generuje ANTLR

### 13.1. Polecenie

ANTLR to **generator parserów**. Na wejściu dostaje gramatykę, a na wyjściu daje kod programu, który rozpoznaje opisany nią język. W naszym projekcie służy do tego skrypt [generate_parser.ps1](../generate_parser.ps1) (wersja dla Windows: [generate_parser.bat](../generate_parser.bat)). Uruchamia on:

```
java -jar tools/antlr-4.13.2-complete.jar -Dlanguage=Python3 -visitor -o src/generated grammar/TrafficLight.g4
```

Znaczenie opcji:
- `-Dlanguage=Python3`: wygeneruj kod w Pythonie; ANTLR umie też Javę, C#, C++, JavaScript i inne języki,
- `-visitor`: wygeneruj też szkielet „wizytatora” drzewa,
- `-o src/generated`: wyniki zapisz w katalogu `src/generated`.

### 13.2. Wygenerowane pliki

| Plik | Co to jest |
|---|---|
| [TrafficLightLexer.py](../src/generated/TrafficLightLexer.py) | lekser: automat skończony zbudowany z reguł leksera |
| [TrafficLightParser.py](../src/generated/TrafficLightParser.py) | parser: po jednej metodzie na każdą z 11 reguł parsera |
| [TrafficLightVisitor.py](../src/generated/TrafficLightVisitor.py) | szkielet wizytatora; dziedziczy z niego nasz `AstBuilderVisitor` |
| [TrafficLightListener.py](../src/generated/TrafficLightListener.py) | szkielet listenera; jest generowany domyślnie, ale w projekcie nieużywany |
| [TrafficLight.tokens](../src/generated/TrafficLight.tokens) i [TrafficLightLexer.tokens](../src/generated/TrafficLightLexer.tokens) | słownik tokenów, np. `'kolizje'=13`, `ID=35` |
| [TrafficLight.interp](../src/generated/TrafficLight.interp) i [TrafficLightLexer.interp](../src/generated/TrafficLightLexer.interp) | dane pomocnicze dla narzędzi ANTLR, np. do podglądu gramatyki w edytorze |

### 13.3. Jak gramatyka zamienia się w kod

To jest najważniejsza tabela tego rozdziału. Każdy element gramatyki ma swój odpowiednik w wygenerowanym kodzie:

| W gramatyce | W wygenerowanym kodzie | Przykład z naszego parsera |
|---|---|---|
| reguła (nieterminal) | metoda | `def intersection(self):` |
| token w regule | `self.match(TOKEN)`: sprawdź i zjedz token | `self.match(TrafficLightParser.T__0)`, gdzie `T__0` to `'skrzyzowanie'` |
| odwołanie do innej reguły | wywołanie metody | `self.directionsSection()` |
| `X?` | `if` na podglądzie jednego tokenu | `if _la==13: self.collisionsSection()` (13 to `'kolizje'`) |
| `X*` | `while` na podglądzie jednego tokenu | `while _la==35: self.directionDef()` (35 to `ID`) |
| alternatywy (`\|`) | sprawdzenie, czy token należy do zbioru | `(1 << _la) & 8064` w `signalType()` |

Poniżej trzy prawdziwe metody z [TrafficLightParser.py](../src/generated/TrafficLightParser.py). Są skrócone: usunięto linie `self.state = …`, wywołania `self._errHandler.sync(self)` i obsługę błędów, a komentarze dopisano.

**Reguła `intersection`, czyli sekwencja i element opcjonalny `?`** ([oryginał od linii 234](../src/generated/TrafficLightParser.py#L234)):

```python
def intersection(self):
    self.match(TrafficLightParser.T__0)            # 'skrzyzowanie'
    self.match(TrafficLightParser.STRING_LITERAL)  # "Mini"
    self.match(TrafficLightParser.T__1)            # '{'
    self.directionsSection()                       # odwołanie do reguły = wywołanie metody
    _la = self._input.LA(1)                        # podgląd następnego tokenu
    if _la==13:                                    # 13 = 'kolizje'  →  collisionsSection?
        self.collisionsSection()
    self.cycleSection()
    self.match(TrafficLightParser.T__2)            # '}'
```

**Reguła `directionsSection`, czyli powtórzenie `*`** ([oryginał od linii 304](../src/generated/TrafficLightParser.py#L304)):

```python
def directionsSection(self):
    self.match(TrafficLightParser.T__3)            # 'kierunki'
    self.match(TrafficLightParser.T__1)            # '{'
    _la = self._input.LA(1)                        # podgląd następnego tokenu
    while _la==35:                                 # 35 = ID  →  directionDef*
        self.directionDef()
        _la = self._input.LA(1)                    # podgląd po każdej deklaracji
    self.match(TrafficLightParser.T__2)            # '}'
```

**Reguła `signalType`, czyli alternatywy `|`** ([oryginał od linii 421](../src/generated/TrafficLightParser.py#L421)):

```python
def signalType(self):
    _la = self._input.LA(1)
    if not((((_la) & ~0x3f) == 0 and ((1 << _la) & 8064) != 0)):
        self._errHandler.recoverInline(self)       # token spoza zbioru → błąd
    else:
        self._errHandler.reportMatch(self)
        self.consume()                             # token ze zbioru → zjedz go
```

Skąd liczba 8064? To zbiór tokenów zapisany jako bity:

8064 = 2⁷ + 2⁸ + 2⁹ + 2¹⁰ + 2¹¹ + 2¹² = 128 + 256 + 512 + 1024 + 2048 + 4096

Zapalone są bity 7, 8, 9, 10, 11 i 12. Według tabeli z rozdziału 9 to dokładnie tokeny `'pojazdy'`, `'samochody'`, `'piesi'`, `'tramwaje'`, `'kolej'` i `'rowery'`. Wyrażenie `(1 << _la) & 8064` sprawdza więc po prostu, czy następny token jest jednym z sześciu typów sygnalizatora.

### 13.4. Visitor i Listener: dwa sposoby chodzenia po drzewie

Po zbudowaniu drzewa trzeba je przejść, żeby coś z nim zrobić. ANTLR daje dwa gotowe szkielety:

- **Listener**: ANTLR sam przechodzi całe drzewo i przy każdym węźle woła nasze metody `enterX` (wejście do węzła) i `exitX` (wyjście z węzła). Wygodny, gdy chcemy tylko „coś zauważyć” po drodze.
- **Visitor**: to my decydujemy, które dzieci odwiedzić, a każda metoda `visitX` **zwraca wartość**. Wygodny, gdy z drzewa chcemy **zbudować** coś nowego.

Nasz projekt używa Visitora (`AstBuilderVisitor`), bo buduje z drzewa nowe obiekty, czyli AST (rozdział 21).

> **→ Z tego wynika:** wygenerowany parser to **dosłowne tłumaczenie gramatyki na kod**: reguła daje metodę, token daje `match`, `?` daje `if`, `*` daje `while`, a `|` daje test zbioru. Dlatego wystarczy zmienić gramatykę i uruchomić ANTLR ponownie, żeby dostać nowy parser.

---

# Część IV. Teoria formalna

W tej części mówimy to samo co w częściach II i III, ale językiem teorii. Tych definicji i pojęć oczekuje wykładowca.

## 14. Alfabet, słowo, język

### Definicje

- **Alfabet** (oznaczany Σ) to skończony, niepusty zbiór symboli. Przykład: Σ = {a, b}.
- **Słowo** nad alfabetem Σ to skończony ciąg symboli z Σ, na przykład `a`, `ab`, `abba`. Istnieje też **słowo puste**, oznaczane ε (epsilon), które ma zero symboli.
- **Σ\*** to zbiór **wszystkich** słów nad Σ, łącznie ze słowem pustym. Dla Σ = {a, b}: Σ\* = {ε, a, b, aa, ab, ba, bb, aaa, aab, …}. Ten zbiór jest nieskończony.
- **Język formalny** to **dowolny podzbiór** Σ\*, czyli L ⊆ Σ\*. To po prostu wybrany zbiór słów.

Przykłady języków nad Σ = {a, b}:
- L₁ = {ab, ba}: język skończony, ma dwa słowa,
- L₂ = {aⁿbⁿ : n ≥ 0} = {ε, ab, aabb, aaabbb, …}: najpierw n liter `a`, potem tyle samo liter `b`. Ten język jest nieskończony.

### Nasz projekt

W naszym projekcie są **dwa alfabety**, bo kompilator czyta tekst na dwóch piętrach (rozdział 3):

1. **Alfabet znaków**, dla leksera: litery, cyfry, `{`, `}`, `(`, `)`, `:`, `;`, `<`, `-`, `>`, `"`, `/`, `*`, spacje i znaki nowej linii.
2. **Alfabet tokenów**, dla parsera: 35 typów tokenów i `EOF` (pełna lista w rozdziale 9).

**Nasz język** L to zbiór wszystkich ciągów tokenów, które są poprawnie zbudowanymi programami. Ten zbiór jest **nieskończony**: do każdego poprawnego programu można dopisać jeszcze jeden krok i dalej będzie poprawny.

> **→ Z tego wynika:** języka nieskończonego nie da się wypisać, więc potrzebny jest **skończony opis nieskończonego zbioru**. Są dwa rodzaje takich opisów:
> - **gramatyka**: opis *generujący*, czyli przepis, jak zbudować każde słowo języka,
> - **automat**: opis *rozpoznający*, czyli maszyna, która dla danego słowa odpowiada, czy należy ono do języka.
>
> ANTLR łączy oba podejścia: my piszemy gramatykę, a ANTLR robi z niej automat rozpoznający, czyli parser.

---

## 15. Gramatyka formalna

### Definicja

**Gramatyka formalna** to czwórka **G = (N, T, P, S)**:

| Symbol | Nazwa | Co to jest | U nas |
|---|---|---|---|
| N | symbole **nieterminalne** (nieterminale) | „pojęcia” składniowe, które da się dalej rozłożyć | 11 reguł parsera; w wersji BNF 16 (patrz niżej) |
| T | symbole **terminalne** (terminale) | to, co dosłownie stoi w tekście i nie rozkłada się dalej | 35 typów tokenów i `EOF` |
| P | **produkcje** | reguły przepisywania w postaci „lewa strona → prawa strona” | reguły z pliku .g4; w wersji BNF 38 produkcji |
| S | **symbol startowy** | nieterminal, od którego zaczyna się budowanie | `program` |

Różne podręczniki używają różnych liter: zamiast N piszą V albo Vₙ, zamiast T piszą Σ albo Vₜ. Definicja jest jednak zawsze ta sama.

**Nasze N** (11 nieterminali z pliku .g4): `program`, `intersection`, `directionsSection`, `directionDef`, `signalType`, `collisionsSection`, `collisionDef`, `cycleSection`, `stepDef`, `stateAssignment`, `lightState`.

**Nasze T** (36 terminali): `'skrzyzowanie'`, `'{'`, `'}'`, `'kierunki'`, `':'`, `';'`, `'pojazdy'`, `'samochody'`, `'piesi'`, `'tramwaje'`, `'kolej'`, `'rowery'`, `'kolizje'`, `'<->'`, `'cykl'`, `'krok'`, `'('`, `'czas'`, `')'`, `'CZERWONE'`, `'CZERWONE_ZOLTE'`, `'ZIELONE'`, `'ZOLTE'`, `'ZOLTE_MIGAJACE'`, `'WYLACZONE'`, `'ZIELONE_MIGAJACE'`, `'TRAM_STOJ'`, `'TRAM_JAZDA'`, `'TRAM_UWAGA'`, `'PRZEJAZD_OTWARTY'`, `'PRZEJAZD_OSTRZEZENIE'`, `'PRZEJAZD_ZAMKNIETY'`, `TIME_LITERAL`, `STRING_LITERAL`, `ID`, `EOF`.

**Nasze S:** `program`.

### Z zapisu EBNF do czystego BNF

Plik .g4 używa wygodnych skrótów `*`, `?` i `|`. Taki zapis nazywa się **EBNF** (ang. *Extended Backus–Naur Form*). W teorii gramatykę zapisuje się zwykle bez tych skrótów, w czystym **BNF**, gdzie każda produkcja ma postać „jeden nieterminal → ciąg symboli”. Zamiana jest mechaniczna:

| Skrót EBNF | Zamiana na BNF | Przykład z naszej gramatyki |
|---|---|---|
| `X*` | nowy nieterminal `Xs` z dwiema produkcjami: `Xs → X Xs` i `Xs → ε` | `directionDef*` zamienia się na `<directionList>`: `<directionList> → <directionDef> <directionList>` oraz `<directionList> → ε` |
| `X?` | nowy nieterminal `Xopt` z dwiema produkcjami: `Xopt → X` i `Xopt → ε` | `collisionsSection?` zamienia się na `<collisionsOpt>`: `<collisionsOpt> → <collisionsSection>` oraz `<collisionsOpt> → ε` |
| `A \| B` | osobna produkcja dla każdej alternatywy, wszystkie z tą samą lewą stroną | reguła `signalType` z sześcioma alternatywami daje sześć produkcji, od `<signalType> → 'pojazdy'` do `<signalType> → 'rowery'` (produkcje 9–14 poniżej) |

Pierwsza produkcja w przykładzie z `X*` jest **rekurencyjna**: `<directionList>` występuje po obu stronach strzałki. Tak w czystym BNF zapisuje się powtarzanie: lista to „jeden element i dalej lista” albo „nic”.

### Nasza gramatyka w czystym BNF: pełna, ponumerowana

Oznaczenia: `<nazwa>` to nieterminal, `'krok'` to terminal-słowo kluczowe, `ID`, `TIME_LITERAL`, `STRING_LITERAL` i `EOF` to terminale-rodzaje tokenów, a ε to słowo puste („nic”). Numery w nawiasach przydadzą się w rozdziałach 16, 18 i 19.

```
( 1)  <program>            →  <intersection> EOF
( 2)  <intersection>       →  'skrzyzowanie' STRING_LITERAL '{' <directionsSection> <collisionsOpt> <cycleSection> '}'
( 3)  <collisionsOpt>      →  <collisionsSection>
( 4)  <collisionsOpt>      →  ε
( 5)  <directionsSection>  →  'kierunki' '{' <directionList> '}'
( 6)  <directionList>      →  <directionDef> <directionList>
( 7)  <directionList>      →  ε
( 8)  <directionDef>       →  ID ':' <signalType> ';'
( 9)  <signalType>         →  'pojazdy'
(10)  <signalType>         →  'samochody'
(11)  <signalType>         →  'piesi'
(12)  <signalType>         →  'tramwaje'
(13)  <signalType>         →  'kolej'
(14)  <signalType>         →  'rowery'
(15)  <collisionsSection>  →  'kolizje' '{' <collisionList> '}'
(16)  <collisionList>      →  <collisionDef> <collisionList>
(17)  <collisionList>      →  ε
(18)  <collisionDef>       →  ID '<->' ID ';'
(19)  <cycleSection>       →  'cykl' '{' <stepList> '}'
(20)  <stepList>           →  <stepDef> <stepList>
(21)  <stepList>           →  ε
(22)  <stepDef>            →  'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' <assignList> '}'
(23)  <assignList>         →  <stateAssignment> <assignList>
(24)  <assignList>         →  ε
(25)  <stateAssignment>    →  ID ':' <lightState> ';'
(26)  <lightState>         →  'CZERWONE'
(27)  <lightState>         →  'CZERWONE_ZOLTE'
(28)  <lightState>         →  'ZIELONE'
(29)  <lightState>         →  'ZOLTE'
(30)  <lightState>         →  'ZOLTE_MIGAJACE'
(31)  <lightState>         →  'WYLACZONE'
(32)  <lightState>         →  'ZIELONE_MIGAJACE'
(33)  <lightState>         →  'TRAM_STOJ'
(34)  <lightState>         →  'TRAM_JAZDA'
(35)  <lightState>         →  'TRAM_UWAGA'
(36)  <lightState>         →  'PRZEJAZD_OTWARTY'
(37)  <lightState>         →  'PRZEJAZD_OSTRZEZENIE'
(38)  <lightState>         →  'PRZEJAZD_ZAMKNIETY'
```

Nieterminali: **16**, produkcji: **38**, terminali użytych w produkcjach: **36** (35 typów tokenów + `EOF`).

### Gramatyka leksykalna, czyli definicje tokenów

Terminale `TIME_LITERAL`, `STRING_LITERAL` i `ID` są zdefiniowane osobno, przez **wyrażenia regularne** nad alfabetem znaków (rozdział 8):

| Token | Wyrażenie regularne (zapis ANTLR) | Opis słowny |
|---|---|---|
| `TIME_LITERAL` | `[0-9]+ ('ms' \| 's' \| 'm')` | co najmniej jedna cyfra, potem `ms`, `s` albo `m` |
| `STRING_LITERAL` | `'"' (~["\\] \| '\\' .)* '"'` | cudzysłów, dowolne znaki oprócz `"` i `\` albo sekwencje `\` i znak, cudzysłów |
| `ID` | `[a-zA-Z_][a-zA-Z0-9_]*` | litera lub `_`, potem litery, cyfry lub `_` |
| słowa kluczowe i symbole | dosłowne napisy, np. `'krok'` | dokładnie ten tekst |
| `COMMENT_LINE`, `COMMENT_BLOCK`, `WS` | patrz rozdział 8 | pomijane |

> **→ Z tego wynika:** nasza gramatyka ma dwa piętra. **Gramatyka leksykalna** (wyrażenia regularne) definiuje terminale, a **gramatyka składniowa** (BNF powyżej) układa z tych terminali program. Terminalami gramatyki składniowej są *tokeny*, a nie pojedyncze znaki.

---

## 16. Wyprowadzenie

### Co to jest

**Wyprowadzenie** (ang. *derivation*) to pokazanie, jak gramatyka „produkuje” konkretne słowo. Zasady są proste:

1. zaczynamy od symbolu startowego `<program>`,
2. w każdym kroku wybieramy jeden nieterminal i zastępujemy go prawą stroną którejś produkcji z jego lewą stroną; strzałka ⇒ czytamy „przechodzi w”,
3. kończymy, gdy zostaną same terminale. To, co powstało, jest słowem języka.

W **wyprowadzeniu lewostronnym** zastępujemy zawsze **pierwszy od lewej** nieterminal. Ten rodzaj wyprowadzenia jest ważny, bo dokładnie tak pracuje nasz parser.

**Język generowany przez gramatykę**, oznaczany L(G), to zbiór wszystkich ciągów terminali, które da się wyprowadzić z symbolu startowego.

### Przykład: najmniejszy sensowny program

Pełne wyprowadzenie programu Mini miałoby 35 kroków, a każdy krok byłby wierszem długości całego programu. Dlatego pokazujemy je na mniejszym programie „T”, który zawiera wszystkie ważne mechanizmy:

```
skrzyzowanie "T" {
    kierunki { P1: piesi; }
    cykl { krok(czas: 5s) { P1: ZIELONE; } }
}
```

Lekser zamienia go na 27 tokenów:

`'skrzyzowanie'`  `STRING_LITERAL("T")`  `'{'`  `'kierunki'`  `'{'`  `ID(P1)`  `':'`  `'piesi'`  `';'`  `'}'`  `'cykl'`  `'{'`  `'krok'`  `'('`  `'czas'`  `':'`  `TIME_LITERAL(5s)`  `')'`  `'{'`  `ID(P1)`  `':'`  `'ZIELONE'`  `';'`  `'}'`  `'}'`  `'}'`  `EOF`

Ciekawostka: program T jest **składniowo poprawny**, czyli należy do L(G). Mimo to kompilator odpowie na niego `VALID: NO` z błędem `CycleTooShortError`, bo cykl ma tylko jeden krok. To dobry przykład, że poprawność składniowa to nie wszystko (rozdział 22).

### Pełne wyprowadzenie lewostronne programu T

Każdy wiersz to jeden krok. Liczba w nawiasie to numer produkcji z rozdziału 15, której użyto. Nieterminale są w nawiasach `< >`; w każdym kroku zastępowany jest pierwszy z nich od lewej.

```
<program>
⇒ ( 1)  <intersection> EOF
⇒ ( 2)  'skrzyzowanie' STRING_LITERAL '{' <directionsSection> <collisionsOpt> <cycleSection> '}' EOF
⇒ ( 5)  'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' <directionList> '}' <collisionsOpt> <cycleSection> '}' EOF
⇒ ( 6)  'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' <directionDef> <directionList> '}' <collisionsOpt> <cycleSection> '}' EOF
⇒ ( 8)  'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' ID ':' <signalType> ';' <directionList> '}' <collisionsOpt> <cycleSection> '}' EOF
⇒ (11)  'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' ID ':' 'piesi' ';' <directionList> '}' <collisionsOpt> <cycleSection> '}' EOF
⇒ ( 7)  'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' ID ':' 'piesi' ';' '}' <collisionsOpt> <cycleSection> '}' EOF
⇒ ( 4)  'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' ID ':' 'piesi' ';' '}' <cycleSection> '}' EOF
⇒ (19)  'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' ID ':' 'piesi' ';' '}' 'cykl' '{' <stepList> '}' '}' EOF
⇒ (20)  'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' ID ':' 'piesi' ';' '}' 'cykl' '{' <stepDef> <stepList> '}' '}' EOF
⇒ (22)  'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' <assignList> '}' <stepList> '}' '}' EOF
⇒ (23)  'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' <stateAssignment> <assignList> '}' <stepList> '}' '}' EOF
⇒ (25)  'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' <lightState> ';' <assignList> '}' <stepList> '}' '}' EOF
⇒ (28)  'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' <assignList> '}' <stepList> '}' '}' EOF
⇒ (24)  'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' <stepList> '}' '}' EOF
⇒ (21)  'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF
```

Liczba kroków wyprowadzenia (użytych produkcji): **16**.

**Jak czytać wybrane kroki:**
- Krok z produkcją (2): `<intersection>` zostało zastąpione całą prawą stroną reguły skrzyżowania.
- Krok z produkcją (11): `<signalType>` przeszło w `'piesi'`, czyli wybrano jedną z sześciu alternatyw.
- Krok z produkcją (7): `<directionList>` przeszło w ε, czyli „nic”: lista kierunków się skończyła.
- Krok z produkcją (4): `<collisionsOpt>` przeszło w ε: w tym programie nie ma sekcji kolizji.
- Ostatni wiersz nie zawiera już żadnego nieterminala. To jest dokładnie ciąg 27 tokenów programu T. Udowodniliśmy więc, że program T należy do L(G).

**Związek z drzewem:** każdy krok wyprowadzenia odpowiada jednemu węzłowi wewnętrznemu drzewa wyprowadzenia (rozdział 12). Drzewo pokazuje **strukturę**, a wyprowadzenie **kolejność** budowania.

> **→ Z tego wynika:** parser to nic innego jak maszyna, która dla danego ciągu tokenów **szuka wyprowadzenia**. Jeśli je znajdzie, program należy do języka. Jeśli nie da się go znaleźć, mamy błąd składniowy. Parser LL szuka wyprowadzenia lewostronnego, dlatego kolejność kroków wyprowadzenia to dokładnie kolejność wywołań metod parsera.

---

## 17. Hierarchia Chomsky'ego

### Cztery typy gramatyk

Noam Chomsky w latach 50. podzielił gramatyki na cztery typy według tego, jak mogą wyglądać produkcje. Każdemu typowi odpowiada rodzaj **automatu**, czyli abstrakcyjnej maszyny, która rozpoznaje dokładnie języki tego typu.

| Typ | Nazwa gramatyki | Jak mogą wyglądać produkcje | Automat rozpoznający | U nas |
|---|---|---|---|---|
| 3 | **regularna** | A → aB albo A → a: po prawej jeden terminal i najwyżej jeden nieterminal na końcu | **automat skończony** | **reguły leksera** (tokeny) |
| 2 | **bezkontekstowa** | A → γ: po lewej **jeden** nieterminal, po prawej cokolwiek | **automat ze stosem** | **reguły parsera** |
| 1 | **kontekstowa** | αAβ → αγβ: A wolno zamienić na γ tylko w otoczeniu (kontekście) α i β | **automat liniowo ograniczony** | żaden element gramatyki |
| 0 | **bez ograniczeń** | α → β: dowolne napisy po obu stronach | **maszyna Turinga** | żaden element gramatyki |

### Automaty po ludzku

- **Automat skończony** ma skończenie wiele stanów i **żadnej dodatkowej pamięci**. Pamięta tylko to, w którym stanie jest. Jest jak przełącznik z kilkoma pozycjami.
- **Automat ze stosem** to automat skończony z **jednym stosem**, czyli pamięcią, do której wkłada się i z której zdejmuje się wyłącznie z wierzchu, jak ze stosu talerzy.
- **Automat liniowo ograniczony** to maszyna Turinga, która może używać tylko tyle pamięci, ile zajmuje wejście.
- **Maszyna Turinga** to model dowolnego komputera z nieograniczoną pamięcią.

### Przykłady języków każdego typu

| Język | Typ | Dlaczego |
|---|---|---|
| {aⁿ : n ≥ 0} = {ε, a, aa, aaa, …} | 3 | wystarczy sprawdzać, czy wszystkie litery to `a`; nie trzeba niczego pamiętać |
| {aⁿbⁿ : n ≥ 0} = {ε, ab, aabb, …} | 2, ale nie 3 | trzeba **policzyć** litery `a`, żeby potem sprawdzić tyle samo `b`. Automat skończony ma skończenie wiele stanów, więc nie zapamięta dowolnie dużej liczby. Automat ze stosem radzi sobie łatwo: każde `a` kładzie talerz, każde `b` zdejmuje jeden; na końcu stos musi być pusty |
| {aⁿbⁿcⁿ : n ≥ 1} = {abc, aabbcc, …} | 1, ale nie 2 | stos „zużywa się” na porównaniu liter `a` z `b` i nie zostaje już nic do porównania z `c` |

Klasy języków zawierają się jedna w drugiej, i to ściśle:

**języki typu 3 ⊂ typu 2 ⊂ typu 1 ⊂ typu 0**

Każdy język regularny jest więc także bezkontekstowy, ale nie odwrotnie.

### Gdzie jest nasz projekt i co z tego wynika

> **→ Z tego wynika:**
> 1. **Tokeny to wyrażenia regularne (typ 3).** Słowo kluczowe, liczba z jednostką czy nazwa nie mają w sobie żadnych zagnieżdżeń ani niczego do liczenia. Wystarcza więc najprostsze narzędzie, automat skończony. Jest ono najszybsze: jeden przebieg i stała pamięć.
> 2. **Składnia to gramatyka bezkontekstowa (typ 2).** Program ma strukturę hierarchiczną (bloki `{ }` w blokach). Gramatyka bezkontekstowa opisuje dokładnie taką strukturę i daje *drzewo*.
> 3. **Skąd nazwa „bezkontekstowa”.** Po lewej stronie każdej produkcji stoi **sam jeden** nieterminal, bez otoczenia. Na przykład `<stepDef>` rozwija się zawsze tak samo, niezależnie od tego, co stoi obok, czyli od *kontekstu*. Konsekwencja: parser **nie pamięta**, że `P1` zadeklarowano wyżej jako `piesi`. To klucz do rozdziału 22.
> 4. **Dlaczego lekser i parser są osobno.** Podręcznik Aho i in. (Dragon Book, §4.3.1) podaje m.in. trzy powody:
>    - podział kompilatora na dwie mniejsze części ułatwia pracę (modularność),
>    - reguły leksykalne są proste, a wyrażenia regularne opisują je zwięźlej niż gramatyka,
>    - z wyrażeń regularnych da się automatycznie zbudować bardzo wydajny lekser.
>
>    Do tego parser dostaje gotowe tokeny i nie musi zajmować się spacjami ani komentarzami.

---

## 18. Jednoznaczność, FIRST, FOLLOW i LL(1)

### 18.1. Jednoznaczność

Gramatyka jest **jednoznaczna**, jeśli każde słowo języka ma **dokładnie jedno** drzewo wyprowadzenia. Gramatyka **niejednoznaczna** pozwala zbudować to samo słowo na dwa różne sposoby.

Klasyczny przykład **niejednoznacznej** gramatyki (to nie jest nasza gramatyka):

```
E → E + E  |  E * E  |  a
```

Słowo `a + a * a` ma w niej dwa różne drzewa:

```
Drzewo 1: (a + a) * a              Drzewo 2: a + (a * a)

        E                                  E
      / | \                              / | \
     E  *  E                            E  +  E
   / | \   |                            |   / | \
  E  +  E  a                            a  E  *  E
  |     |                                  |     |
  a     a                                  a     a
```

Dlaczego to problem? Drzewo to **znaczenie**. Dwa drzewa dają dwa znaczenia: dla liczb `2 + 3 * 4` raz wychodzi 20, a raz 14. W naszej gramatyce takiego problemu nie ma, co udowodnimy za chwilę.

### 18.2. FIRST i FOLLOW po ludzku

Aby parser mógł decydować na podstawie jednego podejrzanego tokenu (rozdział 11.2), liczy się dwa rodzaje zbiorów:

- **FIRST(X)**: zbiór tokenów, **od których może zaczynać się** X.
- **FOLLOW(X)**: zbiór tokenów, które mogą stać **bezpośrednio za** X w jakimkolwiek poprawnym programie.

Kilka obliczeń ręcznie, na produkcjach z rozdziału 15:

- **FIRST(`<stateAssignment>`) = { `ID` }**, bo produkcja (25) zaczyna się od `ID`.
- **FIRST(`<assignList>`) = { `ID` }**, bo produkcja (23) zaczyna się od `<stateAssignment>`. Dodatkowo `<assignList>` **może być pusty** dzięki produkcji (24).
- **FOLLOW(`<assignList>`) = { `'}'` }**, bo w produkcji (22) za `<assignList>` stoi `'}'`. W produkcji (23) `<assignList>` stoi na samym końcu prawej strony samego siebie, co nic nowego nie dodaje.
- **FOLLOW(`<stateAssignment>`) = { `ID`, `'}'` }**, bo w produkcji (23) za `<stateAssignment>` stoi `<assignList>`. Może on zacząć się od `ID` albo być pusty, a wtedy za nim jest to, co w FOLLOW(`<assignList>`), czyli `'}'`.
- **FOLLOW(`<directionsSection>`) = { `'kolizje'`, `'cykl'` }**, bo w produkcji (2) za `<directionsSection>` stoi `<collisionsOpt>`. Może on zacząć się od `'kolizje'` albo być pusty, a wtedy następny jest `<cycleSection>`, który zaczyna się od `'cykl'`.

Pełna tabela dla wszystkich 16 nieterminali, policzona algorytmem:

| Nieterminal | Może być pusty (ε)? | FIRST (czym może się zaczynać) | FOLLOW (co może stać tuż za nim) |
|---|---|---|---|
| `<program>` | nie | { `'skrzyzowanie'` } | ∅ |
| `<intersection>` | nie | { `'skrzyzowanie'` } | { `EOF` } |
| `<collisionsOpt>` | tak | { `'kolizje'` } | { `'cykl'` } |
| `<directionsSection>` | nie | { `'kierunki'` } | { `'cykl'`, `'kolizje'` } |
| `<directionList>` | tak | { `ID` } | { `'}'` } |
| `<directionDef>` | nie | { `ID` } | { `'}'`, `ID` } |
| `<signalType>` | nie | { `'kolej'`, `'piesi'`, `'pojazdy'`, `'rowery'`, `'samochody'`, `'tramwaje'` } | { `';'` } |
| `<collisionsSection>` | nie | { `'kolizje'` } | { `'cykl'` } |
| `<collisionList>` | tak | { `ID` } | { `'}'` } |
| `<collisionDef>` | nie | { `ID` } | { `'}'`, `ID` } |
| `<cycleSection>` | nie | { `'cykl'` } | { `'}'` } |
| `<stepList>` | tak | { `'krok'` } | { `'}'` } |
| `<stepDef>` | nie | { `'krok'` } | { `'krok'`, `'}'` } |
| `<assignList>` | tak | { `ID` } | { `'}'` } |
| `<stateAssignment>` | nie | { `ID` } | { `'}'`, `ID` } |
| `<lightState>` | nie | { `'CZERWONE'`, `'CZERWONE_ZOLTE'`, `'PRZEJAZD_OSTRZEZENIE'`, `'PRZEJAZD_OTWARTY'`, `'PRZEJAZD_ZAMKNIETY'`, `'TRAM_JAZDA'`, `'TRAM_STOJ'`, `'TRAM_UWAGA'`, `'WYLACZONE'`, `'ZIELONE'`, `'ZIELONE_MIGAJACE'`, `'ZOLTE'`, `'ZOLTE_MIGAJACE'` } | { `';'` } |

### 18.3. Warunek LL(1) i tabela parsowania

**LL(1)** to skrót od trzech rzeczy:
- **L**: wejście czytane od **L**ewej do prawej,
- **L**: budowane jest wyprowadzenie **L**ewostronne (rozdział 16),
- **1**: do podjęcia decyzji wystarcza podgląd **1** tokenu.

Gramatyka jest LL(1), jeśli dla każdego nieterminala zbiory tokenów, które „wybierają” różne jego produkcje, są **rozłączne**, czyli nie mają wspólnego elementu. Dla produkcji niepustej takim zbiorem jest FIRST jej prawej strony. Dla produkcji pustej (→ ε) jest nim FOLLOW nieterminala.

Sprawdzenie dla wszystkich miejsc, w których nasza gramatyka daje wybór:

| Nieterminal | Produkcje do wyboru | Zbiory wybierające | Rozłączne? |
|---|---|---|---|
| `<collisionsOpt>` | (3) i (4) | { `'kolizje'` } i FOLLOW = { `'cykl'` } | tak |
| `<directionList>` | (6) i (7) | { `ID` } i FOLLOW = { `'}'` } | tak |
| `<collisionList>` | (16) i (17) | { `ID` } i FOLLOW = { `'}'` } | tak |
| `<stepList>` | (20) i (21) | { `'krok'` } i FOLLOW = { `'}'` } | tak |
| `<assignList>` | (23) i (24) | { `ID` } i FOLLOW = { `'}'` } | tak |
| `<signalType>` | (9)–(14) | sześć różnych słów, każde w innej produkcji | tak |
| `<lightState>` | (26)–(38) | 13 różnych słów, każde w innej produkcji | tak |

Na tej podstawie buduje się **tabelę parsowania LL(1)**. To instrukcja dla parsera: „jeśli na wierzchu stosu jest nieterminal X, a następny token to t, użyj produkcji z komórki [X, t]”. Pusta komórka oznacza błąd składniowy. Pełna tabela, czyli wszystkie niepuste komórki:

| Nieterminal na stosie | Następny token | Użyj produkcji |
|---|---|---|
| `<program>` | `'skrzyzowanie'` | (1) `<program> → <intersection> EOF` |
| `<intersection>` | `'skrzyzowanie'` | (2) `<intersection> → 'skrzyzowanie' STRING_LITERAL '{' <directionsSection> <collisionsOpt> <cycleSection> '}'` |
| `<collisionsOpt>` | `'cykl'` | (4) `<collisionsOpt> → ε` |
| `<collisionsOpt>` | `'kolizje'` | (3) `<collisionsOpt> → <collisionsSection>` |
| `<directionsSection>` | `'kierunki'` | (5) `<directionsSection> → 'kierunki' '{' <directionList> '}'` |
| `<directionList>` | `'}'` | (7) `<directionList> → ε` |
| `<directionList>` | `ID` | (6) `<directionList> → <directionDef> <directionList>` |
| `<directionDef>` | `ID` | (8) `<directionDef> → ID ':' <signalType> ';'` |
| `<signalType>` | `'kolej'` | (13) `<signalType> → 'kolej'` |
| `<signalType>` | `'piesi'` | (11) `<signalType> → 'piesi'` |
| `<signalType>` | `'pojazdy'` | (9) `<signalType> → 'pojazdy'` |
| `<signalType>` | `'rowery'` | (14) `<signalType> → 'rowery'` |
| `<signalType>` | `'samochody'` | (10) `<signalType> → 'samochody'` |
| `<signalType>` | `'tramwaje'` | (12) `<signalType> → 'tramwaje'` |
| `<collisionsSection>` | `'kolizje'` | (15) `<collisionsSection> → 'kolizje' '{' <collisionList> '}'` |
| `<collisionList>` | `'}'` | (17) `<collisionList> → ε` |
| `<collisionList>` | `ID` | (16) `<collisionList> → <collisionDef> <collisionList>` |
| `<collisionDef>` | `ID` | (18) `<collisionDef> → ID '<->' ID ';'` |
| `<cycleSection>` | `'cykl'` | (19) `<cycleSection> → 'cykl' '{' <stepList> '}'` |
| `<stepList>` | `'krok'` | (20) `<stepList> → <stepDef> <stepList>` |
| `<stepList>` | `'}'` | (21) `<stepList> → ε` |
| `<stepDef>` | `'krok'` | (22) `<stepDef> → 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' <assignList> '}'` |
| `<assignList>` | `'}'` | (24) `<assignList> → ε` |
| `<assignList>` | `ID` | (23) `<assignList> → <stateAssignment> <assignList>` |
| `<stateAssignment>` | `ID` | (25) `<stateAssignment> → ID ':' <lightState> ';'` |
| `<lightState>` | `'CZERWONE'` | (26) `<lightState> → 'CZERWONE'` |
| `<lightState>` | `'CZERWONE_ZOLTE'` | (27) `<lightState> → 'CZERWONE_ZOLTE'` |
| `<lightState>` | `'PRZEJAZD_OSTRZEZENIE'` | (37) `<lightState> → 'PRZEJAZD_OSTRZEZENIE'` |
| `<lightState>` | `'PRZEJAZD_OTWARTY'` | (36) `<lightState> → 'PRZEJAZD_OTWARTY'` |
| `<lightState>` | `'PRZEJAZD_ZAMKNIETY'` | (38) `<lightState> → 'PRZEJAZD_ZAMKNIETY'` |
| `<lightState>` | `'TRAM_JAZDA'` | (34) `<lightState> → 'TRAM_JAZDA'` |
| `<lightState>` | `'TRAM_STOJ'` | (33) `<lightState> → 'TRAM_STOJ'` |
| `<lightState>` | `'TRAM_UWAGA'` | (35) `<lightState> → 'TRAM_UWAGA'` |
| `<lightState>` | `'WYLACZONE'` | (31) `<lightState> → 'WYLACZONE'` |
| `<lightState>` | `'ZIELONE'` | (28) `<lightState> → 'ZIELONE'` |
| `<lightState>` | `'ZIELONE_MIGAJACE'` | (32) `<lightState> → 'ZIELONE_MIGAJACE'` |
| `<lightState>` | `'ZOLTE'` | (29) `<lightState> → 'ZOLTE'` |
| `<lightState>` | `'ZOLTE_MIGAJACE'` | (30) `<lightState> → 'ZOLTE_MIGAJACE'` |

Liczba wpisów w tabeli: **38**. Liczba konfliktów (dwie produkcje w jednej komórce): **0**.

### 18.4. Co z tego wynika

> **→ Z tego wynika:**
> 1. **Nasza gramatyka jest LL(1).** W tabeli nie ma ani jednego konfliktu, czyli żadna komórka nie zawiera dwóch produkcji.
> 2. **Jest więc jednoznaczna i nie ma lewostronnej rekurencji.** Żadna gramatyka niejednoznaczna ani lewostronnie rekurencyjna nie może być LL(1) (Dragon Book, §4.4.3). Każdy poprawny program ma **dokładnie jedno** drzewo wyprowadzenia.
> 3. **Parser działa bez cofania się i w czasie liniowym**, czyli proporcjonalnym do długości programu. Przy każdej decyzji wystarczy jedno spojrzenie do tabeli.

**Dowód „z kodu”.** Gdy jakaś decyzja w gramatyce nie jest LL(1), ANTLR generuje w niej wywołanie ogólnej procedury przewidywania `adaptivePredict`. W naszym [TrafficLightParser.py](../src/generated/TrafficLightParser.py) **nie ma ani jednego** wywołania `adaptivePredict`. Są tylko proste `if` i `while` na jednym podejrzanym tokenie (rozdział 13.3).

**Dowód „z komunikatów błędów”.** Zbiory, które parser wypisuje po słowie `expecting`, to dokładnie zbiory z tabel powyżej:

| Przykład z rozdziału 23 | Komunikat | Skąd ten zbiór |
|---|---|---|
| nr 9 | `expecting {'}', ID}` | wybór w `<directionList>`: FIRST = { `ID` } (kolejna deklaracja) albo FOLLOW = { `'}'` } (koniec listy) |
| nr 15 | `expecting {'kolizje', 'cykl'}` | FOLLOW(`<directionsSection>`) = { `'kolizje'`, `'cykl'` } |
| nr 12 | `expecting {'}', 'krok'}` | wybór w `<stepList>`: FIRST = { `'krok'` } albo FOLLOW = { `'}'` } |
| nr 10 | `expecting {'pojazdy', 'samochody', 'piesi', 'tramwaje', 'kolej', 'rowery'}` | FIRST(`<signalType>`) |
| nr 11 | `expecting {'CZERWONE', 'CZERWONE_ZOLTE', 'ZIELONE', 'ZOLTE', 'ZOLTE_MIGAJACE', 'WYLACZONE', 'ZIELONE_MIGAJACE', 'TRAM_STOJ', 'TRAM_JAZDA', 'TRAM_UWAGA', 'PRZEJAZD_OTWARTY', 'PRZEJAZD_OSTRZEZENIE', 'PRZEJAZD_ZAMKNIETY'}` | FIRST(`<lightState>`) |

Teoria i działający program dają dokładnie te same zbiory.

---

## 19. Parser jako automat ze stosem

### Algorytm

Tabela z rozdziału 18 wystarcza, żeby zbudować parser jako **automat ze stosem**. Algorytm mieści się w kilku linijkach:

```
stos ← [ <program> ]
dopóki stos nie jest pusty:
    X ← symbol na wierzchu stosu
    t ← następny (jeszcze nieprzeczytany) token
    jeśli X jest terminalem:
        jeśli X = t:  zdejmij X ze stosu i przejdź do następnego tokenu        („dopasuj”)
        w przeciwnym razie:  BŁĄD SKŁADNIOWY
    jeśli X jest nieterminalem:
        jeśli w tabeli jest produkcja X → Y₁ Y₂ … Yₖ dla tokenu t:
            zdejmij X i połóż na stos Yₖ, …, Y₂, Y₁, tak żeby Y₁ był na wierzchu   („rozwiń”)
        w przeciwnym razie:  BŁĄD SKŁADNIOWY
jeśli wszystkie tokeny zostały przeczytane:  AKCEPTUJ
```

### Pełny przebieg dla programu T

Każdy wiersz to jeden krok automatu. Stos jest zapisany tak, że **wierzchołek jest po lewej**:

| Krok | Stos (wierzchołek po lewej) | Pozostałe wejście | Akcja |
|---|---|---|---|
| 1 | `<program>` | `'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | rozwiń (1): `<program> → <intersection> EOF` |
| 2 | `<intersection> EOF` | `'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | rozwiń (2): `<intersection> → 'skrzyzowanie' STRING_LITERAL '{' <directionsSection> <collisionsOpt> <cycleSection> '}'` |
| 3 | `'skrzyzowanie' STRING_LITERAL '{' <directionsSection> <collisionsOpt> <cycleSection> '}' EOF` | `'skrzyzowanie' STRING_LITERAL '{' 'kierunki' '{' ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `'skrzyzowanie'` |
| 4 | `STRING_LITERAL '{' <directionsSection> <collisionsOpt> <cycleSection> '}' EOF` | `STRING_LITERAL '{' 'kierunki' '{' ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `STRING_LITERAL` |
| 5 | `'{' <directionsSection> <collisionsOpt> <cycleSection> '}' EOF` | `'{' 'kierunki' '{' ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `'{'` |
| 6 | `<directionsSection> <collisionsOpt> <cycleSection> '}' EOF` | `'kierunki' '{' ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | rozwiń (5): `<directionsSection> → 'kierunki' '{' <directionList> '}'` |
| 7 | `'kierunki' '{' <directionList> '}' <collisionsOpt> <cycleSection> '}' EOF` | `'kierunki' '{' ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `'kierunki'` |
| 8 | `'{' <directionList> '}' <collisionsOpt> <cycleSection> '}' EOF` | `'{' ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `'{'` |
| 9 | `<directionList> '}' <collisionsOpt> <cycleSection> '}' EOF` | `ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | rozwiń (6): `<directionList> → <directionDef> <directionList>` |
| 10 | `<directionDef> <directionList> '}' <collisionsOpt> <cycleSection> '}' EOF` | `ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | rozwiń (8): `<directionDef> → ID ':' <signalType> ';'` |
| 11 | `ID ':' <signalType> ';' <directionList> '}' <collisionsOpt> <cycleSection> '}' EOF` | `ID ':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `ID` |
| 12 | `':' <signalType> ';' <directionList> '}' <collisionsOpt> <cycleSection> '}' EOF` | `':' 'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `':'` |
| 13 | `<signalType> ';' <directionList> '}' <collisionsOpt> <cycleSection> '}' EOF` | `'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | rozwiń (11): `<signalType> → 'piesi'` |
| 14 | `'piesi' ';' <directionList> '}' <collisionsOpt> <cycleSection> '}' EOF` | `'piesi' ';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `'piesi'` |
| 15 | `';' <directionList> '}' <collisionsOpt> <cycleSection> '}' EOF` | `';' '}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `';'` |
| 16 | `<directionList> '}' <collisionsOpt> <cycleSection> '}' EOF` | `'}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | rozwiń (7): `<directionList> → ε` |
| 17 | `'}' <collisionsOpt> <cycleSection> '}' EOF` | `'}' 'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `'}'` |
| 18 | `<collisionsOpt> <cycleSection> '}' EOF` | `'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | rozwiń (4): `<collisionsOpt> → ε` |
| 19 | `<cycleSection> '}' EOF` | `'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | rozwiń (19): `<cycleSection> → 'cykl' '{' <stepList> '}'` |
| 20 | `'cykl' '{' <stepList> '}' '}' EOF` | `'cykl' '{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `'cykl'` |
| 21 | `'{' <stepList> '}' '}' EOF` | `'{' 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `'{'` |
| 22 | `<stepList> '}' '}' EOF` | `'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | rozwiń (20): `<stepList> → <stepDef> <stepList>` |
| 23 | `<stepDef> <stepList> '}' '}' EOF` | `'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | rozwiń (22): `<stepDef> → 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' <assignList> '}'` |
| 24 | `'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' <assignList> '}' <stepList> '}' '}' EOF` | `'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `'krok'` |
| 25 | `'(' 'czas' ':' TIME_LITERAL ')' '{' <assignList> '}' <stepList> '}' '}' EOF` | `'(' 'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `'('` |
| 26 | `'czas' ':' TIME_LITERAL ')' '{' <assignList> '}' <stepList> '}' '}' EOF` | `'czas' ':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `'czas'` |
| 27 | `':' TIME_LITERAL ')' '{' <assignList> '}' <stepList> '}' '}' EOF` | `':' TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `':'` |
| 28 | `TIME_LITERAL ')' '{' <assignList> '}' <stepList> '}' '}' EOF` | `TIME_LITERAL ')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `TIME_LITERAL` |
| 29 | `')' '{' <assignList> '}' <stepList> '}' '}' EOF` | `')' '{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `')'` |
| 30 | `'{' <assignList> '}' <stepList> '}' '}' EOF` | `'{' ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `'{'` |
| 31 | `<assignList> '}' <stepList> '}' '}' EOF` | `ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | rozwiń (23): `<assignList> → <stateAssignment> <assignList>` |
| 32 | `<stateAssignment> <assignList> '}' <stepList> '}' '}' EOF` | `ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | rozwiń (25): `<stateAssignment> → ID ':' <lightState> ';'` |
| 33 | `ID ':' <lightState> ';' <assignList> '}' <stepList> '}' '}' EOF` | `ID ':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `ID` |
| 34 | `':' <lightState> ';' <assignList> '}' <stepList> '}' '}' EOF` | `':' 'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `':'` |
| 35 | `<lightState> ';' <assignList> '}' <stepList> '}' '}' EOF` | `'ZIELONE' ';' '}' '}' '}' EOF` | rozwiń (28): `<lightState> → 'ZIELONE'` |
| 36 | `'ZIELONE' ';' <assignList> '}' <stepList> '}' '}' EOF` | `'ZIELONE' ';' '}' '}' '}' EOF` | dopasuj `'ZIELONE'` |
| 37 | `';' <assignList> '}' <stepList> '}' '}' EOF` | `';' '}' '}' '}' EOF` | dopasuj `';'` |
| 38 | `<assignList> '}' <stepList> '}' '}' EOF` | `'}' '}' '}' EOF` | rozwiń (24): `<assignList> → ε` |
| 39 | `'}' <stepList> '}' '}' EOF` | `'}' '}' '}' EOF` | dopasuj `'}'` |
| 40 | `<stepList> '}' '}' EOF` | `'}' '}' EOF` | rozwiń (21): `<stepList> → ε` |
| 41 | `'}' '}' EOF` | `'}' '}' EOF` | dopasuj `'}'` |
| 42 | `'}' EOF` | `'}' EOF` | dopasuj `'}'` |
| 43 | `EOF` | `EOF` | dopasuj `EOF` |
| 44 | (pusty) | (nic) | **AKCEPTUJ**: stos pusty i całe wejście przeczytane |

**Jak czytać tę tabelę:**
- wiersze **„rozwiń”** to dokładnie 16 kroków wyprowadzenia z rozdziału 16, w tej samej kolejności,
- wiersze **„dopasuj”** to 27 tokenów programu T, zjadanych po kolei od lewej,
- w każdym wierszu **dopasowane już tokeny + zawartość stosu** dają aktualny krok wyprowadzenia lewostronnego.

> **→ Z tego wynika:** parser naprawdę jest **automatem ze stosem**, czyli automatem typu 2 z hierarchii Chomsky'ego. ANTLR generuje to samo, tylko zapisane inaczej: zamiast jawnego stosu i tabeli używa **wywołań funkcji**. Stos automatu to w nim stos wywołań Pythona (rozdział 11.3), a tabela jest „wpisana” w warunki `if` i `while` (rozdział 13.3). Parser rekurencyjnie zstępujący i parser tablicowy LL(1) to dwa zapisy tego samego algorytmu.

---

## 20. Algorytm ALL(\*) w ANTLR 4

Nasza gramatyka jest LL(1), ale ANTLR 4 potrafi znacznie więcej. Używa algorytmu **ALL(\*)** (ang. *Adaptive LL(\*)*), opisanego przez autorów ANTLR, czyli Terence'a Parra, Sama Harwella i Kathleen Fisher, w pracy z konferencji OOPSLA 2014.

**Po ludzku:** gdy jeden token nie wystarcza do decyzji, parser ALL(\*) potrafi podejrzeć **dowolnie wiele** tokenów do przodu. Analizy gramatyki dokonuje sprytnie, dopiero **w trakcie** parsowania, i zapamiętuje wyniki, żeby nie liczyć ich drugi raz.

**Najważniejsze fakty z pracy:**
- ALL(\*) obsługuje **każdą** gramatykę bezkontekstową bez lewostronnej rekurencji,
- bezpośrednią lewostronną rekurencję, np. `expr : expr '+' expr | …`, ANTLR 4 sam przepisuje na postać bez niej,
- w teorii pesymistyczny czas działania to O(n⁴), ale dla gramatyk spotykanych w praktyce działa **liniowo**.

**Co to jest lewostronna rekurencja i czemu przeszkadza?** Produkcja w rodzaju A → A x jest lewostronnie rekurencyjna. Parser zstępujący, żeby rozpoznać A, musiałby najpierw rozpoznać A, a żeby rozpoznać tamto A, znowu A i tak w nieskończoność, nie zjadając ani jednego tokenu. Nasza gramatyka nie ma żadnej rekurencji poza powtarzaniem `*`, więc ten problem jej nie dotyczy.

> **→ Z tego wynika:** moc ALL(\*) nie jest nam potrzebna, bo każda decyzja w naszej gramatyce jest LL(1). ANTLR sam to wykrył podczas generowania i dla każdej decyzji wstawił najprostszy kod (`if` lub `while` na jednym tokenie), a nie ogólną procedurę `adaptivePredict`.

---

# Część V. Od drzewa do wyniku

## 21. AST, czyli drzewo abstrakcyjne

Drzewo wyprowadzenia (rozdział 12) zawiera **wszystko**, także klamry, dwukropki i średniki. Do dalszej pracy to zbędny balast. Kompilator buduje więc drugie, uproszczone drzewo: **AST** (ang. *Abstract Syntax Tree*, abstrakcyjne drzewo składniowe). Zostaje w nim tylko znaczenie.

Robi to klasa `AstBuilderVisitor` w [src/ast_builder.py](../src/ast_builder.py). Przechodzi drzewo wyprowadzenia wzorcem **Visitor** (rozdział 13.4): dla każdej reguły X jest metoda `visitX`, która zwraca wartość zbudowaną z wartości dzieci. Przykład, prawdziwa metoda dla reguły `stepDef`:

```python
    def visitStepDef(self, ctx: TrafficLightParser.StepDefContext):
        raw_time = ctx.TIME_LITERAL().getText()          # tekst tokenu, np. "10s"
        duration_ms = parse_duration_to_ms(raw_time)     # "10s" → 10000
        step = StepNode(
            duration_ms=duration_ms,
            duration_raw=raw_time,
            line=ctx.start.line
        )
        for sa in ctx.stateAssignment():                 # dla każdego przypisania w kroku
            dir_id, state = self.visit(sa)               # odwiedź dziecko → ("P1", "ZIELONE")
            step.assignments[dir_id] = state
        return step
```

Pełne AST dla programu Mini, prawdziwy wynik:

```
IntersectionNode
├── name = "Mini"
├── directions = {"P1": "piesi", "P2": "piesi"}     ← tablica symboli
├── collisions = [("P1", "P2")]
└── steps
    ├── StepNode #1: duration_ms = 10000 (z tekstu "10s"), line = 10
    │   └── assignments = {"P1": "ZIELONE", "P2": "CZERWONE"}
    └── StepNode #2: duration_ms = 10000 (z tekstu "10s"), line = 14
        └── assignments = {"P1": "CZERWONE", "P2": "ZIELONE"}
```

Porównanie: drzewo wyprowadzenia programu Mini ma 20 węzłów wewnętrznych i 58 liści. AST ma jeden obiekt `IntersectionNode` z dwoma obiektami `StepNode` w środku. Klamry, dwukropki i średniki zniknęły, a czas `"10s"` zamienił się na liczbę 10000 milisekund.

**Tablica symboli.** Słownik `directions` (`{"P1": "piesi", "P2": "piesi"}`) to **tablica symboli**: spis wszystkich zadeklarowanych nazw z ich typami. Analiza semantyczna będzie w niej sprawdzać, czy dana nazwa istnieje i jakiego jest typu.

**Translacja sterowana składnią.** Takie przekształcanie, w którym do każdej reguły gramatyki przypięta jest akcja (metoda `visitX`), a wynik węzła powstaje z wyników jego dzieci, nazywa się w teorii **translacją sterowaną składnią** (ang. *syntax-directed translation*). Wartości liczone „od dzieci do rodzica” to **atrybuty syntetyzowane**. Przykład: `visitStepDef` składa obiekt kroku z wartości zwróconych przez `visitStateAssignment`.

---

## 22. Analiza semantyczna: czego gramatyka nie potrafi

### 22.1. Co jest sprawdzane

Klasa `SemanticValidator` w [src/semantic_validator.py](../src/semantic_validator.py) sprawdza AST w ustalonej kolejności. Pierwszy znaleziony błąd przerywa kompilację, bo kod zgłasza wtedy wyjątek.

| Kolejność | Co sprawdza | Wyjątek przy błędzie | Przykład z rozdziału 23 |
|---|---|---|---|
| 1 | czy zadeklarowano jakikolwiek kierunek | `SemanticError` | nr 17 |
| 2 | czy kierunki w sekcji `kolizje` zostały zadeklarowane | `UndeclaredDirectionError` | nr 18 |
| 3 | czy cykl ma co najmniej 2 kroki i każdy krok trwa dłużej niż 0 | `CycleTooShortError`, `InvalidTimeDurationError` | nr 19, 20 |
| 4 | czy każdy krok używa tylko zadeklarowanych kierunków i ustawia **wszystkie** zadeklarowane | `UndeclaredDirectionError`, `IncompleteStepDefinitionError` | nr 21, 22 |
| 5 | czy każdy stan pasuje do typu sygnalizatora (tabela w rozdziale 7.11) | `InvalidLightStateForTypeException` | nr 23 |
| 6 | czy w żadnym kroku dwa kolidujące kierunki nie mają naraz sygnału „wolno jechać” | `CollisionConflictException` | nr 24 |
| 7 | czy przejścia między kolejnymi krokami są bezpieczne (lista niżej) | `InvalidPhaseTransitionError`, `InvalidTimeDurationError` | nr 25, 26, 27 |

**Bezpieczne przejścia faz (punkt 7).** Sprawdzane są wszystkie pary „krok i następny krok”, także para „ostatni krok i pierwszy”, bo cykl się zapętla:
- pojazdy, samochody i rowery: nie wolno przejść bezpośrednio z `ZIELONE` na `CZERWONE`, bo potrzebne jest `ZOLTE`,
- pojazdy, samochody i rowery: nie wolno przejść bezpośrednio z `CZERWONE` na `ZIELONE`, bo potrzebne jest `CZERWONE_ZOLTE`,
- pojazdy, samochody i rowery: krok, w którym jest `ZOLTE`, musi trwać co najmniej 2 sekundy,
- tramwaje: nie wolno przejść bezpośrednio z `TRAM_JAZDA` na `TRAM_STOJ`, bo potrzebne jest `TRAM_UWAGA`,
- kolej: nie wolno przejść bezpośrednio z `PRZEJAZD_OTWARTY` na `PRZEJAZD_ZAMKNIETY`, bo potrzebne jest `PRZEJAZD_OSTRZEZENIE`.

**Sprawdzanie kolizji, zapisane formalnie** (według [docs/model_automatu.md](model_automatu.md)):
- Relacja kolizji to macierz C o wymiarach k × k, gdzie k to liczba kierunków. Cᵢⱼ = 1, jeśli kierunki i oraz j kolidują, a w przeciwnym razie 0. Macierz jest symetryczna (Cᵢⱼ = Cⱼᵢ), a na przekątnej ma zera.
- G(q) to zbiór kierunków, które w stanie (kroku) q mają sygnał „wolno jechać/iść” (ostatnia kolumna tabeli w rozdziale 7.11).
- Warunek bezpieczeństwa: dla każdego kroku q i każdych dwóch kierunków i, j ∈ G(q) musi być Cᵢⱼ = 0.

### 22.2. Dlaczego tego nie ma w gramatyce?

To najważniejsze „co z czego wynika” w całym projekcie. Są trzy powody.

**Powód 1: deklaracja przed użyciem to konstrukcja niebezkontekstowa.**

Weźmy uproszczony język L = { w c w : w ∈ {a, b}\* }: słowo w, litera c i znowu **to samo** słowo w.
- należą do niego np. `c`, `aca`, `abcab`, `abbcabb`,
- nie należą np. `abcba`, `abcaa`.

Ten język **nie jest bezkontekstowy**. Nie istnieje żadna gramatyka bezkontekstowa, która by go generowała. Formalnie dowodzi się tego **lematem o pompowaniu**.

Intuicja: automat ze stosem może odkładać litery pierwszego słowa w na stos, ale zdejmuje je **od ostatniej**. Dlatego umie sprawdzić **lustrzane odbicie**, czyli język { w c wᴿ }, np. `abcba`. Nie umie natomiast sprawdzić **kopii w tej samej kolejności**.

W naszym programie nazwa kierunku zadeklarowana w sekcji `kierunki`, czyli pierwsze w, musi zostać powtórzona w krokach, czyli drugie w, i to w każdym kroku. To dokładnie wzorzec „to samo słowo jeszcze raz”. Dlatego wymagania „każdy użyty kierunek jest zadeklarowany” i „każdy krok ustawia wszystkie zadeklarowane kierunki” nie dają się zapisać w gramatyce bezkontekstowej. W podręczniku kompilatorów Aho, Lam, Sethi i Ullman (Dragon Book, §4.3.5) język { w c w } jest właśnie standardowym przykładem tej sytuacji.

**Powód 2: typ zależy od deklaracji w innym miejscu.**

To, czy `P1: TRAM_JAZDA;` jest poprawne, zależy od tego, co napisano kilkanaście linii wyżej: czy `P1` to piesi, czy tramwaj. Zależność od tego, co stoi gdzie indziej, to właśnie **kontekst**, a gramatyka **bez**kontekstowa z definicji go nie widzi (rozdział 17). Dlatego reguła `lightState` **celowo** dopuszcza wszystkie 13 stanów dla każdego kierunku, a niepasujące odsiewa dopiero semantyka.

**Powód 3: kolizje i przejścia to obliczenia na danych.**

Sprawdzenie kolizji wymaga porównania stanów wszystkich par kierunków w każdym kroku i zajrzenia do sekcji kolizji. Sprawdzenie przejść wymaga porównania każdego kroku z następnym oraz sprawdzenia czasu trwania. To logika na wartościach, a nie budowa zdania.

> **→ Z tego wynika:**
> - **L(poprawne programy) ⊂ L(G).** Gramatyka opisuje **nadzbiór**: wszystkie programy dobrze zbudowane. Semantyka wycina z niego te, które mają sens i są bezpieczne.
> - Język poprawnych programów **nie jest już bezkontekstowy** (powód 1). Do jego rozpoznania potrzebny jest zwykły program z tablicą symboli, czyli nasz walidator w Pythonie.
> - Dobre zdanie na obronę: *„`czas: 0s` jest składniowo poprawne, bo należy do L(G), ale semantycznie już nie”.*

---

## 23. Wyjście, część 1: YES albo NO

### Problem przynależności

Pytanie „czy ten tekst jest poprawnym programem?” to w teorii **problem przynależności**: czy słowo w należy do języka L, czyli czy w ∈ L. Nasz kompilator działa jak **procedura rozstrzygająca** (ang. *decider*): dla **każdego** tekstu kończy pracę i odpowiada:
- `VALID: YES`, a program kończy się **kodem wyjścia 0**, albo
- `VALID: NO`, z opisem błędu, i **kodem wyjścia 1**.

### Wszystkie sprawdzone przypadki

Wszystkie wiersze to modyfikacje programu Mini (rozdział 2) albo krótkie osobne programy. Każdy został uruchomiony na naszym kompilatorze, a komunikaty są skopiowane bez zmian:

| Nr | Poziom błędu | Co zmieniono w programie | Werdykt | Prawdziwy komunikat kompilatora |
|---|---|---|---|---|
| 1 | leksykalny | czas bez jednostki: `krok(czas: 10)` | NO | `Błąd składniowy [linia 10:19]: token recognition error at: '10)'`<br>`Błąd składniowy [linia 10:23]: mismatched input '{' expecting TIME_LITERAL`<br>`Błąd składniowy [linia 14:8]: mismatched input 'krok' expecting '}'` |
| 2 | leksykalny | spacja przed jednostką: `krok(czas: 10 s)` | NO | `Błąd składniowy [linia 10:19]: token recognition error at: '10 '`<br>`Błąd składniowy [linia 10:22]: mismatched input 's' expecting TIME_LITERAL`<br>`Błąd składniowy [linia 14:8]: mismatched input 'krok' expecting '}'` |
| 3 | leksykalny | ułamek: `krok(czas: 1.5s)` | NO | `Błąd składniowy [linia 10:19]: token recognition error at: '1.'` |
| 4 | leksykalny | polska litera w nazwie: `Wlot_Żoliborz: piesi;` | NO | `Błąd składniowy [linia 5:13]: token recognition error at: 'Ż'`<br>`Błąd składniowy [linia 5:14]: extraneous input 'oliborz' expecting ':'` |
| 5 | leksykalny | rozdzielona strzałka: `P1 < -> P2;` | NO | `Błąd składniowy [linia 7:11]: token recognition error at: '< '`<br>`Błąd składniowy [linia 7:13]: token recognition error at: '-'`<br>`Błąd składniowy [linia 7:14]: token recognition error at: '>'`<br>`Błąd składniowy [linia 7:16]: missing '<->' at 'P2'` |
| 6 | leksykalny → składniowy | `krok(czas: 5min)` (lekser tnie na `5m` i `in`) | NO | `Błąd składniowy [linia 10:21]: extraneous input 'in' expecting ')'` |
| 7 | składniowy | brak średnika: `P1: ZIELONE` | NO | `Błąd składniowy [linia 12:12]: missing ';' at 'P2'` |
| 8 | składniowy | brak dwukropka: `P1 ZIELONE;` | NO | `Błąd składniowy [linia 11:15]: missing ':' at 'ZIELONE'` |
| 9 | składniowy | słowo kluczowe jako nazwa: `krok: piesi;` | NO | `Błąd składniowy [linia 3:8]: mismatched input 'krok' expecting {'}', ID}` |
| 10 | składniowy | nieistniejący typ: `P2: autobusy;` | NO | `Błąd składniowy [linia 4:12]: mismatched input 'autobusy' expecting {'pojazdy', 'samochody', 'piesi', 'tramwaje', 'kolej', 'rowery'}` |
| 11 | składniowy | mała litera w stanie: `P1: zielone;` | NO | `Błąd składniowy [linia 11:16]: mismatched input 'zielone' expecting {'CZERWONE', 'CZERWONE_ZOLTE', 'ZIELONE', 'ZOLTE', 'ZOLTE_MIGAJACE', 'WYLACZONE', 'ZIELONE_MIGAJACE', 'TRAM_STOJ', 'TRAM_JAZDA', 'TRAM_UWAGA', 'PRZEJAZD_OTWARTY', 'PRZEJAZD_OSTRZEZENIE', 'PRZEJAZD_ZAMKNIETY'}` |
| 12 | składniowy | wielka litera w słowie kluczowym: `Krok(czas: 10s)` | NO | `Błąd składniowy [linia 10:8]: mismatched input 'Krok' expecting {'}', 'krok'}`<br>`Błąd składniowy [linia 14:8]: mismatched input 'krok' expecting <EOF>` |
| 13 | składniowy | nazwa bez cudzysłowu: `skrzyzowanie Mini {` | NO | `Błąd składniowy [linia 1:13]: mismatched input 'Mini' expecting STRING_LITERAL` |
| 14 | składniowy | zła kolejność sekcji (`kolizje` po `cykl`) | NO | `Błąd składniowy [linia 4:4]: mismatched input 'kolizje' expecting '}'` |
| 15 | składniowy | brak sekcji `cykl` | NO | `Błąd składniowy [linia 3:0]: mismatched input '}' expecting {'kolizje', 'cykl'}` |
| 16 | składniowy | tekst po ostatniej klamrze (`koniec`) | NO | `Błąd składniowy [linia 20:0]: extraneous input 'koniec' expecting <EOF>` |
| 17 | semantyczny | pusta sekcja `kierunki { }` | NO | `SemanticError`: `Skrzyżowanie 'X' nie zawiera żadnych zadeklarowanych kierunków.` |
| 18 | semantyczny | niezadeklarowany kierunek w kolizjach: `P1 <-> P3;` | NO | `UndeclaredDirectionError`: `Kierunek 'P3' w sekcji kolizji nie został zadeklarowany w sekcji kierunki.` |
| 19 | semantyczny | tylko 1 krok w cyklu | NO | `CycleTooShortError`: `Cykl musi zawierać co najmniej 2 kroki (znaleziono: 1).` |
| 20 | semantyczny | czas zero: `krok(czas: 0s)` | NO | `InvalidTimeDurationError`: `Krok 1 (linia 10): czas trwania musi być większy od zera (podano: '0s').` |
| 21 | semantyczny | niezadeklarowany kierunek w kroku: dodane `P3: CZERWONE;` | NO | `UndeclaredDirectionError`: `Krok 1 (linia 10): użyto niezadeklarowanych kierunków: {'P3'}.` |
| 22 | semantyczny | niekompletny krok: usunięte `P2: CZERWONE;` | NO | `IncompleteStepDefinitionError`: `Krok 1 (linia 10): nie zdefiniowano stanu dla kierunków: {'P2'}.` |
| 23 | semantyczny | stan niezgodny z typem: `P1: TRAM_JAZDA;` | NO | `InvalidLightStateForTypeException`: `Krok 1 (linia 10): niedozwolony stan 'TRAM_JAZDA' dla sygnalizatora typu 'piesi' na kierunku 'P1'. Dozwolone stany: ['CZERWONE', 'WYLACZONE', 'ZIELONE', 'ZIELONE_MIGAJACE'].` |
| 24 | semantyczny | kolizja: w kroku 1 `P1: ZIELONE;` i `P2: ZIELONE;` | NO | `CollisionConflictException`: `Krok 1 (linia 10): wykryto konflikt kolizyjny! Kierunki 'P1' (ZIELONE) i 'P2' (ZIELONE) mają jednocześnie sygnał zezwalający na ruch pomimo zadeklarowanej kolizji.` |
| 25 | semantyczny | pojazdy: `ZIELONE` → `CZERWONE` bez `ZOLTE` | NO | `InvalidPhaseTransitionError`: `Niedozwolone bezpośrednie przejście ZIELONE -> CZERWONE na kierunku 'S1' pomiędzy krokiem 1 a krokiem 2. Wymagana faza ZOLTE.` |
| 26 | semantyczny | pojazdy: żółte za krótkie (`ZOLTE` przez 1s) | NO | `InvalidTimeDurationError`: `Krok 2 (linia 5): faza ZOLTE dla 'S1' trwa 1s, podczas gdy wymagane minimum bezpieczeństwa to 2s.` |
| 27 | semantyczny | tramwaj: `TRAM_JAZDA` → `TRAM_STOJ` bez `TRAM_UWAGA` | NO | `InvalidPhaseTransitionError`: `Niedozwolone bezpośrednie przejście TRAM_JAZDA -> TRAM_STOJ na kierunku tramwajowym 'T1' pomiędzy krokiem 1 a krokiem 2. Wymagana faza ostrzegawcza TRAM_UWAGA.` |
| 28 | — | program Mini bez zmian | **YES** | `VALID: YES` |

### Co warto zauważyć

- Przy błędach **składniowych** parser wypisuje po słowie `expecting` zbiór tokenów, które mogły stać w tym miejscu. To dokładnie zbiory FIRST i FOLLOW z rozdziału 18 (wiersze 9, 10, 11, 12, 15).
- Przy błędach **leksykalnych** (wiersze 1 i 2) jeden błąd pociąga za sobą kolejne komunikaty. Lekser pomija kłopotliwy kawałek, więc parserowi brakuje potem tokenów.
- Przy błędach **semantycznych** komunikat jest zawsze jeden, bo walidator kończy pracę na pierwszym znalezionym problemie.
- Wiersz 20, `czas: 0s`, oraz wiersz 19, cykl z jednym krokiem: to programy **składniowo poprawne**, które dostają NO dopiero od semantyki.
- Numer kolumny w komunikacie liczony jest od zera. W wierszu 1 `[linia 10:19]` wskazuje dwudziesty znak linii 10: osiem spacji wcięcia plus `krok(czas: ` to 19 znaków, więc kolumna 19 to pierwsza cyfra liczby `10`.

### Co kompilator wypisuje dla poprawnego programu Mini

```
[1/5] Skanowanie leksykalne (Lexer)...
[2/5] Analiza składniowa (Parser)...
[3/5] Budowa abstrakcyjnego drzewa składniowego (AST)...
      Zbudowano węzeł: 'Mini' (2 kierunków, 2 kroków cyklu)
[4/5] Weryfikacja semantyczna i dowód bezkolizyjności...
      Weryfikacja zakończona SUKCESEM (brak kolizji, poprawne fazy i czasy).
[5/5] Generowanie modelu automatu Moore'a (IR)...
      Wygenerowano automat DFA z 2 stanami.
      Wygenerowano autonomiczny sterownik Python.
[+] VALID: YES — Program spełnia wszystkie kryteria bezpieczeństwa.
```

---

## 24. Wyjście, część 2: automat Moore'a i kod sterownika

### 24.1. Co to jest automat Moore'a

**Automat Moore'a** to automat skończony, który ma **wyjście**, przy czym to wyjście zależy **tylko od stanu**, w którym automat się znajduje. Formalnie to szóstka:

**M = (Q, Σ, Δ, δ, λ, q₀)**

| Symbol | Nazwa | Znaczenie |
|---|---|---|
| Q | zbiór stanów | skończony zbiór stanów automatu |
| Σ | alfabet wejściowy | zdarzenia, które powodują przejścia |
| Δ | alfabet wyjściowy | możliwe wartości wyjścia |
| δ | funkcja przejścia, δ: Q × Σ → Q | do którego stanu przejść po danym zdarzeniu |
| λ | funkcja wyjścia, λ: Q → Δ | co automat „pokazuje” w danym stanie |
| q₀ | stan początkowy | od czego automat zaczyna |

Dla porównania: w **automacie Mealy'ego** wyjście zależy od stanu **i** wejścia. Sygnalizacja świetlna pasuje do modelu Moore'a, bo to, jakie światła się palą, zależy tylko od tego, który krok cyklu jest teraz aktywny.

### 24.2. Jak program zamienia się w automat

Robi to [src/dfa_generator.py](../src/dfa_generator.py):

| Element automatu | Skąd się bierze w programie |
|---|---|
| Q (stany) | każdy `krok` staje się stanem: pierwszy to q₀, drugi q₁ itd. |
| q₀ | pierwszy krok |
| Σ (wejście) | jedno zdarzenie: upłynął czas bieżącego kroku (TICK) |
| δ (przejścia) | kolejność kroków: δ(qᵢ, TICK) = q₍ᵢ₊₁₎ mod n, gdzie n to liczba kroków. „mod n” sprawia, że po ostatnim stanie wraca się do q₀. W JSON jest to pole `next_state` |
| λ (wyjście) | przypisania w kroku, czyli stany wszystkich sygnalizatorów naraz. W JSON jest to pole `outputs` |
| czas stanu | `czas: 10s` zamienia się na `duration_ms: 10000`. To informacja dodatkowa, poza klasyczną definicją automatu |

Generator tłumaczy też nazwy stanów i typów na angielskie kody, których używa sterownik i symulator:

| Stan w naszym języku | Kod w wyniku |
|---|---|
| `CZERWONE` | `RED` |
| `CZERWONE_ZOLTE` | `RED_YELLOW` |
| `ZIELONE` | `GREEN` |
| `ZOLTE` | `YELLOW` |
| `ZOLTE_MIGAJACE` | `YELLOW_FLASHING` |
| `ZIELONE_MIGAJACE` | `GREEN_FLASHING` |
| `WYLACZONE` | `OFF` |
| `TRAM_STOJ` | `TRAM_STOP` |
| `TRAM_JAZDA` | `TRAM_GO` |
| `TRAM_UWAGA` | `TRAM_ATTENTION` |
| `PRZEJAZD_OTWARTY` | `CROSSING_OPEN` |
| `PRZEJAZD_OSTRZEZENIE` | `CROSSING_WARNING` |
| `PRZEJAZD_ZAMKNIETY` | `CROSSING_CLOSED` |

| Typ w naszym języku | Kod w wyniku |
|---|---|
| `pojazdy` | `vehicles_3color` |
| `samochody` | `vehicles_3color` |
| `piesi` | `pedestrians_2color` |
| `tramwaje` | `tram_stk` |
| `kolej` | `railway_crossing` |
| `rowery` | `bicycles_3color` |

### 24.3. Automat dla programu Mini

Formalnie:
- Q = { q₀, q₁ }, q₀ to stan początkowy,
- Σ = { TICK },
- δ(q₀, TICK) = q₁ oraz δ(q₁, TICK) = q₀,
- λ(q₀) = (P1: GREEN, P2: RED) oraz λ(q₁) = (P1: RED, P2: GREEN),
- każdy stan trwa 10 000 ms.

Rysunek:

```
              TICK (po 10 s)
      ┌──────────────────────────────┐
      │                              ▼
 ┌────┴──────────────┐      ┌───────────────────┐
 │ q₀ (start)        │      │ q₁                │
 │ P1 = GREEN        │      │ P1 = RED          │
 │ P2 = RED          │      │ P2 = GREEN        │
 └───────────────────┘      └────┬──────────────┘
      ▲                          │
      └──────────────────────────┘
              TICK (po 10 s)
```

Prawdziwy wynik w formacie JSON. Każdy element tablicy `states` to jeden stan qᵢ, a pole `outputs` to wartość λ(qᵢ):

```json
{
  "name": "Mini",
  "directions": {
    "P1": "pedestrians_2color",
    "P2": "pedestrians_2color"
  },
  "states": [
    {
      "id": 0,
      "duration_ms": 10000,
      "outputs": {
        "P1": "GREEN",
        "P2": "RED"
      },
      "next_state": 1
    },
    {
      "id": 1,
      "duration_ms": 10000,
      "outputs": {
        "P1": "RED",
        "P2": "GREEN"
      },
      "next_state": 0
    }
  ]
}
```

### 24.4. Wygenerowany program sterownik.py

Dla poprawnego programu [src/code_generator.py](../src/code_generator.py) generuje samodzielny program w Pythonie. Jego budowa:
1. **nagłówek** z nazwą skrzyżowania, liczbą stanów i długością całego cyklu,
2. **`DIRECTIONS`**: słownik kierunków i ich typów,
3. **`STATES`**: tabela automatu Moore'a, ta sama co w JSON powyżej,
4. **`format_signal`**: kolorowanie nazw stanów w terminalu,
5. **klasa `TrafficLightController`** z metodą `run`. Metoda w pętli:
   - wypisuje bieżący stan,
   - czeka tyle, ile trwa krok (`time.sleep`),
   - przechodzi do stanu `next_state`,
   - liczy ukończone cykle,
6. **`main`**: obsługa opcji `--cycles` (liczba cykli), `--speed` (przyspieszenie) i `--dry-run` (szybki przebieg bez czekania).

Pełny plik wygenerowany dla programu Mini jest w Dodatku B.

### 24.5. Uwaga: w projekcie są dwa różne automaty

> Nie wolno ich pomylić:
> 1. **Automat skończony w lekserze** *rozpoznaje* tokeny. Wejście: znaki programu; wynik: typ tokenu. To **narzędzie** kompilatora, wygenerowane przez ANTLR z gramatyki.
> 2. **Automat Moore'a na wyjściu** to *model sterownika*. Wejście: upływ czasu; wyjście: światła. To **produkt** kompilacji, wygenerowany z programu użytkownika.

---

## 25. Pytanie‑pułapka: czy nasz język jest bezkontekstowy

Na obronie może paść pytanie: *„Wasza gramatyka jest bezkontekstowa. Czy wasz język naprawdę wymaga gramatyki bezkontekstowej?”*. Odpowiedź jest zaskakująca.

**Typ gramatyki to nie to samo co typ języka.** Nasza **gramatyka** jest bezkontekstowa, bo każda produkcja ma po lewej jeden nieterminal. Ale **język**, który ta gramatyka generuje, jest w rzeczywistości **regularny**, czyli typu 3. Oto dlaczego.

**Samozagnieżdżenie.** Nieterminal A jest **samozagnieżdżający** (ang. *self-embedding*), jeśli da się z niego wyprowadzić napis, w którym A stoi **w środku**, otoczone niepustym tekstem z obu stron: A ⇒ … ⇒ αAβ, gdzie α i β nie są puste. Klasyczny przykład to gramatyka nawiasów S → ( S ) | ε. Z S powstaje `( S )`, więc S stoi między `(` a `)`. Ta gramatyka generuje dowolnie głęboko zagnieżdżone nawiasy, a to wymaga stosu.

**Twierdzenie (Chomsky, 1959):** gramatyka bezkontekstowa, w której **żaden** nieterminal nie jest samozagnieżdżający, generuje język **regularny**.

**Nasza gramatyka nie ma samozagnieżdżenia.** W wersji BNF (rozdział 15) jedyne rekurencyjne nieterminale to `<directionList>`, `<collisionList>`, `<stepList>` i `<assignList>`. Każdy ma postać „X → element X | ε”, więc X stoi zawsze **na samym końcu**, a z prawej nie ma niczego (β jest puste). Żaden z nich nie jest też osiągalny „w środku” samego siebie. Na mapie reguł (rozdział 6) widać to od razu: żadna reguła nie zawiera samej siebie, a klamry są zagnieżdżone najwyżej na trzech poziomach: `skrzyzowanie { cykl { krok { } } }`.

**Dowód „na palcach”.** Skoro nie ma rekurencji, każdą regułę można wstawić w miejsce, gdzie jest używana. Wychodzi wtedy **jedno wyrażenie regularne** nad alfabetem tokenów, opisujące cały język:

```
'skrzyzowanie' STRING_LITERAL '{'
    'kierunki' '{' ( ID ':' TYP ';' )* '}'
    ( 'kolizje' '{' ( ID '<->' ID ';' )* '}' )?
    'cykl' '{' ( 'krok' '(' 'czas' ':' TIME_LITERAL ')' '{' ( ID ':' STAN ';' )* '}' )* '}'
'}' EOF
```

gdzie:

```
TYP  = ( 'pojazdy' | 'samochody' | 'piesi' | 'tramwaje' | 'kolej' | 'rowery' )

STAN = ( 'CZERWONE' | 'CZERWONE_ZOLTE' | 'ZIELONE' | 'ZOLTE' | 'ZOLTE_MIGAJACE' | 'WYLACZONE'
       | 'ZIELONE_MIGAJACE' | 'TRAM_STOJ' | 'TRAM_JAZDA' | 'TRAM_UWAGA'
       | 'PRZEJAZD_OTWARTY' | 'PRZEJAZD_OSTRZEZENIE' | 'PRZEJAZD_ZAMKNIETY' )
```

**Wniosek:** składniowo nasz język jest typu 3. Teoretycznie rozpoznałby go nawet automat skończony bez stosu. To nie jest sprzeczność z tym, co mówiliśmy wcześniej, bo każdy język regularny jest też bezkontekstowy (typ 3 ⊂ typ 2). Zdanie „nasza gramatyka jest bezkontekstowa” pozostaje prawdziwe.

**Po co więc gramatyka bezkontekstowa i parser?**
1. **Potrzebujemy drzewa, a nie tylko odpowiedzi tak/nie.** Wyrażenie regularne odpowiada tylko „pasuje” albo „nie pasuje”. Parser daje strukturę, czyli drzewo, a z niego powstaje AST i kod.
2. **Czytelność i komunikaty błędów.** 11 nazwanych reguł jest dużo czytelniejsze niż jedno ogromne wyrażenie, a parser podaje precyzyjne komunikaty z listą oczekiwanych tokenów.
3. **Rozszerzalność.** Wystarczy dodać do języka zagnieżdżone bloki, na przykład krok wewnątrz kroku albo warunek z własnymi klamrami, a pojawi się samozagnieżdżenie. Język przestanie wtedy być regularny, a nasza gramatyka i parser już będą na to gotowe.

> **→ Z tego wynika:** precyzyjna odpowiedź na obronie brzmi: „Gramatyka jest bezkontekstowa (typ 2). Język składniowy, który generuje, jest nawet regularny, bo nie ma samozagnieżdżenia: głębokość klamer jest stała. Parser bezkontekstowy stosujemy, bo potrzebujemy drzewa do tłumaczenia i chcemy, żeby język dał się rozszerzać. Natomiast język *poprawnych* programów, czyli po semantyce, nie jest nawet bezkontekstowy (rozdział 22)”.

---

# Część VI. Ściąga

## 26. Pytania na obronę i krótkie odpowiedzi

**1. Co to jest język formalny?**
Dowolny zbiór słów nad pewnym alfabetem, czyli L ⊆ Σ\*. U nas jest to zbiór poprawnie zbudowanych programów; alfabet parsera to 35 typów tokenów i `EOF`. (Rozdział 14.)

**2. Co to jest gramatyka formalna?**
Czwórka G = (N, T, P, S): nieterminale, terminale, produkcje i symbol startowy. U nas N to 11 reguł (16 w BNF), T to 35 typów tokenów i `EOF`, P to reguły z [TrafficLight.g4](../grammar/TrafficLight.g4) (38 produkcji w BNF), a S to `program`. (Rozdział 15.)

**3. Co opisuje wasz język?**
Program sterownika sygnalizacji świetlnej: deklaracje sygnalizatorów z typami, relację kolizji i cykl kroków złożonych z mikroczynności. (Rozdział 1.)

**4. Co to są mikroczynności?**
Przypisania `KIERUNEK: STAN;`, czyli „ustaw ten sygnalizator w ten stan”. Grupuje się je w kroki z czasem trwania. (Rozdział 1.)

**5. Co jest na wyjściu: yes/no czy generowanie kodu?**
Jedno i drugie. Zawsze `VALID: YES` albo `VALID: NO` (kod wyjścia 0 albo 1), a przy YES dodatkowo automat Moore'a w JSON i program sterownik.py. (Rozdziały 23–24.)

**6. Jakiego typu jest wasza gramatyka według Chomsky'ego?**
Reguły parsera to gramatyka bezkontekstowa (typ 2), a reguły leksera to wyrażenia regularne (typ 3). (Rozdział 17.)

**7. Dlaczego „bezkontekstowa”?**
Bo po lewej stronie każdej produkcji stoi pojedynczy nieterminal, który rozwija się zawsze tak samo, niezależnie od otoczenia. (Rozdział 17.)

**8. Czy wasz język naprawdę jest bezkontekstowy?**
Gramatyka tak, ale generowany przez nią język składniowy jest nawet regularny, bo nie ma samozagnieżdżenia. Parser stosujemy, bo potrzebujemy drzewa. Język programów poprawnych semantycznie nie jest natomiast nawet bezkontekstowy. (Rozdziały 22 i 25.)

**9. Jakie automaty rozpoznają wasz język?**
Tokeny rozpoznaje automat skończony, czyli lekser. Składnię rozpoznaje automat ze stosem, czyli parser; jego stosem jest stos wywołań funkcji. (Rozdziały 17 i 19.)

**10. Co robi ANTLR?**
To generator parserów: z pliku .g4 generuje kod leksera, parsera oraz szkielety Visitora i Listenera, u nas w Pythonie. (Rozdział 13.)

**11. Jaki parser generuje ANTLR?**
Parser rekurencyjnie zstępujący z algorytmem ALL(\*). Dla naszej gramatyki wystarcza LL(1), więc ANTLR wygenerował najprostszy kod. (Rozdziały 13 i 20.)

**12. Czy gramatyka jest LL(1)? Jak to pokazać?**
Tak. Zbiory FIRST i FOLLOW dają tabelę LL(1) bez żadnego konfliktu. Potwierdza to też wygenerowany kod: nie ma w nim ani jednego `adaptivePredict`. (Rozdział 18.)

**13. Czy gramatyka jest jednoznaczna?**
Tak, bo jest LL(1), a żadna gramatyka niejednoznaczna nie jest LL(1). Każdy program ma dokładnie jedno drzewo. (Rozdział 18.)

**14. Czy jest lewostronna rekurencja?**
Nie. W gramatyce nie ma w ogóle rekurencji poza powtarzaniem `*`, które w BNF daje rekurencję prawostronną. (Rozdziały 15 i 20.)

**15. Co to jest wyprowadzenie lewostronne?**
Ciąg kroków od symbolu startowego do słowa, w którym zawsze zastępujemy pierwszy od lewej nieterminal. Parser LL buduje właśnie takie wyprowadzenie. (Rozdział 16.)

**16. Co to jest drzewo wyprowadzenia?**
Drzewo, którego korzeniem jest symbol startowy, węzłami wewnętrznymi są nieterminale, a liśćmi terminale. Dzieci każdego węzła to prawa strona użytej produkcji. (Rozdział 12.)

**17. Czym różni się drzewo wyprowadzenia od AST?**
Drzewo wyprowadzenia zawiera wszystkie tokeny, także klamry i średniki. AST zawiera tylko znaczenie: kierunki, kolizje i kroki z czasami. (Rozdział 21.)

**18. Po co `EOF` w regule `program`?**
Żeby parser sprawdził, że **cały** plik jest programem, a nie tylko jego początek. (Rozdział 7.1.)

**19. Dlaczego `krok` nie może być nazwą kierunku?**
Bo słowa kluczowe to tokeny niejawne zdefiniowane przed `ID`, więc przy remisie długości wygrywają. (Rozdział 10.)

**20. Co to jest zasada najdłuższego dopasowania?**
Lekser zawsze bierze najdłuższy kawałek tekstu pasujący do jakiejś reguły. Przykład: `5min` daje `5m` i `in`, a nie błąd „nieznana jednostka”. (Rozdział 10.)

**21. Dlaczego typów stanów i deklaracji nie sprawdza gramatyka?**
Bo to zależności kontekstowe: wzorzec { w c w }, który nie jest bezkontekstowy, oraz typ zapisany w innym miejscu pliku. Robi to analiza semantyczna z tablicą symboli. (Rozdział 22.)

**22. Jakie błędy wykrywa kompilator?**
Leksykalne (np. `10` bez jednostki), składniowe (np. brak średnika) i semantyczne (np. kolizja albo zły typ stanu). (Rozdział 23.)

**23. Co to jest automat Moore'a i skąd się bierze?**
Automat skończony z wyjściem zależnym tylko od stanu. Każdy krok to stan, kolejność kroków to przejścia, a światła w kroku to wyjście. (Rozdział 24.)

**24. Ile automatów jest w projekcie?**
Dwa. Automat skończony w lekserze (narzędzie) i automat Moore'a na wyjściu (produkt). (Rozdział 24.5.)

**25. Co to jest translacja sterowana składnią?**
Tłumaczenie, w którym do każdej reguły gramatyki przypięta jest akcja, a wynik węzła powstaje z wyników dzieci. U nas robią to metody `visitX` w `AstBuilderVisitor`. (Rozdział 21.)

**26. Co to jest tablica symboli i gdzie ją macie?**
Spis zadeklarowanych nazw z ich typami. U nas jest to słownik `directions` w obiekcie `IntersectionNode`. (Rozdział 21.)

---

## 27. Znane rozbieżności do poprawienia

Te rzeczy wyszły podczas testowania przypadków brzegowych. Wykładowca może je sprawdzić, więc warto je poprawić albo przynajmniej o nich wiedzieć:

1. **Unikalność deklaracji nie jest sprawdzana.** [docs/specyfikacja_jezyka.md](specyfikacja_jezyka.md#L128) wymaga unikalnych nazw kierunków, ale kod tego nie sprawdza. Druga deklaracja `P1` po cichu nadpisuje pierwszą ([src/ast_builder.py, linia 35](../src/ast_builder.py#L35)). Przykład: `P1: piesi; P1: pojazdy;` nie daje błędu „podwójna deklaracja”, tylko `P1` staje się pojazdem.
2. **Podwójne przypisanie w kroku przechodzi.** `P1: ZIELONE; P2: CZERWONE; P1: CZERWONE;` w jednym kroku daje `VALID: YES`. Wygrywa ostatnie przypisanie ([src/ast_builder.py, linia 72](../src/ast_builder.py#L72)), więc zapisane `ZIELONE` znika bez ostrzeżenia.
3. **Kolizja kierunku z samym sobą (`P1 <-> P1;`) jest akceptowana**, choć model w [docs/model_automatu.md](model_automatu.md) zakłada zera na przekątnej macierzy kolizji.
4. **Zdarzenia EMERGENCY_STOP i RESET istnieją tylko w dokumentacji.** [docs/model_automatu.md](model_automatu.md#L15) zalicza je do alfabetu wejściowego Σ, ale w kodzie nie występują wcale. Jest tylko przejście po upływie czasu. Na pytanie „pokażcie δ dla EMERGENCY_STOP” nie byłoby odpowiedzi.
5. **Błędy leksykalne są opisywane jako „Błąd składniowy”** ([compiler.py, linia 19](../compiler.py#L19)) i mają typ `SyntaxError`. W teorii to osobny poziom błędów.
6. **Stany „aktywne” dla kolei.** Dokumentacja ([docs/specyfikacja_jezyka.md](specyfikacja_jezyka.md#L145)) uznaje za aktywny tylko `PRZEJAZD_ZAMKNIETY`, a kod także `PRZEJAZD_OSTRZEZENIE` ([src/semantic_validator.py, linia 122](../src/semantic_validator.py#L122)).
7. **Regeneracja parsera nie zadziała od razu.** Instrukcja powołuje się na plik `tools/antlr-4.13.2-complete.jar`, ale nie ma go w repozytorium: wzorzec `tools/*.jar` jest w [.gitignore](../.gitignore). Potrzebna jest też Java, której na tym komputerze nie ma. Skrypty [generate_parser.ps1](../generate_parser.ps1) i [generate_parser.bat](../generate_parser.bat) są tylko dla Windows. Wygenerowane pliki są w repozytorium, więc kompilator działa bez Javy. Jeśli jednak na zajęciach trzeba będzie zmienić gramatykę na żywo, warto mieć przygotowane i plik .jar, i Javę (Dodatek C).

---

## 28. Słowniczek

| Pojęcie | Wyjaśnienie |
|---|---|
| **alfabet (Σ)** | skończony, niepusty zbiór symboli, z których buduje się słowa |
| **ALL(\*)** | algorytm parsowania używany przez ANTLR 4; w razie potrzeby podgląda dowolnie wiele tokenów |
| **analiza leksykalna** | podział tekstu na tokeny; robi ją lekser |
| **analiza semantyczna** | sprawdzanie sensu programu: deklaracji, typów, kolizji, przejść |
| **analiza składniowa** | sprawdzanie budowy programu według gramatyki; robi ją parser |
| **ANTLR** | generator parserów: z gramatyki .g4 generuje kod leksera i parsera |
| **AST** | abstrakcyjne drzewo składniowe; drzewo z samym znaczeniem programu, bez klamer i średników |
| **atrybut syntetyzowany** | wartość węzła drzewa obliczana z wartości jego dzieci |
| **automat Moore'a** | automat skończony z wyjściem zależnym tylko od stanu; model naszego sterownika |
| **automat skończony** | maszyna o skończonej liczbie stanów bez dodatkowej pamięci; rozpoznaje języki regularne |
| **automat ze stosem** | automat skończony z jednym stosem; rozpoznaje języki bezkontekstowe |
| **BNF / EBNF** | sposoby zapisu gramatyki; EBNF ma skróty `*`, `?` i `\|`, a BNF nie |
| **drzewo wyprowadzenia** | drzewo pokazujące, z jakich reguł zbudowano program (ang. *parse tree*) |
| **EOF** | specjalny token „koniec pliku” |
| **FIRST(X)** | zbiór tokenów, od których może zaczynać się X |
| **FOLLOW(X)** | zbiór tokenów, które mogą stać bezpośrednio za X |
| **generator kodu** | część kompilatora, która tworzy program wynikowy |
| **gramatyka bezkontekstowa** | gramatyka typu 2: po lewej stronie każdej produkcji jest jeden nieterminal |
| **gramatyka formalna** | czwórka (N, T, P, S): skończony opis języka |
| **gramatyka regularna** | gramatyka typu 3; równoważna wyrażeniom regularnym i automatom skończonym |
| **hierarchia Chomsky'ego** | podział gramatyk i języków na typy 0–3 |
| **jednoznaczność** | własność gramatyki: każde słowo ma dokładnie jedno drzewo wyprowadzenia |
| **język formalny** | dowolny zbiór słów nad alfabetem, L ⊆ Σ\* |
| **kompilator** | program tłumaczący tekst w jednym języku na inny (u nas: opis skrzyżowania na sterownik) |
| **lekser** | część kompilatora dzieląca tekst na tokeny (ang. *lexer*, *scanner*) |
| **lemat o pompowaniu** | twierdzenie, którym dowodzi się, że jakiś język nie jest regularny albo nie jest bezkontekstowy |
| **Listener** | sposób chodzenia po drzewie: ANTLR sam przechodzi drzewo i woła `enterX`/`exitX` |
| **LL(1)** | klasa gramatyk, dla których parser czytający od lewej i budujący wyprowadzenie lewostronne decyduje na podstawie 1 tokenu |
| **lookahead (podgląd)** | podejrzenie następnego tokenu bez zjadania go |
| **maximal munch** | zasada najdłuższego dopasowania w lekserze |
| **mikroczynność** | w naszym języku: jedno przypisanie `KIERUNEK: STAN;` |
| **nieterminal** | symbol gramatyki, który rozkłada się na inne symbole; u nas reguły parsera |
| **odtwarzanie po błędzie** | zgadywanie przez parser, jak naprawić drobny błąd, żeby czytać dalej (ang. *error recovery*) |
| **parser** | część kompilatora sprawdzająca budowę programu i budująca drzewo |
| **parser rekurencyjnie zstępujący** | parser, w którym każda reguła jest funkcją, a funkcje wywołują się nawzajem od góry w dół |
| **problem przynależności** | pytanie „czy słowo w należy do języka L?” |
| **procedura rozstrzygająca** | program, który dla każdego wejścia kończy pracę i odpowiada tak albo nie (ang. *decider*) |
| **produkcja** | reguła przepisywania „nieterminal → ciąg symboli” |
| **rekurencja lewostronna** | produkcja w rodzaju A → A x; parser zstępujący zapętliłby się na niej |
| **reprezentacja pośrednia (IR)** | forma programu między wejściem a wyjściem kompilatora; u nas automat w JSON |
| **samozagnieżdżenie** | sytuacja, w której nieterminal można wyprowadzić „w środku” samego siebie, A ⇒ … ⇒ αAβ |
| **słowo** | skończony ciąg symboli alfabetu |
| **słowo kluczowe** | zarezerwowane słowo języka, np. `krok`, `cykl`; nie może być nazwą |
| **słowo puste (ε)** | słowo o długości zero |
| **symbol startowy** | nieterminal, od którego zaczyna się wyprowadzenie; u nas `program` |
| **tablica symboli** | spis zadeklarowanych nazw z ich typami; u nas słownik `directions` |
| **terminal** | symbol, który dosłownie występuje w tekście; u nas tokeny |
| **token** | „słowo” programu wycięte przez lekser, np. `'krok'`, `ID(P1)`, `TIME_LITERAL(10s)` |
| **token niejawny** | token, który ANTLR tworzy sam z tekstu w apostrofach w regułach parsera (`T__0` … `T__31`) |
| **translacja sterowana składnią** | tłumaczenie, w którym każda reguła gramatyki ma przypisaną akcję |
| **Visitor** | sposób chodzenia po drzewie, w którym sami decydujemy o kolejności, a metody zwracają wartości |
| **wyprowadzenie** | ciąg zastąpień od symbolu startowego do słowa |
| **wyrażenie regularne** | zapis wzorca tekstu, np. `[0-9]+`; opisuje języki regularne |

---

## 29. Źródła

**Podręcznik:**
- A. V. Aho, M. S. Lam, R. Sethi, J. D. Ullman, *Compilers: Principles, Techniques, and Tools*, wyd. 2 (tzw. Dragon Book; polskie wydanie: *Kompilatory. Reguły, metody i narzędzia*):
  - §4.3.1: dlaczego oddziela się lekser od parsera,
  - §4.3.5: konstrukcje niebezkontekstowe, w tym język { w c w },
  - §4.4.3: gramatyki LL(1).

**ANTLR:**
- T. Parr, S. Harwell, K. Fisher, *Adaptive LL(\*) Parsing: The Power of Dynamic Analysis*, OOPSLA 2014: [strona konferencji](https://2014.splashcon.org/details/oopsla2014/18/Adaptive-LL-Parsing-The-Power-of-Dynamic-Analysis), [pełny tekst](https://unpaywall.org/10.1145%2F2660193.2660202)
- Dokumentacja ANTLR 4:
  - [reguły leksera](https://github.com/antlr/antlr4/blob/master/doc/lexer-rules.md)
  - [budowa gramatyki](https://github.com/antlr/antlr4/blob/master/doc/grammars.md)
  - [predykaty i rozstrzyganie niejednoznaczności leksera](https://github.com/antlr/antlr4/blob/dev/doc/predicates.md)
  - [opcje narzędzia, w tym `-visitor`](https://github.com/antlr/antlr4/blob/master/doc/tool-options.md)

**Hierarchia Chomsky'ego i gramatyki formalne:**
- [MIMUW, wykład 13: hierarchia Chomsky'ego](https://mimuw.edu.pl/~sl/teaching/23_24/JAiO/SLAJDY/slajdy13.pdf)
- [FU Berlin, handout o hierarchii Chomsky'ego](https://www.inf.fu-berlin.de/lehre/WS10/ProSem-ThInf/handout_chomsky.pdf)
- [PW MiNI, teoria automatów i języków formalnych (po polsku)](https://pages.mini.pw.edu.pl/~lucknerm/wp-content/uploads/2021/03/04_HandoutPL_AutomataTheoryFormalLanguages-1.pdf)
- [IITiS PAN, gramatyki formalne (po polsku)](https://www.iitis.pl/~miszczak/files/natcomp/05_gramatyki_formalne.pdf)

**Gramatyki bez samozagnieżdżenia generują języki regularne (Chomsky 1959):**
- [M.-J. Nederhof, praca o aproksymacji regularnej, St Andrews](https://mjn.host.cs.st-andrews.ac.uk/publications/2000d.pdf)
- [arXiv cs/9910022](https://arxiv.org/pdf/cs/9910022)
- [Wikipedia: Context-free grammar](https://en.wikipedia.org/wiki/Context-free_grammar)

**Deklaracja przed użyciem jako konstrukcja niebezkontekstowa:**
- [Uppsala University, handout](https://www.it.uu.se/edu/course/homepage/komp/ht15/handout08.pdf)
- [IIT Kanpur, CS 335: analiza semantyczna](https://www.cse.iitk.ac.in/users/swarnendu/courses/spring2024-cs335/semantic-analysis.pdf)

**LL(1), FIRST i FOLLOW:**
- [Stanford CS143: parsowanie zstępujące](https://web.stanford.edu/class/archive/cs/cs143/cs143.1118/lectures/040_Top_Down_Parsing_2.pdf)
- [Uniwersytet w Oslo, INF5110: parsowanie](https://www.uio.no/studier/emner/matnat/ifi/INF5110/v23/script/04-parsing.pdf)

**Automat Moore'a:**
- [Wikipedia: Moore machine](https://en.wikipedia.org/wiki/Moore_machine)
- [Politechnika Warszawska, materiały o automatach (po polsku)](https://esezam.okno.pw.edu.pl/mod/resource/view.php?id=747)

---

# Dodatki

## Dodatek A. Stos reguł dla każdego tokenu programu Mini

Każdy wiersz to jeden token z rozdziału 10.4 i stos reguł, czyli ścieżka od `program` do reguły, która ten token dopasowała, w chwili jego dopasowania. Najdłuższy stos ma 6 reguł: tak głęboko parser schodzi przy stanach świateł.

| Linia | Token | Stos reguł w chwili dopasowania tokenu (od dołu do góry) |
|---|---|---|
| 1 | `'skrzyzowanie'` | program → intersection |
| 1 | `STRING_LITERAL("Mini")` | program → intersection |
| 1 | `'{'` | program → intersection |
| 2 | `'kierunki'` | program → intersection → directionsSection |
| 2 | `'{'` | program → intersection → directionsSection |
| 3 | `ID(P1)` | program → intersection → directionsSection → directionDef |
| 3 | `':'` | program → intersection → directionsSection → directionDef |
| 3 | `'piesi'` | program → intersection → directionsSection → directionDef → signalType |
| 3 | `';'` | program → intersection → directionsSection → directionDef |
| 4 | `ID(P2)` | program → intersection → directionsSection → directionDef |
| 4 | `':'` | program → intersection → directionsSection → directionDef |
| 4 | `'piesi'` | program → intersection → directionsSection → directionDef → signalType |
| 4 | `';'` | program → intersection → directionsSection → directionDef |
| 5 | `'}'` | program → intersection → directionsSection |
| 6 | `'kolizje'` | program → intersection → collisionsSection |
| 6 | `'{'` | program → intersection → collisionsSection |
| 7 | `ID(P1)` | program → intersection → collisionsSection → collisionDef |
| 7 | `'<->'` | program → intersection → collisionsSection → collisionDef |
| 7 | `ID(P2)` | program → intersection → collisionsSection → collisionDef |
| 7 | `';'` | program → intersection → collisionsSection → collisionDef |
| 8 | `'}'` | program → intersection → collisionsSection |
| 9 | `'cykl'` | program → intersection → cycleSection |
| 9 | `'{'` | program → intersection → cycleSection |
| 10 | `'krok'` | program → intersection → cycleSection → stepDef |
| 10 | `'('` | program → intersection → cycleSection → stepDef |
| 10 | `'czas'` | program → intersection → cycleSection → stepDef |
| 10 | `':'` | program → intersection → cycleSection → stepDef |
| 10 | `TIME_LITERAL(10s)` | program → intersection → cycleSection → stepDef |
| 10 | `')'` | program → intersection → cycleSection → stepDef |
| 10 | `'{'` | program → intersection → cycleSection → stepDef |
| 11 | `ID(P1)` | program → intersection → cycleSection → stepDef → stateAssignment |
| 11 | `':'` | program → intersection → cycleSection → stepDef → stateAssignment |
| 11 | `'ZIELONE'` | program → intersection → cycleSection → stepDef → stateAssignment → lightState |
| 11 | `';'` | program → intersection → cycleSection → stepDef → stateAssignment |
| 12 | `ID(P2)` | program → intersection → cycleSection → stepDef → stateAssignment |
| 12 | `':'` | program → intersection → cycleSection → stepDef → stateAssignment |
| 12 | `'CZERWONE'` | program → intersection → cycleSection → stepDef → stateAssignment → lightState |
| 12 | `';'` | program → intersection → cycleSection → stepDef → stateAssignment |
| 13 | `'}'` | program → intersection → cycleSection → stepDef |
| 14 | `'krok'` | program → intersection → cycleSection → stepDef |
| 14 | `'('` | program → intersection → cycleSection → stepDef |
| 14 | `'czas'` | program → intersection → cycleSection → stepDef |
| 14 | `':'` | program → intersection → cycleSection → stepDef |
| 14 | `TIME_LITERAL(10s)` | program → intersection → cycleSection → stepDef |
| 14 | `')'` | program → intersection → cycleSection → stepDef |
| 14 | `'{'` | program → intersection → cycleSection → stepDef |
| 15 | `ID(P1)` | program → intersection → cycleSection → stepDef → stateAssignment |
| 15 | `':'` | program → intersection → cycleSection → stepDef → stateAssignment |
| 15 | `'CZERWONE'` | program → intersection → cycleSection → stepDef → stateAssignment → lightState |
| 15 | `';'` | program → intersection → cycleSection → stepDef → stateAssignment |
| 16 | `ID(P2)` | program → intersection → cycleSection → stepDef → stateAssignment |
| 16 | `':'` | program → intersection → cycleSection → stepDef → stateAssignment |
| 16 | `'ZIELONE'` | program → intersection → cycleSection → stepDef → stateAssignment → lightState |
| 16 | `';'` | program → intersection → cycleSection → stepDef → stateAssignment |
| 17 | `'}'` | program → intersection → cycleSection → stepDef |
| 18 | `'}'` | program → intersection → cycleSection |
| 19 | `'}'` | program → intersection |
| 20 | `EOF` | program |

## Dodatek B. Pełny plik sterownik.py wygenerowany dla programu Mini

Tak wygląda kompletny program sterownika, który kompilator wygenerował z 19 linii programu Mini. Najważniejsze są w nim tabele `DIRECTIONS` i `STATES`. Reszta to obsługa czasu, kolorów i opcji uruchomienia, taka sama dla każdego skrzyżowania.

```python
#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=============================================================================
KOD DOCELOWY WYGENEROWANY AUTOMATYCZNIE PRZEZ TrafficLightCompiler
Skrzyzowanie: Mini
Liczba stanow automatu Moore'a: 2
Calkowity czas trwania cyklu: 20.0s (20000 ms)
=============================================================================
"""

import sys
import time
import argparse
from datetime import datetime

# Definicja kierunkow i ich typow
DIRECTIONS = {
    "P1": "pedestrians_2color",
    "P2": "pedestrians_2color"
}

# Tabela przejsc deterministycznego automatu skonczonego Moore'a
STATES = [
    {
        "id": 0,
        "duration_ms": 10000,
        "outputs": {
            "P1": "GREEN",
            "P2": "RED"
        },
        "next_state": 1
    },
    {
        "id": 1,
        "duration_ms": 10000,
        "outputs": {
            "P1": "RED",
            "P2": "GREEN"
        },
        "next_state": 0
    }
]

# Kolory ANSI dla konsoli
ANSI_RED = "\033[91m"
ANSI_YELLOW = "\033[93m"
ANSI_GREEN = "\033[92m"
ANSI_CYAN = "\033[96m"
ANSI_RESET = "\033[0m"
ANSI_BOLD = "\033[1m"

def format_signal(sig_val: str) -> str:
    val = sig_val.upper()
    if "ZIELONE" in val or "JAZDA" in val or "OTWARTY" in val or "GREEN" in val or "GO" in val:
        return f"{ANSI_GREEN}{val}{ANSI_RESET}"
    elif "ZOLTE" in val or "UWAGA" in val or "OSTRZEZENIE" in val or "YELLOW" in val or "ATTENTION" in val:
        return f"{ANSI_YELLOW}{val}{ANSI_RESET}"
    elif "CZERWONE" in val or "STOJ" in val or "ZAMKNIETY" in val or "RED" in val or "STOP" in val:
        return f"{ANSI_RED}{val}{ANSI_RESET}"
    return f"{ANSI_CYAN}{val}{ANSI_RESET}"

class TrafficLightController:
    """Sterownik sygnalizacji swietlnej czasu rzeczywistego (Automat Moore'a)."""

    def __init__(self, name: str, directions: dict, states: list, speed: float = 1.0):
        self.name = name
        self.directions = directions
        self.states = states
        self.speed = speed
        self.current_state_idx = 0
        self.cycle_count = 0

    def print_state_banner(self, state: dict, step_num: int, total_steps: int):
        timestamp = datetime.now().strftime("%H:%M:%S.%f")[:-3]
        dur_s = state["duration_ms"] / 1000.0
        scaled_dur_s = dur_s / self.speed

        print(f"\n[{ANSI_BOLD}{timestamp}{ANSI_RESET}] "
              f"Stan {ANSI_CYAN}q{state['id']}{ANSI_RESET} (Krok {step_num}/{total_steps}) | "
              f"Czas: {dur_s:.1f}s (skalowany: {scaled_dur_s:.2f}s) -> Nastepny: q{state['next_state']}")
        print("-" * 75)

        for direction, val in state["outputs"].items():
            dir_type = self.directions.get(direction, "ogolny")
            formatted = format_signal(val)
            print(f"  • {direction:<20} ({dir_type:<18}): {formatted}")

    def run(self, max_cycles: int = None, dry_run: bool = False):
        total_steps = len(self.states)
        if total_steps == 0:
            print("[!] Brak zdefiniowanych stanow w automacie!")
            return

        print(f"{ANSI_BOLD}[*] Uruchamianie sterownika sygnalizacji: {self.name}{ANSI_RESET}")
        print(f"[*] Liczba stanow w cyklu: {total_steps}")
        print(f"[*] Przyspieszenie symulacji: {self.speed}x")
        if dry_run:
            print("[*] Tryb DRY-RUN: wykonanie jednego cyklu kontrolnego bez usypiania.")

        try:
            while True:
                state = self.states[self.current_state_idx]
                step_num = self.current_state_idx + 1

                self.print_state_banner(state, step_num, total_steps)

                if dry_run:
                    self.current_state_idx = state["next_state"]
                    if self.current_state_idx == 0:
                        print("\n[+] Tryb DRY-RUN zakonczony pomyslnie. Cykl jest w 100% spojny.")
                        break
                    continue

                duration_s = (state["duration_ms"] / 1000.0) / self.speed
                time.sleep(duration_s)

                next_idx = state["next_state"]
                if next_idx == 0:
                    self.cycle_count += 1
                    print(f"\n{ANSI_GREEN}=== Ukonczono cykl nr {self.cycle_count} ==={ANSI_RESET}")
                    if max_cycles and self.cycle_count >= max_cycles:
                        print(f"[+] Osiagnieto zadana liczbe cykli ({max_cycles}). Zatrzymanie.")
                        break

                self.current_state_idx = next_idx

        except KeyboardInterrupt:
            print(f"\n{ANSI_YELLOW}[!] Przerwano dzialanie sterownika przez uzytkownika (Ctrl+C).{ANSI_RESET}")

def main():
    parser = argparse.ArgumentParser(description=f"Sterownik sygnalizacji swietlnej dla wezla: {DIRECTIONS.keys()}")
    parser.add_argument("-c", "--cycles", type=int, default=None, help="Maksymalna liczba pelnych cykli do wykonania")
    parser.add_argument("-s", "--speed", type=float, default=1.0, help="Mnoznik predkosci symulacji (np. 2.0 dla 2x szybciej)")
    parser.add_argument("--dry-run", action="store_true", help="Wykonaj jeden szybki przebieg sprawdzajacy bez czekania")

    args = parser.parse_args()

    controller = TrafficLightController(
        name="Mini",
        directions=DIRECTIONS,
        states=STATES,
        speed=args.speed
    )
    controller.run(max_cycles=args.cycles, dry_run=args.dry_run)

if __name__ == "__main__":
    main()
```

## Dodatek C. Polecenia do pokazania na zajęciach

Wszystkie polecenia uruchamia się z głównego katalogu repozytorium. Na macOS i Linuksie najpierw trzeba włączyć środowisko Pythona z biblioteką ANTLR:

```
source .venv/bin/activate
```

Kompilacja z wypisaniem werdyktu i automatu w JSON:

```
python compiler.py examples/rondo_autorskie.traffic -v
```

Kompilacja do programu sterownika, a potem szybki przebieg sterownika bez czekania:

```
python compiler.py examples/rondo_autorskie.traffic -o sterownik.py
python sterownik.py --dry-run
```

Zapis automatu do pliku JSON:

```
python compiler.py examples/rondo_autorskie.traffic --dfa-json automat.json
```

Sprawdzenie kodu wyjścia po kompilacji: 0 to YES, 1 to NO.

```
python compiler.py examples/rondo_autorskie.traffic; echo "kod wyjścia: $?"
```

Uruchomienie testów. W chwili pisania tego dokumentu przechodzi wszystkie 16.

```
python -m unittest discover tests
```

Regeneracja leksera i parsera po zmianie gramatyki. Wymaga Javy (11 lub nowszej) i pliku `tools/antlr-4.13.2-complete.jar`, który trzeba pobrać ze strony ANTLR (rozdział 27, punkt 7):

```
java -jar tools/antlr-4.13.2-complete.jar -Dlanguage=Python3 -visitor -o src/generated grammar/TrafficLight.g4
```
