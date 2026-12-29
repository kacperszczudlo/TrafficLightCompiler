"""Budowa AST z drzewa wyprowadzenia wygenerowanego przez ANTLR."""

from typing import Dict, List, Tuple

from src.generated.TrafficLightVisitor import TrafficLightVisitor
from src.generated.TrafficLightParser import TrafficLightParser
from src.ast_nodes import IntersectionNode, StepNode, parse_duration_to_ms


class AstBuilderVisitor(TrafficLightVisitor):
    """Visitor zamieniający drzewo parsera na AST (`IntersectionNode`).

    Każda metoda `visit*` odpowiada jednej regule gramatyki i zwraca dane
    tej reguły: słownik, listę albo węzeł AST. Cudzysłowy, nawiasy,
    średniki i słowa kluczowe nie trafiają do AST.
    """

    def visitProgram(self, ctx: TrafficLightParser.ProgramContext) -> IntersectionNode:
        """Odwiedza regułę `program`.

        Args:
            ctx: Kontekst reguły `program`.

        Returns:
            Węzeł skrzyżowania.
        """
        return self.visit(ctx.intersection())

    def visitIntersection(self, ctx: TrafficLightParser.IntersectionContext) -> IntersectionNode:
        """Odwiedza regułę `intersection` i buduje korzeń AST.

        Args:
            ctx: Kontekst reguły `intersection`.

        Returns:
            Węzeł skrzyżowania z kierunkami, kolizjami i krokami cyklu.
            Brak sekcji `kolizje` daje pustą listę kolizji.
        """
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

    def visitDirectionsSection(self, ctx: TrafficLightParser.DirectionsSectionContext) -> Dict[str, str]:
        """Odwiedza regułę `directionsSection`.

        Args:
            ctx: Kontekst sekcji `kierunki`.

        Returns:
            Mapa nazwa kierunku -> typ sygnalizatora. Powtórzona nazwa
            nadpisuje wcześniejszą deklarację.
        """
        directions: Dict[str, str] = {}
        for d in ctx.directionDef():
            dir_name, dir_type = self.visit(d)
            directions[dir_name] = dir_type
        return directions

    def visitDirectionDef(self, ctx: TrafficLightParser.DirectionDefContext) -> Tuple[str, str]:
        """Odwiedza regułę `directionDef`, np. `Wlot_Zachod: pojazdy;`.

        Args:
            ctx: Kontekst deklaracji kierunku.

        Returns:
            Para (nazwa kierunku, typ sygnalizatora).
        """
        name = ctx.ID().getText()
        sig_type = ctx.signalType().getText()
        return name, sig_type

    def visitCollisionsSection(self, ctx: TrafficLightParser.CollisionsSectionContext) -> List[Tuple[str, str]]:
        """Odwiedza regułę `collisionsSection`.

        Args:
            ctx: Kontekst sekcji `kolizje`.

        Returns:
            Lista par kolizyjnych w kolejności z pliku.
        """
        collisions: List[Tuple[str, str]] = []
        for c in ctx.collisionDef():
            pair = self.visit(c)
            collisions.append(pair)
        return collisions

    def visitCollisionDef(self, ctx: TrafficLightParser.CollisionDefContext) -> Tuple[str, str]:
        """Odwiedza regułę `collisionDef`, np. `A <-> B;`.

        Args:
            ctx: Kontekst pary kolizyjnej.

        Returns:
            Para nazw kierunków (pierwszy, drugi).
        """
        first = ctx.ID(0).getText()
        second = ctx.ID(1).getText()
        return first, second

    def visitCycleSection(self, ctx: TrafficLightParser.CycleSectionContext) -> List[StepNode]:
        """Odwiedza regułę `cycleSection`.

        Args:
            ctx: Kontekst sekcji `cykl`.

        Returns:
            Lista kroków cyklu w kolejności z pliku.
        """
        steps: List[StepNode] = []
        for s in ctx.stepDef():
            step_node = self.visit(s)
            steps.append(step_node)
        return steps

    def visitStepDef(self, ctx: TrafficLightParser.StepDefContext) -> StepNode:
        """Odwiedza regułę `stepDef`, np. `krok(czas: 25s) { ... }`.

        Args:
            ctx: Kontekst kroku.

        Returns:
            Węzeł kroku z czasem w milisekundach i mapą stanów świateł.
        """
        raw_time = ctx.TIME_LITERAL().getText()
        duration_ms = parse_duration_to_ms(raw_time)
        step = StepNode(
            duration_ms=duration_ms,
            duration_raw=raw_time,
            line=ctx.start.line
        )
        for sa in ctx.stateAssignment():
            dir_id, state = self.visit(sa)
            step.assignments[dir_id] = state
        return step

    def visitStateAssignment(self, ctx: TrafficLightParser.StateAssignmentContext) -> Tuple[str, str]:
        """Odwiedza regułę `stateAssignment` (mikroczynność), np. `A: ZIELONE;`.

        Args:
            ctx: Kontekst przypisania stanu.

        Returns:
            Para (nazwa kierunku, stan światła).
        """
        dir_id = ctx.ID().getText()
        state = ctx.lightState().getText()
        return dir_id, state
