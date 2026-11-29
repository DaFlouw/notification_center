"""Regel-Import: was angelegt wird, was nicht, und warum."""

from __future__ import annotations

import pytest

from custom_components.notification_center.rules.models import (
    Condition,
    ConditionKind,
    NumericOperator,
    Rule,
    RuleGroup,
)
from custom_components.notification_center.storage.transfer import (
    TRANSFER_FORMAT,
    TRANSFER_VERSION,
    ImportStatus,
    TransferError,
    content_key,
    plan_import,
    read_document,
)

FENSTER = "binary_sensor.kueche_fenster"
HEIZUNG = "climate.kueche"
KELLER = "sensor.keller_feuchte"

AUF_DIESER_ANLAGE = {FENSTER, HEIZUNG, KELLER}


def fensterregel(**felder) -> Rule:
    werte = {
        "rule_id": "rule_fenster",
        "entity_id": FENSTER,
        "kind": ConditionKind.STATE_IS,
        "states": ("on",),
        "duration_seconds": 900,
        "message_template": "{name} steht offen",
    }
    werte.update(felder)
    return Rule(**werte)


def feuchtegruppe() -> RuleGroup:
    return RuleGroup(
        group_id="group_feuchte",
        entity_id=KELLER,
        name="Feuchte",
        rules=(
            Rule(
                rule_id="rule_s1",
                entity_id=KELLER,
                kind=ConditionKind.NUMERIC,
                operator=NumericOperator.GT,
                threshold=60,
                group_id="group_feuchte",
                level=1,
            ),
            Rule(
                rule_id="rule_s2",
                entity_id=KELLER,
                kind=ConditionKind.NUMERIC,
                operator=NumericOperator.GT,
                threshold=70,
                group_id="group_feuchte",
                level=2,
            ),
        ),
    )


def dokument(rules=(), groups=(), **kopf) -> dict:
    return {
        "format": TRANSFER_FORMAT,
        "version": TRANSFER_VERSION,
        "rules": [regel.to_dict() for regel in rules],
        "groups": [gruppe.to_dict() for gruppe in groups],
        **kopf,
    }


def plane(daten, *, monitored=(), existing_rules=(), existing_groups=(), gibt=AUF_DIESER_ANLAGE):
    return plan_import(
        daten,
        entity_exists=lambda kennung: kennung in gibt,
        monitored=set(monitored),
        existing_rules=list(existing_rules),
        existing_groups=list(existing_groups),
    )


# -- Kopf der Datei -----------------------------------------------------------


@pytest.mark.parametrize(
    ("daten", "code"),
    [
        ([], "format"),
        ({"format": "etwas_anderes", "version": 1, "rules": [{}]}, "format"),
        ({"format": TRANSFER_FORMAT, "rules": [{}]}, "format"),
        ({"format": TRANSFER_FORMAT, "version": True, "rules": [{}]}, "format"),
        ({"format": TRANSFER_FORMAT, "version": TRANSFER_VERSION + 1, "rules": [{}]}, "version"),
        ({"format": TRANSFER_FORMAT, "version": 1, "rules": {}}, "format"),
        ({"format": TRANSFER_FORMAT, "version": 1, "rules": [], "groups": []}, "empty"),
    ],
)
def test_eine_unlesbare_datei_wird_als_ganzes_abgelehnt(daten, code) -> None:
    with pytest.raises(TransferError) as fehler:
        read_document(daten)
    assert fehler.value.code == code


def test_gruppen_duerfen_fehlen() -> None:
    regeln, gruppen = read_document({"format": TRANSFER_FORMAT, "version": 1, "rules": [{}]})
    assert regeln == [{}]
    assert gruppen == []


# -- Regeln --------------------------------------------------------------------


def test_eine_neue_regel_bekommt_eine_eigene_kennung() -> None:
    """Die Kennung aus der Datei koennte hier eine andere Regel meinen."""
    plan = plane(dokument([fensterregel()]), monitored={FENSTER})

    assert [e.status for e in plan.items] == [ImportStatus.NEW]
    assert len(plan.rules) == 1
    assert plan.rules[0].rule_id != "rule_fenster"
    assert content_key(plan.rules[0]) == content_key(fensterregel())


def test_die_entity_einer_neuen_regel_wird_mit_uebernommen() -> None:
    plan = plane(dokument([fensterregel()]), monitored=set())
    assert plan.adopt == (FENSTER,)


def test_eine_schon_vorhandene_regel_wird_uebersprungen() -> None:
    """Dieselbe Datei zweimal eingelesen ergibt keine doppelten Meldungen."""
    vorhanden = fensterregel(rule_id="rule_hier", enabled=False)
    plan = plane(dokument([fensterregel()]), monitored={FENSTER}, existing_rules=[vorhanden])

    assert [e.status for e in plan.items] == [ImportStatus.DUPLICATE]
    assert plan.rules == ()
    assert plan.rule_count == 0


def test_eine_doppelte_regel_in_der_datei_entsteht_nur_einmal() -> None:
    plan = plane(dokument([fensterregel(), fensterregel(rule_id="rule_zwei")]), monitored={FENSTER})
    assert [e.status for e in plan.items] == [ImportStatus.NEW, ImportStatus.DUPLICATE]


