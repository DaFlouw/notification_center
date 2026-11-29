"""Regel-Import ueber die WebSocket-API, gegen eine laufende Testinstanz."""

from __future__ import annotations

import pytest
from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.notification_center.const import DOMAIN
from custom_components.notification_center.coordinator import NotificationCenterRuntime
from custom_components.notification_center.storage.transfer import (
    TRANSFER_FORMAT,
    TRANSFER_VERSION,
)

FENSTER = "binary_sensor.kueche_fenster"
FEUCHTE = "sensor.keller_feuchte"


@pytest.fixture
async def runtime(hass: HomeAssistant, config_entry: MockConfigEntry) -> NotificationCenterRuntime:
    hass.states.async_set(FENSTER, "on", {"device_class": "window", "friendly_name": "Fenster"})
    hass.states.async_set(FEUCHTE, "55", {"unit_of_measurement": "%", "friendly_name": "Feuchte"})
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    await hass.async_block_till_done()
    return config_entry.runtime_data


async def sende(client, typ: str, **daten):
    await client.send_json_auto_id({"type": f"{DOMAIN}/{typ}", **daten})
    return await client.receive_json()


def fensterregel(**felder) -> dict:
    return {
        "rule_id": "rule_von_anderswo",
        "entity_id": FENSTER,
        "kind": "state_is",
        "type": "warning",
        "states": ["on"],
        "message_template": "{name} offen",
        **felder,
    }


def feuchtegruppe() -> dict:
    stufe = {"entity_id": FEUCHTE, "kind": "numeric", "operator": "gt", "group_id": "g_alt"}
    return {
        "group_id": "g_alt",
        "entity_id": FEUCHTE,
        "name": "Feuchte Keller",
        "rules": [
            {**stufe, "rule_id": "r1", "threshold": 60, "level": 1, "type": "warning"},
            {**stufe, "rule_id": "r2", "threshold": 70, "level": 2, "type": "alarm"},
        ],
    }


def dokument(rules=(), groups=()) -> dict:
    return {
        "format": TRANSFER_FORMAT,
        "version": TRANSFER_VERSION,
        "exported_at": "2026-11-29T10:00:00Z",
        "integration_version": "1.6.0",
        "rules": list(rules),
        "groups": list(groups),
    }


async def test_ohne_ausdrueckliche_anweisung_geschieht_nichts(
    hass: HomeAssistant, runtime, hass_ws_client
) -> None:
    client = await hass_ws_client(hass)
    antwort = await sende(client, "import_rules", document=dokument([fensterregel()]))

    assert antwort["success"] is True
    ergebnis = antwort["result"]
    assert ergebnis["applied"] is False
    assert ergebnis["counts"]["new"] == 1
    assert ergebnis["adopt"] == [FENSTER]
    assert runtime.config.rules == {}
    assert FENSTER not in runtime.config.entities


async def test_der_import_legt_entity_und_regel_an_und_meldet_sofort(
    hass: HomeAssistant, runtime, hass_ws_client
) -> None:
    """Das Fenster steht schon offen: die importierte Regel meldet gleich."""
    client = await hass_ws_client(hass)
    antwort = await sende(
        client, "import_rules", document=dokument([fensterregel()]), dry_run=False
    )
    await hass.async_block_till_done()

    assert antwort["result"]["applied"] is True
    assert FENSTER in runtime.config.entities
    (regel,) = runtime.config.rules.values()
    assert regel.rule_id != "rule_von_anderswo"
    assert regel.message_template == "{name} offen"

    aktiv = await sende(client, "get_active")
    assert [e["rule_id"] for e in aktiv["result"]["active"]] == [regel.rule_id]


async def test_ein_zweiter_import_derselben_datei_legt_nichts_doppelt_an(
    hass: HomeAssistant, runtime, hass_ws_client
) -> None:
    client = await hass_ws_client(hass)
    daten = dokument([fensterregel()], [feuchtegruppe()])
    await sende(client, "import_rules", document=daten, dry_run=False)

    antwort = await sende(client, "import_rules", document=daten, dry_run=False)

    assert antwort["result"]["counts"] == {
        "new": 0,
        "duplicate": 2,
        "missing_entity": 0,
        "invalid": 0,
    }
    assert antwort["result"]["applied"] is False
    assert len(runtime.config.rules) == 3
    assert len(runtime.config.groups) == 1


async def test_eine_gruppe_wandert_mit_ihren_stufen(
    hass: HomeAssistant, runtime, hass_ws_client
) -> None:
    client = await hass_ws_client(hass)
    await sende(client, "import_rules", document=dokument(groups=[feuchtegruppe()]), dry_run=False)

    (gruppe,) = runtime.config.groups.values()
    assert gruppe.group_id != "g_alt"
    assert gruppe.name == "Feuchte Keller"
    assert [r.threshold for r in gruppe.ordered_levels] == [60, 70]
    assert all(r.rule_id in runtime.config.rules for r in gruppe.rules)


async def test_eine_regel_fuer_eine_fremde_entity_wird_uebersprungen(
    hass: HomeAssistant, runtime, hass_ws_client
) -> None:
    client = await hass_ws_client(hass)
    daten = dokument([fensterregel(), fensterregel(entity_id="binary_sensor.gibt_es_hier_nicht")])

    antwort = await sende(client, "import_rules", document=daten, dry_run=False)

    eintraege = antwort["result"]["items"]
    assert [e["status"] for e in eintraege] == ["new", "missing_entity"]
    assert eintraege[1]["missing"] == ["binary_sensor.gibt_es_hier_nicht"]
    assert len(runtime.config.rules) == 1


async def test_was_get_config_liefert_laesst_sich_wieder_einlesen(
    hass: HomeAssistant, runtime, hass_ws_client
) -> None:
    """Rundweg: der Export ist der Inhalt von get_config, und der passt wieder hinein."""
    client = await hass_ws_client(hass)
    await sende(
        client,
        "import_rules",
        document=dokument([fensterregel()], [feuchtegruppe()]),
        dry_run=False,
    )
    konfiguration = (await sende(client, "get_config"))["result"]

    in_gruppen = {r["rule_id"] for g in konfiguration["groups"] for r in g["rules"]}
    export = dokument(
        [r for r in konfiguration["rules"] if r["rule_id"] not in in_gruppen],
        konfiguration["groups"],
    )
    antwort = await sende(client, "import_rules", document=export)

    assert antwort["result"]["counts"]["duplicate"] == 2
    assert antwort["result"]["counts"]["invalid"] == 0


@pytest.mark.parametrize(
    ("daten", "code"),
    [
        ({"format": "etwas_anderes", "version": 1, "rules": [{}]}, "import_format"),
        ({"format": TRANSFER_FORMAT, "version": 99, "rules": [{}]}, "import_version"),
        ({"format": TRANSFER_FORMAT, "version": 1, "rules": []}, "import_empty"),
    ],
)
async def test_eine_unlesbare_datei_wird_abgelehnt(
    hass: HomeAssistant, runtime, hass_ws_client, daten, code
) -> None:
    client = await hass_ws_client(hass)
    antwort = await sende(client, "import_rules", document=daten, dry_run=False)

    assert antwort["success"] is False
    assert antwort["error"]["code"] == code
    assert runtime.config.rules == {}
