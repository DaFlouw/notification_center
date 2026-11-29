"""Tests des ereignisbasierten State-Listeners.

Deckt die Spezifikationsabschnitte 6 (ereignisbasierte Ueberwachung),
7 (explizite Uebernahme), 17 (Zeitbedingungen), 42/43 (Pause) und
82 (Fehlerisolierung) ab.

Geprueft wird am Ergebnis: entsteht eine Notification oder nicht. Die
Zwischenschritte der Auswertung sind in den Domaenentests abgedeckt.
"""

from __future__ import annotations

from datetime import timedelta
from unittest.mock import patch

import pytest
from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_fire_time_changed,
)

from custom_components.notification_center.coordinator import NotificationCenterRuntime
from custom_components.notification_center.notifications.models import NotificationType
from custom_components.notification_center.rules import engine
from custom_components.notification_center.rules.models import (
    Condition,
    ConditionKind,
    LogicOperator,
    NumericOperator,
    Rule,
    RuleGroup,
)
from custom_components.notification_center.storage.config_models import WatchedEntity

FENSTER = "binary_sensor.fenster_wz"
TEMPERATUR = "sensor.temperatur_wz"


def fensterregel(**kwargs: object) -> Rule:
    defaults: dict[str, object] = {
        "entity_id": FENSTER,
        "kind": ConditionKind.STATE_IS,
        "states": ("on",),
        "message_template": "{name} geoeffnet",
    }
    defaults.update(kwargs)
    return Rule(**defaults)  # type: ignore[arg-type]


def aktive(laufzeit: NotificationCenterRuntime) -> int:
    """Anzahl der aktiven Notifications."""
    return laufzeit.notification_engine.counts.active


async def _einrichten(
    hass: HomeAssistant, config_entry: MockConfigEntry, *regeln: Rule
) -> NotificationCenterRuntime:
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    await hass.async_block_till_done()

    laufzeit = config_entry.runtime_data
    laufzeit.config.add_entity(WatchedEntity(entity_id=FENSTER))
    for regel in regeln:
        laufzeit.config.add_rule(regel)
    laufzeit.rule_engine.async_refresh_tracking()
    return laufzeit


@pytest.fixture
async def runtime(hass: HomeAssistant, config_entry: MockConfigEntry) -> NotificationCenterRuntime:
    """Eingerichtete Integration mit einer ueberwachten Entity."""
    hass.states.async_set(FENSTER, "off")
    hass.states.async_set(TEMPERATUR, "21.0", {"unit_of_measurement": "°C"})
    return await _einrichten(hass, config_entry, fensterregel(rule_id="rule_fenster"))


# -- Ereignisse -------------------------------------------------------------


