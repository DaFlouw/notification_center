"""Tests der Eingrenzung der Discovery (discovery/umfang.py)."""

from __future__ import annotations

from custom_components.notification_center.discovery.umfang import Umfang
from custom_components.notification_center.storage.config_models import Settings


def test_vorgabe_laesst_nur_verstecktes_aus() -> None:
    umfang = Umfang.aus()
    assert umfang.zugelassen(entity_id="sensor.a", domain="sensor")
    assert umfang.zugelassen(entity_id="sensor.a", domain="sensor", kategorie="diagnostic")
    assert not umfang.zugelassen(entity_id="sensor.a", domain="sensor", versteckt=True)


def test_typ_entity_und_bereich_blenden_aus() -> None:
    umfang = Umfang.aus(domaenen=["light"], entities=["sensor.b"], bereiche=["keller"])
    assert not umfang.zugelassen(entity_id="light.x", domain="light")
    assert not umfang.zugelassen(entity_id="sensor.b", domain="sensor")
    assert not umfang.zugelassen(entity_id="sensor.c", domain="sensor", bereich="keller")
    assert umfang.zugelassen(entity_id="sensor.c", domain="sensor", bereich="flur")
    assert umfang.braucht_bereich


def test_ohne_einschraenkung_grenzt_nichts_ein() -> None:
    umfang = Umfang.aus(versteckte_auslassen=False)
    assert not umfang.grenzt_ein
    assert not umfang.braucht_bereich


def test_kategorisierte_lassen_sich_auslassen() -> None:
    umfang = Umfang.aus(kategorisierte_auslassen=True)
    assert not umfang.zugelassen(entity_id="sensor.a", domain="sensor", kategorie="config")


def test_einstellungen_ueberstehen_speichern_und_laden() -> None:
    settings = Settings(
        discovery_excluded_domains=["light"],
        discovery_excluded_entities=["sensor.b"],
        discovery_excluded_areas=["keller"],
        discovery_skip_hidden=False,
        discovery_skip_categorized=True,
    )
    geladen = Settings.from_dict(settings.to_dict())
    assert geladen.to_dict() == settings.to_dict()


def test_alter_stand_ohne_felder_bekommt_die_vorgaben() -> None:
    geladen = Settings.from_dict({})
    assert geladen.discovery_excluded_domains == []
    assert geladen.discovery_skip_hidden is True
    assert geladen.discovery_skip_categorized is False


def test_kaputte_liste_stoppt_das_laden_nicht() -> None:
    geladen = Settings.from_dict({"discovery_excluded_domains": "light"})
    assert geladen.discovery_excluded_domains == []
