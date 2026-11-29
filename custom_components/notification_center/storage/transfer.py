"""Regeln exportieren und importieren -- fuer den Umzug auf eine andere Anlage.

Reines Domaenenmodul ohne Home Assistant.

Das Format ist ein JSON-Dokument::

    {
      "format": "notification_center.rules",
      "version": 1,
      "exported_at": "2026-11-29T10:00:00Z",
      "integration_version": "1.6.0",
      "rules": [ ...Regeln wie in get_config... ],
      "groups": [ ...Eskalationsgruppen wie in get_config... ]
    }

Exportiert wird im Frontend: nur dort ist auch der noch nicht gespeicherte
Stand des Editors bekannt. Hier steht, was beim Import geschieht -- und das
ist bewusst vorsichtig:

* Jede Regel wird als **neue** Regel angelegt, mit eigener Kennung. Eine
  Kennung aus der Datei koennte auf dieser Anlage eine ganz andere Regel
  meinen; sie zu uebernehmen hiesse, sie still zu ueberschreiben.
* Was es hier inhaltlich schon genau so gibt, wird uebersprungen. Wer
  dieselbe Datei zweimal einliest, bekommt keine doppelten Meldungen.
* Eine Regel, deren Entity -- oder die Entity einer ihrer Bedingungen -- es
  hier nicht gibt, wird uebersprungen und benannt, statt als Regel angelegt
  zu werden, die nie etwas melden kann.
* Die Entity einer Regel wird, falls noetig, mit uebernommen.

Vorher laesst sich alles als Plan ansehen, ohne dass etwas geschieht.
"""

from __future__ import annotations

from collections.abc import Callable, Collection, Iterable, Mapping
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any

from ..rules.models import Rule, RuleGroup, new_id

#: Kennzeichnet eine Datei als Regel-Export dieser Integration.
TRANSFER_FORMAT = "notification_center.rules"

#: Version des Formats. Eine neuere Datei wird abgelehnt statt halb gelesen.
TRANSFER_VERSION = 1

#: Was beim Vergleich zweier Regeln nicht zum Inhalt zaehlt.
_KEIN_INHALT = frozenset({"rule_id", "group_id", "schema_version", "enabled"})


