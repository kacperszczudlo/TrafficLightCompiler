"""Generator automatu Moore'a (reprezentacji pośredniej IR) z AST."""

import json
from typing import Any, Dict, List

from src.ast_nodes import IntersectionNode

STATE_MAP: Dict[str, str] = {
    "CZERWONE": "RED",
    "CZERWONE_ZOLTE": "RED_YELLOW",
    "ZIELONE": "GREEN",
    "ZOLTE": "YELLOW",
    "ZOLTE_MIGAJACE": "YELLOW_FLASHING",
    "ZIELONE_MIGAJACE": "GREEN_FLASHING",
    "WYLACZONE": "OFF",
    "TRAM_STOJ": "TRAM_STOP",
    "TRAM_JAZDA": "TRAM_GO",
    "TRAM_UWAGA": "TRAM_ATTENTION",
    "PRZEJAZD_OTWARTY": "CROSSING_OPEN",
    "PRZEJAZD_OSTRZEZENIE": "CROSSING_WARNING",
    "PRZEJAZD_ZAMKNIETY": "CROSSING_CLOSED"
}
"""Polskie nazwy stanów świateł z języka -> angielskie nazwy w IR JSON."""

TYPE_MAP: Dict[str, str] = {
    "pojazdy": "vehicles_3color",
    "samochody": "vehicles_3color",
    "piesi": "pedestrians_2color",
    "tramwaje": "tram_stk",
    "kolej": "railway_crossing",
    "rowery": "bicycles_3color"
}
"""Typy sygnalizatorów z języka -> identyfikatory typów w IR JSON."""


class DfaGenerator:
    """Zamienia AST w deterministyczny automat skończony Moore'a."""

    @staticmethod
    def generate(node: IntersectionNode) -> Dict[str, Any]:
        """Buduje automat: krok cyklu to stan, a następny stan to `(i + 1) % n`.

        Args:
            node: Węzeł skrzyżowania z co najmniej jednym krokiem cyklu.
                Wynik nie wymaga wcześniejszej walidacji semantycznej.

        Returns:
            Słownik z kluczami `name`, `directions` (typy po angielsku)
            i `states`. Każdy stan ma `id`, `duration_ms`, `outputs`
            (stany świateł po angielsku) i `next_state`.

        Raises:
            TypeError: Gdy `node` nie jest `IntersectionNode`.
            ZeroDivisionError: Gdy skrzyżowanie nie ma żadnego kroku cyklu.
        """
        if not isinstance(node, IntersectionNode):
            raise TypeError(f"Oczekiwano IntersectionNode, otrzymano: {type(node).__name__}.")
        directions_output = {
            d: TYPE_MAP.get(t, t) for d, t in node.directions.items()
        }

        states_output: List[Dict[str, Any]] = []
        n = len(node.steps)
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

        return {
            "name": node.name,
            "directions": directions_output,
            "states": states_output
        }

    @staticmethod
    def to_json(node: IntersectionNode, indent: int = 2) -> str:
        """Zwraca automat jako tekst JSON.

        Args:
            node: Węzeł skrzyżowania.
            indent: Szerokość wcięcia w JSON.

        Returns:
            Tekst JSON z polskimi znakami zapisanymi wprost.
        """
        data = DfaGenerator.generate(node)
        return json.dumps(data, indent=indent, ensure_ascii=False)