def test_eine_abweichende_regel_ist_keine_doppelte() -> None:
    vorhanden = fensterregel(rule_id="rule_hier", duration_seconds=300)
    plan = plane(dokument([fensterregel()]), monitored={FENSTER}, existing_rules=[vorhanden])
    assert [e.status for e in plan.items] == [ImportStatus.NEW]


def test_eine_regel_ohne_ihre_entity_wird_uebersprungen_und_benannt() -> None:
    plan = plane(dokument([fensterregel()]), gibt={HEIZUNG})

    eintrag = plan.items[0]
    assert eintrag.status is ImportStatus.MISSING_ENTITY
    assert eintrag.missing == (FENSTER,)
    assert plan.rules == ()
    assert plan.adopt == ()


def test_auch_die_entity_einer_bedingung_muss_es_geben() -> None:
    regel = fensterregel(
        extra_conditions=(
            Condition(kind=ConditionKind.STATE_IS, entity_id=HEIZUNG, states=("heat",)),
        )
    )
    plan = plane(dokument([regel]), gibt={FENSTER})

    assert plan.items[0].status is ImportStatus.MISSING_ENTITY
    assert plan.items[0].missing == (HEIZUNG,)


def test_die_entity_einer_bedingung_wird_nicht_uebernommen() -> None:
    """Wie beim Anlegen von Hand: nur die Entity der Regel muss ueberwacht sein."""
    regel = fensterregel(
        extra_conditions=(
            Condition(kind=ConditionKind.STATE_IS, entity_id=HEIZUNG, states=("heat",)),
        )
    )
    plan = plane(dokument([regel]), monitored=set())
    assert plan.adopt == (FENSTER,)


def test_ein_fehlerhafter_eintrag_reisst_die_uebrigen_nicht_mit() -> None:
    daten = dokument([fensterregel()])
    daten["rules"].insert(0, {"entity_id": FENSTER, "kind": "gibt_es_nicht"})
    daten["rules"].insert(1, "kein Objekt")
    daten["rules"].insert(2, {"kind": "state_is"})

    plan = plane(daten, monitored={FENSTER})

    assert [e.status for e in plan.items] == [
        ImportStatus.INVALID,
        ImportStatus.INVALID,
        ImportStatus.INVALID,
        ImportStatus.NEW,
    ]
    assert plan.items[0].entity_id == FENSTER
    assert plan.items[2].error == "Feld fehlt: entity_id"
    assert len(plan.rules) == 1


def test_eine_einzelne_stufe_einer_gruppe_kommt_als_eigene_regel() -> None:
    """Wird eine Stufe ohne ihre Gruppe exportiert, bleibt sie eine gueltige Regel."""
    stufe = feuchtegruppe().rules[0]
    plan = plane(dokument([stufe]), monitored={KELLER})

    assert plan.items[0].status is ImportStatus.NEW
    assert plan.rules[0].group_id is None
    assert plan.rules[0].level is None


# -- Gruppen -------------------------------------------------------------------


def test_eine_gruppe_kommt_mit_frischen_kennungen() -> None:
    plan = plane(dokument(groups=[feuchtegruppe()]), monitored=set())

    assert [e.status for e in plan.items] == [ImportStatus.NEW]
    gruppe = plan.groups[0]
    assert gruppe.group_id != "group_feuchte"
    assert {regel.group_id for regel in gruppe.rules} == {gruppe.group_id}
    assert not {regel.rule_id for regel in gruppe.rules} & {"rule_s1", "rule_s2"}
    assert plan.adopt == (KELLER,)
    assert plan.rule_count == 2


def test_eine_schon_vorhandene_gruppe_wird_uebersprungen() -> None:
    plan = plane(
        dokument(groups=[feuchtegruppe()]), monitored={KELLER}, existing_groups=[feuchtegruppe()]
    )
    assert [e.status for e in plan.items] == [ImportStatus.DUPLICATE]


def test_eine_gruppe_ist_keine_doppelte_einzelregel() -> None:
    """Die Stufen einer vorhandenen Gruppe zaehlen nicht als Einzelregeln."""
    stufe = feuchtegruppe().rules[0]
    plan = plane(
        dokument([stufe]),
        monitored={KELLER},
        existing_rules=list(feuchtegruppe().rules),
        existing_groups=[feuchtegruppe()],
    )
    assert plan.items[0].status is ImportStatus.NEW


def test_eine_unstimmige_gruppe_ist_ungueltig() -> None:
    daten = dokument(groups=[feuchtegruppe()])
    daten["groups"][0]["rules"][1]["threshold"] = 50  # hoehere Stufe, kleinere Schwelle
    plan = plane(daten, monitored={KELLER})
    assert plan.items[0].status is ImportStatus.INVALID


def test_der_plan_zaehlt_je_ausgang() -> None:
    daten = dokument([fensterregel(), fensterregel(rule_id="b")], groups=[feuchtegruppe()])
    daten["rules"].append({"kind": "state_is"})
    zusammenfassung = plane(daten, monitored=set(), gibt={FENSTER}).to_dict()

    assert zusammenfassung["counts"] == {
        "new": 1,
        "duplicate": 1,
        "missing_entity": 1,
        "invalid": 1,
    }
    assert zusammenfassung["rule_count"] == 1
    assert zusammenfassung["adopt"] == [FENSTER]
    assert zusammenfassung["items"][0]["rule"]["entity_id"] == FENSTER
