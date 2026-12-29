"""Węzły abstrakcyjnego drzewa składniowego (AST) programu TrafficLight DSL."""

from dataclasses import dataclass, field
from typing import Dict, List, Tuple


def parse_duration_to_ms(duration_str: str) -> int:
    """Zamienia literał czasu na milisekundy.

    Args:
        duration_str: Czas z jednostką ("500ms", "25s", "2m"). Bez jednostki
            wartość jest traktowana jako sekundy.

    Returns:
        Czas w milisekundach, np. "25s" daje 25000.

    Raises:
        TypeError: Gdy `duration_str` nie jest tekstem.
        ValueError: Gdy część liczbowa nie jest liczbą całkowitą.
    """
    if not isinstance(duration_str, str):
        raise TypeError(f"Czas musi być tekstem (str), otrzymano: {type(duration_str).__name__}.")
    duration_str = duration_str.strip()
    if duration_str.endswith("ms"):
        return int(duration_str[:-2])
    elif duration_str.endswith("s"):
        return int(duration_str[:-1]) * 1000
    elif duration_str.endswith("m"):
        return int(duration_str[:-1]) * 60 * 1000
    else:
        return int(duration_str) * 1000


@dataclass
class StepNode:
    """Jeden krok cyklu: czas trwania i stany świateł wszystkich kierunków.

    Attributes:
        duration_ms: Czas trwania kroku w milisekundach.
        duration_raw: Czas w zapisie źródłowym, np. "25s".
        assignments: Mapa nazwa kierunku -> stan światła, np. "ZIELONE".
        line: Numer linii kroku w pliku źródłowym.
    """

    duration_ms: int
    duration_raw: str
    assignments: Dict[str, str] = field(default_factory=dict)
    line: int = 0


@dataclass
class IntersectionNode:
    """Korzeń AST: całe skrzyżowanie.

    Attributes:
        name: Nazwa skrzyżowania z cudzysłowu.
        directions: Mapa nazwa kierunku -> typ sygnalizatora ("pojazdy",
            "piesi", "tramwaje", ...). Pełni rolę tablicy symboli.
        collisions: Pary kierunków, które nie mogą mieć jednocześnie
            sygnału "wolno jechać".
        steps: Kroki cyklu w kolejności wykonania.
        line: Numer linii deklaracji skrzyżowania.
    """

    name: str
    directions: Dict[str, str] = field(default_factory=dict)
    collisions: List[Tuple[str, str]] = field(default_factory=list)
    steps: List[StepNode] = field(default_factory=list)
    line: int = 1
