/**
 * Tests der Anzeige von Werten aus Home Assistant und der Knopfnamen.
 *
 * Home Assistant selbst laeuft hier nicht; ein kleines ``hass`` mit denselben
 * Funktionen steht dafuer ein. Geprueft wird, dass die Ansichten fragen und
 * dass sie ohne Antwort beim Rohwert bleiben. Alle Daten sind erfunden.
 */

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import {
  aktuellerZustand,
  attributName,
  geraeteklasse,
  setzeHass,
  zustandsName,
} from "../../custom_components/notification_center/frontend/anzeige.js";
import { bezug } from "../../custom_components/notification_center/frontend/format.js";
import { setzeSprache } from "../../custom_components/notification_center/frontend/i18n.js";
import { beschreibung, bedingungsChips } from "../../custom_components/notification_center/frontend/views/rules.js";

const ZUSTAENDE = { on: "Offen", off: "Geschlossen", home: "Zuhause", heat: "Heizen" };

const HASS = {
  states: {
    "binary_sensor.testfenster": { state: "on", attributes: { device_class: "window" } },
    "climate.testheizung": { state: "heat", attributes: { hvac_action: "heating" } },
    "sensor.testtemperatur": { state: "21.5", attributes: { unit_of_measurement: "°C" } },
  },
  formatEntityState: (stand, wert) =>
    wert === undefined ? `${stand.state.replace(".", ",")} °C` : (ZUSTAENDE[wert] ?? wert),
  formatEntityAttributeName: (_stand, name) => ({ hvac_action: "Aktion" })[name] ?? name,
  formatEntityAttributeValue: (_stand, _name, wert) => ({ heating: "Heizt", idle: "Untätig" })[wert] ?? wert,
  localize: (schluessel) =>
    schluessel === "component.binary_sensor.entity_component.window.name" ? "Fenster" : "",
};

afterEach(() => setzeHass(null));

describe("Werte, wie Home Assistant sie nennt", () => {
  it("fragt Home Assistant nach Zustand, Attribut und Geraeteklasse", () => {
    setzeHass(HASS);
    assert.equal(zustandsName("binary_sensor.testfenster", "on"), "Offen");
    assert.equal(attributName("climate.testheizung", "hvac_action"), "Aktion");
    assert.equal(geraeteklasse("binary_sensor.testfenster", "window"), "Fenster");
    assert.equal(aktuellerZustand("sensor.testtemperatur"), "21,5 °C");
  });

  it("bleibt ohne Home Assistant beim Rohwert", () => {
    assert.equal(zustandsName("binary_sensor.testfenster", "on"), "on");
    assert.equal(attributName("climate.testheizung", "hvac_action"), "hvac_action");
    assert.equal(aktuellerZustand("sensor.testtemperatur"), null);
  });

  it("bleibt beim Rohwert, wenn Home Assistant nichts weiss", () => {
    setzeHass(HASS);
    assert.equal(geraeteklasse("binary_sensor.testfenster", "garage_door"), "garage_door");
    assert.equal(zustandsName("binary_sensor.gibt_es_nicht", "on"), "on");
  });

  it("zeigt Bausteine und Beschreibung uebersetzt", () => {
    setzeSprache("de");
    setzeHass(HASS);
    const regel = {
      entity_id: "binary_sensor.testfenster",
      kind: "state_is",
      states: ["on"],
      value_source: { kind: "state", attribute: null },
      extra_conditions: [
        {
          entity_id: "climate.testheizung",
          kind: "state_is",
          states: ["heating"],
          value_source: { kind: "attribute", attribute: "hvac_action" },
        },
      ],
    };
    assert.match(bedingungsChips({ ...regel, entity_id: null }, {}, regel.entity_id), /ist <strong>Offen<\/strong>/);
    assert.match(beschreibung(regel, { "climate.testheizung": "Testheizung" }), /Zustand ist Offen und Testheizung: Aktion ist Heizt/);
  });
});

describe("Knopfnamen mit Bezug", () => {
  it("stellt den sichtbaren Text voran und nennt, worauf er wirkt", () => {
    setzeSprache("de");
    assert.equal(bezug("Deaktivieren", "Fenster offen"), ' aria-label="Deaktivieren: Fenster offen"');
  });

  it("maskiert den Bezug fuer das Attribut", () => {
    setzeSprache("de");
    assert.equal(bezug("Löschen", 'Text mit "Zeichen" <b>'), ' aria-label="Löschen: Text mit &quot;Zeichen&quot; &lt;b&gt;"');
  });

  it("laesst ohne Bezug den Namen weg", () => {
    assert.equal(bezug("Deaktivieren", ""), "");
  });
});
