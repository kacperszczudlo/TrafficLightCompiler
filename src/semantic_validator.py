"""Weryfikacja semantyczna programu: deklaracje, typy, czasy, kolizje i fazy."""

from typing import Dict, List, Set, Tuple

from src.ast_nodes import IntersectionNode


class SemanticError(Exception):
    """Bazowy błąd semantyczny. Nazwa klasy trafia do pola `error_type` wyniku kompilacji."""


class UndeclaredDirectionError(SemanticError):
    """Kierunek użyty w `kolizje` lub `cykl` nie został zadeklarowany w `kierunki`."""


class IncompleteStepDefinitionError(SemanticError):
    """Krok cyklu nie ustawia stanu każdego zadeklarowanego kierunku."""


class InvalidLightStateForTypeException(SemanticError):
    """Stan światła nie pasuje do typu sygnalizatora, np. TRAM_JAZDA dla pieszych."""


class CollisionConflictException(SemanticError):
    """Dwa kolidujące kierunki mają w jednym kroku sygnał "wolno jechać"."""


class InvalidPhaseTransitionError(SemanticError):
    """Niedozwolone bezpośrednie przejście między fazami, np. ZIELONE -> CZERWONE."""


class InvalidTimeDurationError(SemanticError):
    """Czas kroku jest niedodatni albo krótszy niż wymagane minimum dla ZOLTE."""


class CycleTooShortError(SemanticError):
    """Cykl ma mniej niż 2 kroki."""