async def test_zustandsaenderung_erzeugt_notification(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()

    ereignisse = runtime.notification_engine.active_events()
    assert len(ereignisse) == 1
    assert ereignisse[0].rule_id == "rule_fenster"


async def test_zustandsende_beendet_die_notification(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    assert aktive(runtime) == 1

    hass.states.async_set(FENSTER, "off")
    await hass.async_block_till_done()

    assert aktive(runtime) == 0


async def test_nicht_ueberwachte_entity_wird_ignoriert(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    """Spezifikation 7: nur explizit uebernommene Entities werden beobachtet."""
    hass.states.async_set(TEMPERATUR, "35.0", {"unit_of_measurement": "°C"})
    await hass.async_block_till_done()

    assert aktive(runtime) == 0


async def test_unveraenderte_bedingung_erzeugt_keine_arbeit(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    zuvor = runtime.notification_engine.active_events()[0].event_id

    # Attributaenderung ohne Zustandswechsel.
    hass.states.async_set(FENSTER, "on", {"battery": 80})
    await hass.async_block_till_done()

    ereignisse = runtime.notification_engine.active_events()
    assert len(ereignisse) == 1
    assert ereignisse[0].event_id == zuvor


# -- Zeitbedingungen --------------------------------------------------------


async def test_zeitbedingung_wird_ueber_einen_timer_ausgeloest(
    hass: HomeAssistant, config_entry: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    """Spezifikation 17: die Notification entsteht erst nach der Wartezeit."""
    hass.states.async_set(FENSTER, "off")
    laufzeit = await _einrichten(
        hass, config_entry, fensterregel(rule_id="rule_fenster", duration_seconds=900)
    )

    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    assert aktive(laufzeit) == 0

    # Die Uhr muss tatsaechlich weiterlaufen: der Timer-Callback fragt
    # dt_util.utcnow() erneut ab und vergleicht mit dem Beginn der Bedingung.
    freezer.move_to(dt_util.utcnow() + timedelta(minutes=16))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()

    assert aktive(laufzeit) == 1


async def test_zeitbedingung_verfaellt_bei_vorzeitigem_ende(
    hass: HomeAssistant, config_entry: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    hass.states.async_set(FENSTER, "off")
    laufzeit = await _einrichten(
        hass, config_entry, fensterregel(rule_id="rule_fenster", duration_seconds=900)
    )

    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    hass.states.async_set(FENSTER, "off")
    await hass.async_block_till_done()

    freezer.move_to(dt_util.utcnow() + timedelta(minutes=16))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()

    assert aktive(laufzeit) == 0


# -- Pause ------------------------------------------------------------------


async def test_pause_unterdrueckt_neue_notifications(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    """Spezifikation 42."""
    await runtime.async_set_paused(True)

    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()

    assert aktive(runtime) == 0


async def test_pause_beendet_laufende_notifications_nicht(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    """Spezifikation 42: bestehende Notifications bleiben unberuehrt."""
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    assert aktive(runtime) == 1

    await runtime.async_set_paused(True)
    hass.states.async_set(FENSTER, "off")
    await hass.async_block_till_done()

    assert aktive(runtime) == 1


async def test_fortsetzen_bewertet_die_aktuellen_zustaende_neu(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    """Spezifikation 43: was waehrend der Pause entstand, wird nachgeholt."""
    await runtime.async_set_paused(True)
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    assert aktive(runtime) == 0

    await runtime.async_set_paused(False)
    await hass.async_block_till_done()

    assert aktive(runtime) == 1


# -- Robustheit -------------------------------------------------------------


async def test_entity_ohne_zustand_wird_uebersprungen(
    hass: HomeAssistant, config_entry: MockConfigEntry
) -> None:
    """Eine ueberwachte, aber nicht vorhandene Entity darf nicht stoeren."""
    laufzeit = await _einrichten(hass, config_entry)
    laufzeit.config.add_entity(WatchedEntity(entity_id="sensor.gibtsnicht"))
    laufzeit.rule_engine.async_refresh_tracking()

    await laufzeit.rule_engine.async_evaluate_all()
    await hass.async_block_till_done()

    assert aktive(laufzeit) == 0


async def test_fehlerhafte_regel_stoppt_die_uebrigen_nicht(
    hass: HomeAssistant,
    runtime: NotificationCenterRuntime,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Spezifikation 82: Fehlerisolierung je Regel.

    Der Fehler wird in der Auswertung selbst ausgeloest. Ihn ueber
    beschaedigte Regeldaten zu erzwingen waere unzuverlaessig, weil die
    Auswertung solche Faelle meist schon als 'nicht erfuellt' abfaengt.
    """
    runtime.config.add_rule(fensterregel(rule_id="rule_kaputt"))
    echte_auswertung = engine.evaluate_rule

    def _auswerten(rule, snapshot, state, now, **weitere):
        if rule.rule_id == "rule_kaputt":
            raise RuntimeError("absichtlicher Fehler")
        return echte_auswertung(rule, snapshot, state, now, **weitere)

    with patch.object(engine, "evaluate_rule", _auswerten):
        hass.states.async_set(FENSTER, "on")
        await hass.async_block_till_done()

    ereignisse = runtime.notification_engine.active_events()
    assert [e.rule_id for e in ereignisse] == ["rule_fenster"]
    assert "rule_kaputt" in caplog.text
    assert "absichtlicher Fehler" in caplog.text


async def test_ueberwachung_folgt_der_konfiguration(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    """Nach dem Entfernen wird die Entity nicht mehr beobachtet."""
    await runtime.async_remove_entity(FENSTER)

    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()

    assert aktive(runtime) == 0


# -- Neu angelegte Flankenregeln (Issue 7) ---------------------------------


def _ereignisse_von(laufzeit: NotificationCenterRuntime, rule_id: str) -> list:
    return [e for e in laufzeit.notification_engine.active_events() if e.rule_id == rule_id]


async def test_neue_flankenregel_meldet_schon_beim_ersten_wechsel(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    """Issue 7: die erste Flanke ging verloren.

    Ohne mitgefuehrten Ausgangszustand hatte die erste Auswertung nichts zu
    vergleichen und diente nur dazu, ihn zu setzen. Wer eine Regel anlegte und
    sie gleich ausprobierte, sah nichts.
    """
    await runtime.async_save_rule(
        fensterregel(
            rule_id="rule_flanke",
            kind=ConditionKind.STATE_CHANGED_TO,
            message_template="Wechsel nach {state}",
        )
    )

    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()

    assert len(_ereignisse_von(runtime, "rule_flanke")) == 1


async def test_flankenregel_meldet_nicht_fuer_den_zustand_bei_ihrer_anlage(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    """Der Zielzustand liegt beim Anlegen bereits an -- das ist kein Wechsel.

    Die Gegenprobe zum Test darueber: der Ausgangszustand darf nicht so
    gesetzt werden, dass daraus eine Flanke entsteht, die es nie gab.
    """
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()

    await runtime.async_save_rule(
        fensterregel(
            rule_id="rule_flanke",
            kind=ConditionKind.STATE_CHANGED_TO,
            message_template="Wechsel nach {state}",
        )
    )
    await hass.async_block_till_done()

    assert _ereignisse_von(runtime, "rule_flanke") == []


async def test_flankenregel_meldet_jeden_weiteren_wechsel(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    await runtime.async_save_rule(
        fensterregel(
            rule_id="rule_flanke",
            kind=ConditionKind.STATE_CHANGED_TO,
            message_template="Wechsel nach {state}",
        )
    )

    for zustand in ("on", "off", "on"):
        hass.states.async_set(FENSTER, zustand)
        await hass.async_block_till_done()

    assert len(_ereignisse_von(runtime, "rule_flanke")) == 1


async def test_das_saeen_ruehrt_bestehende_regeln_nicht_an(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    """Eine Regel, deren Bedingung anliegt, meldet weiterhin sofort."""
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    assert len(_ereignisse_von(runtime, "rule_fenster")) == 1

    # Eine zweite Regel anzulegen loest das Saeen aus.
    await runtime.async_save_rule(
        fensterregel(rule_id="rule_zweite", message_template="zweite Regel")
    )
    await hass.async_block_till_done()

    assert len(_ereignisse_von(runtime, "rule_fenster")) == 1


# -- Neustart mit laufender Meldung ----------------------------------------


async def _mit_dauerhafter_regel(
    hass: HomeAssistant, config_entry: MockConfigEntry, **felder: object
) -> NotificationCenterRuntime:
    """Richtet eine Regel so ein, dass sie einen Neustart uebersteht.

    ``_einrichten`` schreibt nur in den Speicher; hier soll die Regel wirklich
    abgelegt werden, damit sie nach dem Neuladen noch da ist.
    """
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    await hass.async_block_till_done()

    laufzeit: NotificationCenterRuntime = config_entry.runtime_data
    laufzeit.config.add_entity(WatchedEntity(entity_id=FENSTER))
    await laufzeit.async_save_rule(fensterregel(rule_id="rule_fenster", **felder))
    await hass.async_block_till_done()
    return laufzeit


async def _neu_laden(
    hass: HomeAssistant, config_entry: MockConfigEntry
) -> NotificationCenterRuntime:
    await hass.config_entries.async_reload(config_entry.entry_id)
    await hass.async_block_till_done()
    return config_entry.runtime_data


async def test_meldung_endet_wenn_die_bedingung_nach_einem_neustart_entfaellt(
    hass: HomeAssistant, config_entry: MockConfigEntry
) -> None:
    """Der beobachtete Fall: Fenster nach einem Neustart fast zwei Tage offen.

    Die Notification-Engine holt die offene Meldung aus der Datenbank, die
    Rule Engine begann aber bei null. Sie beendet eine Meldung nur, wenn die
    Bedingung *vorher* erfuellt war -- und hielt die Regel fuer unerfuellt.
    Das Schliessen des Fensters blieb damit folgenlos.
    """
    hass.states.async_set(FENSTER, "off")
    await _mit_dauerhafter_regel(hass, config_entry)

    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    assert aktive(config_entry.runtime_data) == 1

    laufzeit = await _neu_laden(hass, config_entry)
    assert aktive(laufzeit) == 1, "die offene Meldung muss den Neustart ueberstehen"

    hass.states.async_set(FENSTER, "off")
    await hass.async_block_till_done()

    assert aktive(laufzeit) == 0


async def test_meldung_endet_wenn_die_bedingung_waehrend_des_stillstands_entfaellt(
    hass: HomeAssistant, config_entry: MockConfigEntry
) -> None:
    """Das Fenster wird geschlossen, waehrend die Integration nicht laeuft."""
    hass.states.async_set(FENSTER, "off")
    await _mit_dauerhafter_regel(hass, config_entry)

    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    assert aktive(config_entry.runtime_data) == 1

    await hass.config_entries.async_unload(config_entry.entry_id)
    await hass.async_block_till_done()

    hass.states.async_set(FENSTER, "off")
    await hass.async_block_till_done()

    assert await hass.config_entries.async_setup(config_entry.entry_id)
    await hass.async_block_till_done()

    assert aktive(config_entry.runtime_data) == 0


async def test_meldung_ueberdauert_den_neustart_mit_ihrem_beginn(
    hass: HomeAssistant, config_entry: MockConfigEntry
) -> None:
    """Gilt die Bedingung weiter, bleibt es dieselbe Meldung.

    Weder ein zweiter Eintrag noch ein neuer Beginn: sonst zerfiele ein
    durchgehend offenes Fenster bei jedem Neustart in mehrere Ereignisse.
    """
    hass.states.async_set(FENSTER, "off")
    await _mit_dauerhafter_regel(hass, config_entry)

    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    vorher = config_entry.runtime_data.notification_engine.active_events()[0]

    laufzeit = await _neu_laden(hass, config_entry)
    ereignisse = laufzeit.notification_engine.active_events()

    assert len(ereignisse) == 1
    assert ereignisse[0].event_id == vorher.event_id
    assert ereignisse[0].start_time == vorher.start_time


async def test_ein_unavailable_beim_start_beendet_die_meldung_nicht(
    hass: HomeAssistant, config_entry: MockConfigEntry
) -> None:
    """Beim Start fahren die Integrationen erst hoch.

    Ein voruebergehendes ``unavailable`` ist dann keine Aussage ueber das
    Fenster. Wuerde es die Meldung beenden, entstuende Sekunden spaeter eine
    neue mit falschem Beginn.
    """
    hass.states.async_set(FENSTER, "off")
    await _mit_dauerhafter_regel(hass, config_entry)

    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    vorher = config_entry.runtime_data.notification_engine.active_events()[0]

    await hass.config_entries.async_unload(config_entry.entry_id)
    await hass.async_block_till_done()

    hass.states.async_set(FENSTER, "unavailable")
    await hass.async_block_till_done()

    assert await hass.config_entries.async_setup(config_entry.entry_id)
    await hass.async_block_till_done()

    laufzeit: NotificationCenterRuntime = config_entry.runtime_data
    assert aktive(laufzeit) == 1
    assert laufzeit.notification_engine.active_events()[0].event_id == vorher.event_id

    # Sobald der echte Zustand eintrifft, greift die normale Auswertung.
    hass.states.async_set(FENSTER, "off")
    await hass.async_block_till_done()
    assert aktive(laufzeit) == 0


# -- Gespeicherte Regeln sofort auswerten (Issue 11) ------------------------


async def test_neue_regel_meldet_sofort_wenn_die_bedingung_schon_anliegt(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    """Issue 11: die Regel wartete auf den naechsten Zustandswechsel.

    Beobachtet an einem Dock, dessen Wassertank schon leer war, als die Regel
    angelegt wurde. Gemeldet wurde es erst Stunden spaeter, beim naechsten
    Neustart.
    """
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()

    await runtime.async_save_rule(fensterregel(rule_id="rule_neu", message_template="neue Regel"))
    await hass.async_block_till_done()

    assert len(_ereignisse_von(runtime, "rule_neu")) == 1


async def test_bearbeitete_regel_meldet_weiter_wenn_die_bedingung_anliegt(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    """Beim Bearbeiten endet die alte Meldung -- die neue muss sofort folgen.

    Vorher blieb der Regelzustand auf *erfuellt* stehen. Die Auswertung sah
    deshalb keinen Anlass fuer eine neue Meldung, obwohl die alte gerade
    beendet worden war.
    """
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    assert len(_ereignisse_von(runtime, "rule_fenster")) == 1

    await runtime.async_save_rule(
        fensterregel(rule_id="rule_fenster", message_template="neuer Text")
    )
    await hass.async_block_till_done()

    laufend = _ereignisse_von(runtime, "rule_fenster")
    assert len(laufend) == 1
    assert laufend[0].message == "neuer Text"


async def test_bearbeitete_regel_endet_wenn_die_bedingung_nicht_mehr_passt(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    """Die Gegenprobe: passt die geaenderte Bedingung nicht, bleibt es still."""
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()

    await runtime.async_save_rule(fensterregel(rule_id="rule_fenster", states=("off",)))
    await hass.async_block_till_done()

    assert _ereignisse_von(runtime, "rule_fenster") == []


async def test_deaktiviert_gespeicherte_regel_meldet_nicht(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()

    await runtime.async_save_rule(
        fensterregel(rule_id="rule_neu", enabled=False, message_template="aus")
    )
    await hass.async_block_till_done()

    assert _ereignisse_von(runtime, "rule_neu") == []


async def test_zeitbedingung_rechnet_ab_dem_beginn_der_bedingung(
    hass: HomeAssistant, runtime: NotificationCenterRuntime, freezer: FrozenDateTimeFactory
) -> None:
    """Wie nach einem Neustart zaehlt die Zeit, seit der Zustand anliegt.

    Ein seit 10 Minuten offenes Fenster mit einer 15-Minuten-Regel meldet
    nach weiteren 5 Minuten, nicht erst nach 15.
    """
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    freezer.move_to(dt_util.utcnow() + timedelta(minutes=10))

    await runtime.async_save_rule(
        fensterregel(rule_id="rule_neu", duration_seconds=900, message_template="lange offen")
    )
    await hass.async_block_till_done()
    assert _ereignisse_von(runtime, "rule_neu") == []

    freezer.move_to(dt_util.utcnow() + timedelta(minutes=6))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()

    assert len(_ereignisse_von(runtime, "rule_neu")) == 1


async def test_abgelaufene_zeitbedingung_meldet_sofort(
    hass: HomeAssistant, runtime: NotificationCenterRuntime, freezer: FrozenDateTimeFactory
) -> None:
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    freezer.move_to(dt_util.utcnow() + timedelta(minutes=20))

    await runtime.async_save_rule(
        fensterregel(rule_id="rule_neu", duration_seconds=900, message_template="lange offen")
    )
    await hass.async_block_till_done()

    assert len(_ereignisse_von(runtime, "rule_neu")) == 1


async def test_flankenregel_mit_zeitbedingung_meldet_nicht_bei_anlage(
    hass: HomeAssistant, runtime: NotificationCenterRuntime, freezer: FrozenDateTimeFactory
) -> None:
    """Die Zeitrechnung ab dem Beginn darf keine Flanke erfinden."""
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    freezer.move_to(dt_util.utcnow() + timedelta(minutes=20))

    await runtime.async_save_rule(
        fensterregel(
            rule_id="rule_flanke",
            kind=ConditionKind.STATE_CHANGED_TO,
            duration_seconds=900,
            message_template="Wechsel",
        )
    )
    await hass.async_block_till_done()
    freezer.move_to(dt_util.utcnow() + timedelta(minutes=20))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()

    assert _ereignisse_von(runtime, "rule_flanke") == []


def _temperaturgruppe() -> RuleGroup:
    stufen = tuple(
        Rule(
            rule_id=f"rule_temp_{level}",
            entity_id=TEMPERATUR,
            kind=ConditionKind.NUMERIC,
            operator=NumericOperator.GT,
            threshold=schwelle,
            type=typ,
            group_id="group_temp",
            level=level,
            message_template="Temperatur hoch",
        )
        for level, schwelle, typ in (
            (1, 25.0, NotificationType.INFO),
            (2, 28.0, NotificationType.WARNING),
        )
    )
    return RuleGroup(group_id="group_temp", entity_id=TEMPERATUR, name="Temperatur", rules=stufen)


async def test_neue_gruppe_meldet_sofort_die_passende_stufe(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    runtime.config.add_entity(WatchedEntity(entity_id=TEMPERATUR))
    hass.states.async_set(TEMPERATUR, "29", {"unit_of_measurement": "°C"})
    await hass.async_block_till_done()

    await runtime.async_save_group(_temperaturgruppe())
    await hass.async_block_till_done()

    laufend = [e for e in runtime.notification_engine.active_events() if e.rule_group_id]
    assert [e.level for e in laufend] == [2]


async def test_bearbeitete_gruppe_meldet_weiter_ohne_doppelte_stufe(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    runtime.config.add_entity(WatchedEntity(entity_id=TEMPERATUR))
    hass.states.async_set(TEMPERATUR, "29", {"unit_of_measurement": "°C"})
    await hass.async_block_till_done()
    await runtime.async_save_group(_temperaturgruppe())
    await hass.async_block_till_done()

    await runtime.async_save_group(_temperaturgruppe())
    await hass.async_block_till_done()

    laufend = [e for e in runtime.notification_engine.active_events() if e.rule_group_id]
    assert [e.level for e in laufend] == [2]


# -- Verknuepfte Bedingungen ------------------------------------------------
#
# Die Auswertung selbst ist in den Domaenentests abgedeckt. Hier geht es um
# das, was nur mit laufendem Home Assistant zu pruefen ist: dass auch die
# Entity einer Teilbedingung beobachtet wird und ihr Wechsel die Regel neu
# bewertet, obwohl die Regel einer anderen Entity gehoert.

HEIZUNG = "climate.wohnzimmer"


def fenster_und_heizung(**kwargs: object) -> Rule:
    """Fenster offen, waehrend die Heizung laeuft."""
    defaults: dict[str, object] = {
        "rule_id": "rule_verknuepft",
        "extra_conditions": (
            Condition(kind=ConditionKind.STATE_IS, entity_id=HEIZUNG, states=("heat",)),
        ),
    }
    defaults.update(kwargs)
    return fensterregel(**defaults)


@pytest.fixture
async def verknuepft(
    hass: HomeAssistant, config_entry: MockConfigEntry
) -> NotificationCenterRuntime:
    """Eine Regel ueber zwei Entities; nur das Fenster ist uebernommen."""
    hass.states.async_set(FENSTER, "off")
    hass.states.async_set(HEIZUNG, "off")
    return await _einrichten(hass, config_entry, fenster_und_heizung())


async def test_verknuepfte_regel_meldet_erst_wenn_beides_zutrifft(
    hass: HomeAssistant, verknuepft: NotificationCenterRuntime
) -> None:
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    assert aktive(verknuepft) == 0

    hass.states.async_set(HEIZUNG, "heat")
    await hass.async_block_till_done()
    assert aktive(verknuepft) == 1


async def test_wechsel_der_partner_entity_bewertet_die_regel_neu(
    hass: HomeAssistant, verknuepft: NotificationCenterRuntime
) -> None:
    """Der eigentliche Zweck: die Regel haengt nicht an ihrer eigenen Entity.

    Ohne Abonnement der Partner-Entity entstuende die Meldung erst, wenn sich
    zufaellig auch das Fenster wieder bewegt.
    """
    hass.states.async_set(HEIZUNG, "heat")
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    assert aktive(verknuepft) == 1

    # Nur die Heizung geht aus, das Fenster bleibt offen.
    hass.states.async_set(HEIZUNG, "off")
    await hass.async_block_till_done()
    assert aktive(verknuepft) == 0


async def test_partner_entity_allein_erzeugt_keine_meldung(
    hass: HomeAssistant, verknuepft: NotificationCenterRuntime
) -> None:
    """Die Partner-Entity wird beobachtet, aber nicht ueberwacht.

    Sie ist nicht uebernommen: sie erzeugt keine eigenen Meldungen und
    bekommt keine Vorschlaege.
    """
    hass.states.async_set(HEIZUNG, "heat")
    await hass.async_block_till_done()

    assert aktive(verknuepft) == 0
    assert HEIZUNG not in verknuepft.config.monitored_entity_ids
    assert HEIZUNG in verknuepft.config.tracked_entity_ids


async def test_oder_verknuepfung_meldet_bei_einer_der_beiden(
    hass: HomeAssistant, config_entry: MockConfigEntry
) -> None:
    hass.states.async_set(FENSTER, "off")
    hass.states.async_set(HEIZUNG, "off")
    laufzeit = await _einrichten(hass, config_entry, fenster_und_heizung(logic=LogicOperator.ANY))

    hass.states.async_set(HEIZUNG, "heat")
    await hass.async_block_till_done()

    assert aktive(laufzeit) == 1


async def test_neu_gespeicherte_verknuepfte_regel_meldet_sofort(
    hass: HomeAssistant, runtime: NotificationCenterRuntime
) -> None:
    """Liegt beides schon an, soll die Meldung nicht auf den naechsten Wechsel warten."""
    hass.states.async_set(FENSTER, "on")
    hass.states.async_set(HEIZUNG, "heat")
    await hass.async_block_till_done()

    await runtime.async_save_rule(fenster_und_heizung())
    await hass.async_block_till_done()

    assert len(_ereignisse_von(runtime, "rule_verknuepft")) == 1


async def test_fehlende_partner_entity_laesst_die_regel_stumm(
    hass: HomeAssistant, config_entry: MockConfigEntry
) -> None:
    """Eine Bedingung ohne auswertbare Entity ist nicht erfuellt, nicht wahr."""
    hass.states.async_set(FENSTER, "off")
    laufzeit = await _einrichten(
        hass,
        config_entry,
        fenster_und_heizung(
            extra_conditions=(
                Condition(
                    kind=ConditionKind.STATE_IS,
                    entity_id="climate.gibtsnicht",
                    states=("heat",),
                ),
            )
        ),
    )

    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()

    assert aktive(laufzeit) == 0


# -- Code-Review ---------------------------------------------------------------


async def test_der_timer_einer_geloeschten_regel_endet(hass: HomeAssistant, runtime) -> None:
    """Auch wenn die Entity eine weitere Regel behaelt."""
    await runtime.async_save_rule(fensterregel(rule_id="rule_kurz", duration_seconds=600))
    await runtime.async_save_rule(fensterregel(rule_id="rule_lang", duration_seconds=3600))
    hass.states.async_set(FENSTER, "on")
    await hass.async_block_till_done()
    assert "rule_lang" in runtime.rule_engine._timers

    await runtime.async_delete_rule("rule_lang")

    assert "rule_lang" not in runtime.rule_engine._timers
    assert "rule_lang" not in runtime.rule_engine._rule_states
    assert "rule_kurz" in runtime.rule_engine._timers