class TransferError(ValueError):
    """Die Datei ist als Ganzes nicht lesbar."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


class ImportStatus(StrEnum):
    NEW = "new"
    DUPLICATE = "duplicate"
    MISSING_ENTITY = "missing_entity"
    INVALID = "invalid"


@dataclass(frozen=True, slots=True)
class ImportItem:
    """Was mit einem Eintrag der Datei geschieht."""

    index: int
    kind: str  # "rule" oder "group"
    status: ImportStatus
    entity_id: str | None = None
    missing: tuple[str, ...] = ()
    error: str | None = None
    rule: Rule | None = None
    group: RuleGroup | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "index": self.index,
            "kind": self.kind,
            "status": str(self.status),
            "entity_id": self.entity_id,
            "missing": list(self.missing),
            "error": self.error,
            "rule": self.rule.to_dict() if self.rule else None,
            "group": self.group.to_dict() if self.group else None,
        }


@dataclass(frozen=True, slots=True)
class ImportPlan:
    """Der ganze Import, bevor er geschieht."""

    items: tuple[ImportItem, ...]
    adopt: tuple[str, ...] = ()
    rules: tuple[Rule, ...] = field(default=())
    groups: tuple[RuleGroup, ...] = field(default=())

    @property
    def rule_count(self) -> int:
        """Wie viele Regeln entstehen, die Stufen von Gruppen eingerechnet."""
        return len(self.rules) + sum(len(gruppe.rules) for gruppe in self.groups)

    def to_dict(self) -> dict[str, Any]:
        zaehler = {str(status): 0 for status in ImportStatus}
        for eintrag in self.items:
            zaehler[str(eintrag.status)] += 1
        return {
            "items": [eintrag.to_dict() for eintrag in self.items],
            "counts": zaehler,
            "adopt": list(self.adopt),
            "rule_count": self.rule_count,
        }


# ---------------------------------------------------------------------------
# Lesen
# ---------------------------------------------------------------------------


def read_document(data: Any) -> tuple[list[Any], list[Any]]:
    """Prueft Kopf und Aufbau einer Datei und liefert Regeln und Gruppen.

    Die Eintraege selbst werden hier noch nicht geprueft -- ein fehlerhafter
    Eintrag soll die uebrigen nicht mitreissen.
    """
    if not isinstance(data, Mapping) or data.get("format") != TRANSFER_FORMAT:
        raise TransferError("format", "Die Datei ist kein Regel-Export des Notification Centers.")

    version = data.get("version")
    if not isinstance(version, int) or isinstance(version, bool) or version < 1:
        raise TransferError("format", "Die Datei nennt keine gueltige Formatversion.")
    if version > TRANSFER_VERSION:
        raise TransferError(
            "version",
            "Die Datei stammt aus einer neueren Version des Notification Centers.",
        )

    regeln = data.get("rules", [])
    gruppen = data.get("groups", [])
    if not isinstance(regeln, list) or not isinstance(gruppen, list):
        raise TransferError("format", "Regeln und Gruppen muessen Listen sein.")
    if not regeln and not gruppen:
        raise TransferError("empty", "Die Datei enthaelt keine Regeln.")
    return regeln, gruppen


# ---------------------------------------------------------------------------
# Planen
# ---------------------------------------------------------------------------


def content_key(rule: Rule) -> tuple[tuple[str, Any], ...]:
    """Der Inhalt einer Regel, ohne Kennung und Schalter.

    Zwei Regeln mit gleichem Schluessel melden dasselbe; die zweite waere
    nur eine doppelte Meldung.
    """
    return _einfrieren({k: v for k, v in rule.to_dict().items() if k not in _KEIN_INHALT})


def _einfrieren(wert: Any) -> Any:
    if isinstance(wert, Mapping):
        return tuple(sorted((k, _einfrieren(v)) for k, v in wert.items()))
    if isinstance(wert, list | tuple):
        return tuple(_einfrieren(v) for v in wert)
    return wert


def _group_key(group: RuleGroup) -> tuple[Any, ...]:
    return (group.entity_id, frozenset(content_key(regel) for regel in group.rules))


def _beteiligte(rule: Rule) -> list[str]:
    """Alle Entities, die eine Regel braucht, die eigene zuerst."""
    kennungen = [rule.entity_id]
    for bedingung in rule.extra_conditions:
        if bedingung.entity_id and bedingung.entity_id not in kennungen:
            kennungen.append(bedingung.entity_id)
    return kennungen


def _als_regel(daten: Any) -> Rule:
    """Eine Regel aus der Datei, mit frischer Kennung und ohne Gruppe."""
    if not isinstance(daten, Mapping):
        raise ValueError("Eintrag ist kein Objekt")
    return Rule.from_dict({**daten, "rule_id": new_id("rule"), "group_id": None, "level": None})


def _als_gruppe(daten: Any) -> RuleGroup:
    """Eine Gruppe aus der Datei, mit frischen Kennungen fuer sie und ihre Stufen."""
    if not isinstance(daten, Mapping):
        raise ValueError("Eintrag ist kein Objekt")
    gruppen_id = new_id("group")
    stufen = daten.get("rules")
    if not isinstance(stufen, list):
        raise ValueError("Gruppe ohne Stufen")
    return RuleGroup.from_dict(
        {
            **daten,
            "group_id": gruppen_id,
            "rules": [
                {**stufe, "rule_id": new_id("rule"), "group_id": gruppen_id}
                for stufe in stufen
                if isinstance(stufe, Mapping)
            ],
        }
    )


def plan_import(
    data: Any,
    *,
    entity_exists: Callable[[str], bool],
    monitored: Collection[str],
    existing_rules: Iterable[Rule],
    existing_groups: Iterable[RuleGroup] = (),
) -> ImportPlan:
    """Legt fest, was ein Import anlegen wuerde -- ohne etwas anzulegen.

    ``entity_exists`` sagt, ob es eine Entity auf dieser Anlage gibt;
    ``monitored`` sind die bereits uebernommenen.
    """
    regeln_roh, gruppen_roh = read_document(data)

    gruppen_vorher = list(existing_groups)
    in_gruppen = {regel.rule_id for gruppe in gruppen_vorher for regel in gruppe.rules}
    vorhanden = {content_key(r) for r in existing_rules if r.rule_id not in in_gruppen}
    gruppen_vorhanden = {_group_key(gruppe) for gruppe in gruppen_vorher}

    eintraege: list[ImportItem] = []
    neue_regeln: list[Rule] = []
    neue_gruppen: list[RuleGroup] = []
    uebernehmen: list[str] = []

    def merke_uebernahme(entity_id: str) -> None:
        if entity_id not in monitored and entity_id not in uebernehmen:
            uebernehmen.append(entity_id)

    for index, roh in enumerate(regeln_roh):
        try:
            regel = _als_regel(roh)
        except (KeyError, TypeError, ValueError) as err:
            eintraege.append(_ungueltig(index, "rule", roh, err))
            continue

        fehlend = tuple(e for e in _beteiligte(regel) if not entity_exists(e))
        schluessel = content_key(regel)
        if fehlend:
            status = ImportStatus.MISSING_ENTITY
        elif schluessel in vorhanden:
            status = ImportStatus.DUPLICATE
        else:
            status = ImportStatus.NEW
            vorhanden.add(schluessel)
            neue_regeln.append(regel)
            merke_uebernahme(regel.entity_id)

        eintraege.append(
            ImportItem(
                index=index,
                kind="rule",
                status=status,
                entity_id=regel.entity_id,
                missing=fehlend,
                rule=regel,
            )
        )

    for index, roh in enumerate(gruppen_roh):
        try:
            gruppe = _als_gruppe(roh)
        except (KeyError, TypeError, ValueError) as err:
            eintraege.append(_ungueltig(index, "group", roh, err))
            continue

        fehlend = () if entity_exists(gruppe.entity_id) else (gruppe.entity_id,)
        schluessel = _group_key(gruppe)
        if fehlend:
            status = ImportStatus.MISSING_ENTITY
        elif schluessel in gruppen_vorhanden:
            status = ImportStatus.DUPLICATE
        else:
            status = ImportStatus.NEW
            gruppen_vorhanden.add(schluessel)
            neue_gruppen.append(gruppe)
            merke_uebernahme(gruppe.entity_id)

        eintraege.append(
            ImportItem(
                index=index,
                kind="group",
                status=status,
                entity_id=gruppe.entity_id,
                missing=fehlend,
                group=gruppe,
            )
        )

    return ImportPlan(
        items=tuple(eintraege),
        adopt=tuple(uebernehmen),
        rules=tuple(neue_regeln),
        groups=tuple(neue_gruppen),
    )


def _ungueltig(index: int, art: str, roh: Any, err: Exception) -> ImportItem:
    entity_id = roh.get("entity_id") if isinstance(roh, Mapping) else None
    meldung = f"Feld fehlt: {err.args[0]}" if isinstance(err, KeyError) else str(err)
    return ImportItem(
        index=index,
        kind=art,
        status=ImportStatus.INVALID,
        entity_id=entity_id if isinstance(entity_id, str) else None,
        error=meldung,
    )
