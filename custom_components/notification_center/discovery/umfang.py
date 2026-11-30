"""Welche Entities die Discovery ueberhaupt anbietet.

Eine groessere Installation hat tausend Entities und mehr. Die meisten davon
will niemand je ueberwachen: Diagnosewerte eines Routers, die Helfer eines
Dashboards, versteckte Hilfsentities einer Integration. In den Einstellungen
der Integration laesst sich deshalb eingrenzen, was die Discovery zeigt --
nach Typ, nach Bereich, einzeln und nach den Kennzeichen, die Home Assistant
selbst vergibt.

Was schon ueberwacht wird, zeigt sie unabhaengig davon immer. Sonst
verschwaende eine Entity mit laufenden Regeln aus der Discovery, sobald man
ihren Bereich ausblendet, und liesse sich dort nicht mehr finden.

Ohne Home-Assistant-Importe: die Pruefung bekommt die wenigen Angaben, die
sie braucht, als einfache Werte.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Umfang:
    """Die Eingrenzung der Discovery, fuer einen Durchlauf festgehalten."""

    domaenen: frozenset[str] = frozenset()
    entities: frozenset[str] = frozenset()
    bereiche: frozenset[str] = frozenset()
    versteckte_auslassen: bool = True
    kategorisierte_auslassen: bool = False

    @classmethod
    def aus(
        cls,
        *,
        domaenen: Iterable[str] = (),
        entities: Iterable[str] = (),
        bereiche: Iterable[str] = (),
        versteckte_auslassen: bool = True,
        kategorisierte_auslassen: bool = False,
    ) -> Umfang:
        return cls(
            frozenset(domaenen),
            frozenset(entities),
            frozenset(bereiche),
            versteckte_auslassen,
            kategorisierte_auslassen,
        )

    @property
    def braucht_bereich(self) -> bool:
        """Ob der Bereich einer Entity nachgesehen werden muss.

        Der Bereich kostet einen Blick ins Geraeteregister. Den spart sich,
        wer keinen Bereich ausgeblendet hat -- also fast jeder.
        """
        return bool(self.bereiche)

    @property
    def grenzt_ein(self) -> bool:
        """Ob ueberhaupt etwas ausgeblendet wird."""
        return bool(
            self.domaenen
            or self.entities
            or self.bereiche
            or self.versteckte_auslassen
            or self.kategorisierte_auslassen
        )

    def zugelassen(
        self,
        *,
        entity_id: str,
        domain: str,
        versteckt: bool = False,
        kategorie: str | None = None,
        bereich: str | None = None,
    ) -> bool:
        """Ob die Discovery eine noch nicht ueberwachte Entity anbietet."""
        if domain in self.domaenen or entity_id in self.entities:
            return False
        if versteckt and self.versteckte_auslassen:
            return False
        if kategorie is not None and self.kategorisierte_auslassen:
            return False
        return not (bereich is not None and bereich in self.bereiche)