class SemanticValidator:
    """Sprawdza reguły, których nie da się wyrazić gramatyką bezkontekstową.

    Attributes:
        ALLOWED_STATES_BY_TYPE: Dozwolone stany świateł dla każdego typu
            sygnalizatora.
    """

    ALLOWED_STATES_BY_TYPE: Dict[str, Set[str]] = {
        "pojazdy": {
            "CZERWONE", "CZERWONE_ZOLTE", "ZIELONE", "ZOLTE", "ZOLTE_MIGAJACE", "WYLACZONE"
        },
        "samochody": {
            "CZERWONE", "CZERWONE_ZOLTE", "ZIELONE", "ZOLTE", "ZOLTE_MIGAJACE", "WYLACZONE"
        },
        "rowery": {
            "CZERWONE", "CZERWONE_ZOLTE", "ZIELONE", "ZOLTE", "ZOLTE_MIGAJACE", "WYLACZONE"
        },
        "piesi": {
            "CZERWONE", "ZIELONE", "ZIELONE_MIGAJACE", "WYLACZONE"
        },
        "tramwaje": {
            "TRAM_STOJ", "TRAM_JAZDA", "TRAM_UWAGA", "WYLACZONE"
        },
        "kolej": {
            "PRZEJAZD_OTWARTY", "PRZEJAZD_OSTRZEZENIE", "PRZEJAZD_ZAMKNIETY", "WYLACZONE"
        }
    }

    def validate(self, node: IntersectionNode) -> None:
        """Uruchamia wszystkie sprawdzenia i zatrzymuje się na pierwszym błędzie.

        Kolejność: kierunki, kolizje, struktura cyklu, kompletność kroków,
        stany świateł, bezkolizyjność, przejścia faz.

        Args:
            node: Węzeł skrzyżowania zbudowany z AST.

        Raises:
            SemanticError: Brak zadeklarowanych kierunków.
            UndeclaredDirectionError: Użyto niezadeklarowanego kierunku.
            CycleTooShortError: Cykl ma mniej niż 2 kroki.
            InvalidTimeDurationError: Czas kroku jest niedodatni albo ZOLTE trwa krócej niż 2 s.
            IncompleteStepDefinitionError: Krok pomija któryś kierunek.
            InvalidLightStateForTypeException: Stan niezgodny z typem sygnalizatora.
            CollisionConflictException: Kolidujące kierunki mają jednocześnie "wolno jechać".
            InvalidPhaseTransitionError: Niedozwolone bezpośrednie przejście faz.
        """
        self._validate_directions(node)
        self._validate_collisions(node)
        self._validate_cycle_structure(node)
        self._validate_step_completeness(node)
        self._validate_light_states(node)
        self._validate_collision_safety(node)
        self._validate_transitions(node)

    def _validate_directions(self, node: IntersectionNode) -> None:
        """Sprawdza, że zadeklarowano co najmniej jeden kierunek.

        Args:
            node: Węzeł skrzyżowania.

        Raises:
            SemanticError: Gdy sekcja `kierunki` jest pusta.
        """
        if not node.directions:
            raise SemanticError(f"Skrzyżowanie '{node.name}' nie zawiera żadnych zadeklarowanych kierunków.")

    def _validate_collisions(self, node: IntersectionNode) -> None:
        """Sprawdza, że obie strony każdej pary kolizji są zadeklarowane.

        Args:
            node: Węzeł skrzyżowania.

        Raises:
            UndeclaredDirectionError: Gdy kierunek z pary nie występuje w `kierunki`.
        """
        declared = set(node.directions.keys())
        for u, v in node.collisions:
            if u not in declared:
                raise UndeclaredDirectionError(
                    f"Kierunek '{u}' w sekcji kolizji nie został zadeklarowany w sekcji kierunki."
                )
            if v not in declared:
                raise UndeclaredDirectionError(
                    f"Kierunek '{v}' w sekcji kolizji nie został zadeklarowany w sekcji kierunki."
                )

    def _validate_cycle_structure(self, node: IntersectionNode) -> None:
        """Sprawdza długość cyklu i dodatnie czasy kroków.

        Args:
            node: Węzeł skrzyżowania.

        Raises:
            CycleTooShortError: Gdy cykl ma mniej niż 2 kroki.
            InvalidTimeDurationError: Gdy czas któregoś kroku jest równy 0.
        """
        if len(node.steps) < 2:
            raise CycleTooShortError(
                f"Cykl musi zawierać co najmniej 2 kroki (znaleziono: {len(node.steps)})."
            )
        for idx, step in enumerate(node.steps, start=1):
            if step.duration_ms <= 0:
                raise InvalidTimeDurationError(
                    f"Krok {idx} (linia {step.line}): czas trwania musi być większy od zera (podano: '{step.duration_raw}')."
                )

    def _validate_step_completeness(self, node: IntersectionNode) -> None:
        """Sprawdza, że każdy krok ustawia stan wszystkich i tylko zadeklarowanych kierunków.

        Args:
            node: Węzeł skrzyżowania.

        Raises:
            UndeclaredDirectionError: Gdy krok używa niezadeklarowanego kierunku.
            IncompleteStepDefinitionError: Gdy krok pomija zadeklarowany kierunek.
        """
        declared = set(node.directions.keys())
        for idx, step in enumerate(node.steps, start=1):
            assigned = set(step.assignments.keys())
            undeclared = assigned - declared
            if undeclared:
                raise UndeclaredDirectionError(
                    f"Krok {idx} (linia {step.line}): użyto niezadeklarowanych kierunków: {undeclared}."
                )
            missing = declared - assigned
            if missing:
                raise IncompleteStepDefinitionError(
                    f"Krok {idx} (linia {step.line}): nie zdefiniowano stanu dla kierunków: {missing}."
                )

    def _validate_light_states(self, node: IntersectionNode) -> None:
        """Sprawdza zgodność stanu światła z typem sygnalizatora.

        Args:
            node: Węzeł skrzyżowania. Zakłada, że kroki są kompletne.

        Raises:
            InvalidLightStateForTypeException: Gdy stan nie należy do
                `ALLOWED_STATES_BY_TYPE` dla typu kierunku.
        """
        for idx, step in enumerate(node.steps, start=1):
            for dir_id, state in step.assignments.items():
                sig_type = node.directions[dir_id]
                allowed = self.ALLOWED_STATES_BY_TYPE.get(sig_type)
                if allowed is None or state not in allowed:
                    raise InvalidLightStateForTypeException(
                        f"Krok {idx} (linia {step.line}): niedozwolony stan '{state}' dla sygnalizatora typu '{sig_type}' na kierunku '{dir_id}'. "
                        f"Dozwolone stany: {sorted(allowed) if allowed else 'brak'}."
                    )

    def _is_active_go_state(self, sig_type: str, state: str) -> bool:
        """Sprawdza, czy stan oznacza sygnał "wolno jechać".

        Args:
            sig_type: Typ sygnalizatora, np. "pojazdy" albo "tramwaje".
            state: Stan światła, np. "ZIELONE".

        Returns:
            True dla ZIELONE i CZERWONE_ZOLTE (pojazdy, rowery), ZIELONE i
            ZIELONE_MIGAJACE (piesi), TRAM_JAZDA (tramwaje) oraz
            PRZEJAZD_ZAMKNIETY i PRZEJAZD_OSTRZEZENIE (kolej). Dla nieznanego
            typu zwraca False.
        """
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
        """Sprawdza, że w żadnym kroku dwa kolidujące kierunki nie mają "wolno jechać".

        Relacja `A <-> B` jest symetryczna.

        Args:
            node: Węzeł skrzyżowania. Zakłada, że kroki są kompletne i
                mają dozwolone stany.

        Raises:
            CollisionConflictException: Przy pierwszej znalezionej parze
                konfliktowej, z numerem kroku i linii.
        """
        conflict_pairs: Set[Tuple[str, str]] = set()
        for u, v in node.collisions:
            conflict_pairs.add((u, v))
            conflict_pairs.add((v, u))

        for idx, step in enumerate(node.steps, start=1):
            active_directions: List[str] = [
                d for d, s in step.assignments.items()
                if self._is_active_go_state(node.directions[d], s)
            ]
            for i in range(len(active_directions)):
                for j in range(i + 1, len(active_directions)):
                    d1 = active_directions[i]
                    d2 = active_directions[j]
                    if (d1, d2) in conflict_pairs:
                        raise CollisionConflictException(
                            f"Krok {idx} (linia {step.line}): wykryto konflikt kolizyjny! "
                            f"Kierunki '{d1}' ({step.assignments[d1]}) i '{d2}' ({step.assignments[d2]}) "
                            f"mają jednocześnie sygnał zezwalający na ruch pomimo zadeklarowanej kolizji."
                        )

    def _validate_transitions(self, node: IntersectionNode) -> None:
        """Sprawdza bezpieczne przejścia faz, także z ostatniego kroku do pierwszego.

        Reguły:
            - pojazdy, samochody, rowery: ZIELONE -> CZERWONE wymaga
              pośredniego ZOLTE trwającego co najmniej 2000 ms,
            - pojazdy, samochody, rowery: CZERWONE -> ZIELONE wymaga
              pośredniego CZERWONE_ZOLTE,
            - tramwaje: TRAM_JAZDA -> TRAM_STOJ wymaga pośredniego TRAM_UWAGA,
            - kolej: PRZEJAZD_OTWARTY -> PRZEJAZD_ZAMKNIETY wymaga
              pośredniego PRZEJAZD_OSTRZEZENIE.

        Args:
            node: Węzeł skrzyżowania. Zakłada, że kroki są kompletne.

        Raises:
            InvalidPhaseTransitionError: Gdy faza jest pominięta.
            InvalidTimeDurationError: Gdy ZOLTE trwa krócej niż 2 s.
        """
        steps = node.steps
        n = len(steps)
        for i in range(n):
            curr_step = steps[i]
            next_step = steps[(i + 1) % n]

            for dir_id, dir_type in node.directions.items():
                curr_st = curr_step.assignments[dir_id]
                next_st = next_step.assignments[dir_id]

                if dir_type in ("pojazdy", "samochody", "rowery"):
                    if curr_st == "ZIELONE" and next_st == "CZERWONE":
                        raise InvalidPhaseTransitionError(
                            f"Niedozwolone bezpośrednie przejście ZIELONE -> CZERWONE na kierunku '{dir_id}' "
                            f"pomiędzy krokiem {i+1} a krokiem {(i+1)%n + 1}. Wymagana faza ZOLTE."
                        )

                    if curr_st == "CZERWONE" and next_st == "ZIELONE":
                        raise InvalidPhaseTransitionError(
                            f"Niedozwolone bezpośrednie przejście CZERWONE -> ZIELONE na kierunku '{dir_id}' "
                            f"pomiędzy krokiem {i+1} a krokiem {(i+1)%n + 1}. Wymagana faza CZERWONE_ZOLTE."
                        )

                    if curr_st == "ZOLTE" and curr_step.duration_ms < 2000:
                        raise InvalidTimeDurationError(
                            f"Krok {i+1} (linia {curr_step.line}): faza ZOLTE dla '{dir_id}' trwa {curr_step.duration_raw}, "
                            f"podczas gdy wymagane minimum bezpieczeństwa to 2s."
                        )

                elif dir_type == "tramwaje":
                    if curr_st == "TRAM_JAZDA" and next_st == "TRAM_STOJ":
                        raise InvalidPhaseTransitionError(
                            f"Niedozwolone bezpośrednie przejście TRAM_JAZDA -> TRAM_STOJ na kierunku tramwajowym '{dir_id}' "
                            f"pomiędzy krokiem {i+1} a krokiem {(i+1)%n + 1}. Wymagana faza ostrzegawcza TRAM_UWAGA."
                        )

                elif dir_type == "kolej":
                    if curr_st == "PRZEJAZD_OTWARTY" and next_st == "PRZEJAZD_ZAMKNIETY":
                        raise InvalidPhaseTransitionError(
                            f"Niedozwolone bezpośrednie przejście PRZEJAZD_OTWARTY -> PRZEJAZD_ZAMKNIETY na kierunku kolejowym '{dir_id}' "
                            f"pomiędzy krokiem {i+1} a krokiem {(i+1)%n + 1}. Wymagana faza ostrzegawcza PRZEJAZD_OSTRZEZENIE."
                        )
