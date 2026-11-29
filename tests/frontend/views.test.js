/**
 * Tests der reinen Darstellungsfunktionen des Frontends.
 *
 * Sie laufen mit dem Testlaeufer von Node, ohne Browser und ohne
 * Abhaengigkeiten. Damit ist geprueft, was sich ohne Browser pruefen laesst:
 * dass aus gegebenen Daten die erwartete Ausgabe entsteht.
 *
 * Anlass war eine Reihe von Anzeigefehlern, die alle erst beim Anwender
 * auffielen, weil das Frontend keinerlei Tests hatte.
 *
 * Nicht abgedeckt sind Panel und Karte selbst: sie binden Browser-APIs ein,
 * die es in Node nicht gibt.
 */

import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { setzeSprache } from "../../custom_components/notification_center/frontend/i18n.js";
import { escapeHtml, formatDuration, sourceBadge, typeLabel } from "../../custom_components/notification_center/frontend/format.js";
import { renderDashboard } from "../../custom_components/notification_center/frontend/views/dashboard.js";
import { renderDiscovery, typPillen } from "../../custom_components/notification_center/frontend/views/discovery.js";
import {
  KUERZEN_AB,
  LISTE_AB,
  ZEILEN_JE_RAUM,
  beschreibung,
  entwurfZuRegel,
  kuerzeRaum,
  leereBedingung,
  leereRegel,
  renderRuleOverview,
  renderRules,
  uebersichtAusKonfiguration,
} from "../../custom_components/notification_center/frontend/views/rules.js";
import {
  LEERER_FILTER,
  buildQuery,
  deaktiviert,
  nachTagen,
  renderHistory,
  seitengroesse,
} from "../../custom_components/notification_center/frontend/views/history.js";

// Die vorhandenen Erwartungen sind deutsch formuliert; die Grundsprache der
// Oberflaeche ist Englisch. Beides wird geprueft: hier Deutsch, in
// i18n.test.js zusaetzlich Englisch und der Rueckfall.
before(() => setzeSprache("de"));

/** Aufbau wie eine Antwort von get_config, Werte frei erfunden. */
const ENTITIES = [
  {
    entity_id: "light.kueche_arbeitsplatte",
    name: "Licht Arbeitsplatte",
    area_name: "Küche",
    floor_name: "Erdgeschoss",
  },
  {
    entity_id: "binary_sensor.flur_haustuer",
    name: "Haustür",
    area_name: "Flur",
    floor_name: "Erdgeschoss",
  },
  {
    entity_id: "person.alex",
    name: "Alex",
    area_name: null,
    floor_name: null,
  },
];

const RULES = [
  {
    rule_id: "rule_1",
    entity_id: "light.kueche_arbeitsplatte",
    kind: "state_is",
    type: "info",
    states: ["off"],
  },
  {
    rule_id: "rule_2",
    entity_id: "binary_sensor.flur_haustuer",
    kind: "state_is",
    type: "alarm",
    states: ["on"],
  },
  {
    rule_id: "rule_3",
    entity_id: "person.alex",
    kind: "state_is",
    type: "info",
    states: ["home"],
  },
];

describe("Regeluebersicht", () => {
  it("gruppiert nach Geschoss und Raum (Issue 2)", () => {
    const html = renderRuleOverview({ entities: ENTITIES, rules: RULES });

    assert.match(html, /Erdgeschoss/);
    assert.match(html, /Küche/);
    assert.match(html, /Flur/);
  });

  it("ordnet jede Regel unter ihre Entity ein", () => {
    const html = renderRuleOverview({ entities: ENTITIES, rules: RULES });

    assert.match(html, /Licht Arbeitsplatte/);
    assert.match(html, /Haustür/);
  });

  it("stellt Entities ohne Raum ans Ende, statt sie zu verlieren", () => {
    const html = renderRuleOverview({ entities: ENTITIES, rules: RULES });

    assert.match(html, /Ohne Geschoss/);
    assert.ok(
      html.indexOf("Erdgeschoss") < html.indexOf("Ohne Geschoss"),
      "Zugeordnete Geschosse stehen vor der Sammelgruppe"
    );
  });

  it("verliert keine Regel", () => {
    const html = renderRuleOverview({ entities: ENTITIES, rules: RULES });
    const zeilen = html.match(/data-action="edit-rule"/g) || [];
    assert.equal(zeilen.length, RULES.length);
  });

  it("gibt jeder Regelzeile ihre Entity mit (Ticket 16)", () => {
    // Ohne diese Angabe fand der Editor aus der Uebersicht heraus nichts.
    const html = renderRuleOverview({ entities: ENTITIES, rules: RULES });
    assert.match(html, /data-action="edit-rule" data-rule="rule_1" data-entity="light\./);
  });

  it("bietet genau einen Bearbeiten-Knopf je Regel (Ticket 16)", () => {
    const html = renderRuleOverview({ entities: ENTITIES, rules: RULES });
    const knoepfe = html.match(/>Bearbeiten/g) || [];
    assert.equal(knoepfe.length, RULES.length);
  });

  it("meldet einen leeren Bestand verstaendlich", () => {
    const html = renderRuleOverview({ entities: [], rules: [] });
    assert.match(html, /Noch keine Regeln/);
  });

  it("kommt mit fehlender Platzierung zurecht", () => {
    const html = renderRuleOverview({ entities: [], rules: RULES });
    assert.match(html, /Ohne Geschoss/);
  });
});

describe("Uebergabe der Konfiguration an die Uebersicht", () => {
  /**
   * Aufgebaut wie eine Antwort von get_config, mit erfundenen Werten.
   *
   * Hier lag der Fehler: das Panel strich die Eintraege auf Kennung und Namen
   * zusammen, sodass Raum und Geschoss verschwanden, bevor sie die
   * Gruppierung erreichten. Der Test der Darstellung allein hat das nicht
   * gefangen, weil er die vollstaendigen Objekte direkt eingespeist hat.
   */
  const ANTWORT = {
    api_version: 1,
    version: "1.1.1",
    entities: [
      {
        entity_id: "light.kueche_arbeitsplatte",
        added_at: "2026-01-15T09:00:00+00:00",
        device_id: "dev_licht_1",
        area_id: "kueche",
        name: "Licht Arbeitsplatte",
        area_name: "Küche",
        floor_id: "erdgeschoss",
        floor_name: "Erdgeschoss",
      },
      {
        entity_id: "switch.netzwerkspeicher",
        added_at: "2026-01-16T14:30:00+00:00",
        device_id: null,
        area_id: null,
        name: "Netzwerkspeicher",
        area_name: null,
        floor_id: null,
        floor_name: null,
      },
    ],
    rules: [
      { rule_id: "rule_1", entity_id: "light.kueche_arbeitsplatte", kind: "state_is", type: "info", states: ["off"] },
      { rule_id: "rule_2", entity_id: "switch.netzwerkspeicher", kind: "state_is", type: "info", states: ["on"] },
    ],
    settings: {},
  };

  it("behaelt Raum und Geschoss", () => {
    const zustand = uebersichtAusKonfiguration(ANTWORT);
    const erste = zustand.entities[0];

    assert.equal(erste.area_name, "Küche");
    assert.equal(erste.floor_name, "Erdgeschoss");
  });

  it("fuehrt bis zur fertigen Gruppierung", () => {
    const html = renderRuleOverview(uebersichtAusKonfiguration(ANTWORT));

    assert.match(html, /Erdgeschoss/);
    assert.match(html, /Küche/);
    assert.match(html, /Ohne Geschoss/);
  });

  it("kommt mit einer leeren Antwort zurecht", () => {
    const zustand = uebersichtAusKonfiguration({});
    assert.deepEqual(zustand.entities, []);
    assert.deepEqual(zustand.rules, []);
  });
});

describe("Dashboard", () => {
  const AKTIVE = [
    {
      event_id: "a",
      type: "alarm",
      message: "Wasserleck im Keller",
      start_time: "2026-08-26T06:13:37.000+00:00",
      active: true,
      entity_id: "binary_sensor.leck",
    },
    {
      event_id: "b",
      type: "warning",
      message: "Arbeitslicht an",
      start_time: "2026-08-26T06:08:00.000+00:00",
      active: true,
      entity_id: null,
    },
  ];

  it("zeigt die Meldungen nach Kategorien", () => {
    const html = renderDashboard(
      { active: AKTIVE, counts: { events_today: 18 } },
      "de-DE"
    );

    assert.match(html, /Alarme/);
    assert.match(html, /Warnungen/);
    assert.match(html, /Wasserleck im Keller/);
    assert.match(html, /Arbeitslicht an/);
  });

  it("macht nur Meldungen mit Entity anklickbar (Spezifikation 71)", () => {
    const html = renderDashboard({ active: AKTIVE, counts: {} }, "de-DE");
    const klickbar = html.match(/class="row[^"]*clickable"/g) || [];
    assert.equal(klickbar.length, 1);
  });

  it("nennt die heutigen Ereignisse", () => {
    const html = renderDashboard({ active: AKTIVE, counts: { events_today: 18 } }, "de-DE");
    assert.match(html, /18 Ereignisse heute/);
  });

  it("meldet Ruhe, wenn nichts aktiv ist", () => {
    const html = renderDashboard({ active: [], counts: { events_today: 0 } }, "de-DE");
    assert.match(html, /Alles ruhig/);
    assert.match(html, /0 Ereignisse heute/);
  });

  it("weist auf eine Pause hin", () => {
    const html = renderDashboard({ active: [], counts: {}, paused: true }, "de-DE");
    assert.match(html, /Pausiert/);
  });

  it("maskiert Meldungstexte", () => {
    const html = renderDashboard(
      {
        active: [
          {
            event_id: "x",
            type: "info",
            message: "<img src=x onerror=alert(1)>",
            start_time: "2026-08-26T06:00:00.000+00:00",
            active: true,
          },
        ],
        counts: {},
      },
      "de-DE"
    );

    assert.doesNotMatch(html, /<img/);
    assert.match(html, /&lt;img/);
  });
});

describe("Discovery", () => {
  const TREFFER = [
    {
      entity_id: "binary_sensor.fenster",
      name: "Fenster",
      domain: "binary_sensor",
      monitored: false,
      rule_count: 0,
      has_suggestions: true,
    },
  ];

  it("setzt Vorschlaege sichtbar ab (Ticket 15)", () => {
    const html = renderDiscovery({
      entities: TREFFER,
      suggestions: {
        "binary_sensor.fenster": [
          { key: "window_state", title: "Warnung bei offenem Fenster", reasons: [] },
        ],
      },
    });

    assert.match(html, /class="suggestions"/);
    assert.match(html, /Warnung bei offenem Fenster/);
  });

  it("beschriftet den Knopf nach Zustand (Ticket 12)", () => {
    const zu = renderDiscovery({ entities: TREFFER, suggestions: {} });
    assert.match(zu, />Vorschläge ansehen</);

    const auf = renderDiscovery({
      entities: TREFFER,
      suggestions: { "binary_sensor.fenster": [] },
    });
    assert.match(auf, />Vorschläge ausblenden</);
  });

  it("nennt keine Vorschlagszahl vor dem Laden (Ticket 2)", () => {
    const html = renderDiscovery({ entities: TREFFER, suggestions: {} });
    assert.doesNotMatch(html, /\d+ Vorschl/);
  });

  it("zeigt den Knopf nur, wo Vorschlaege zu erwarten sind", () => {
    // An tausend Entities ohne Vorschlag fuehrte er zu "keine Vorschlaege".
    const ohne = renderDiscovery({
      entities: [{ ...TREFFER[0], has_suggestions: false }],
      suggestions: {},
    });
    assert.ok(!ohne.includes('data-action="show-suggestions"'));
    assert.match(ohne, /data-action="add-entity"/);

    const mit = renderDiscovery({ entities: TREFFER, suggestions: {} });
    assert.match(mit, /data-action="show-suggestions"/);
  });

  it("zeigt den Vorschlag in Bausteinen und die Begruendung als Satz", () => {
    const html = renderDiscovery({
      entities: TREFFER,
      suggestions: {
        "binary_sensor.fenster": [
          {
            key: "window_state",
            title: "Warnung bei offenem Fenster",
            type: "warning",
            kind: "state_is",
            states: ["on"],
            duration_seconds: 900,
            reasons: [{ label: "Geräteklasse", value: "window" }],
          },
        ],
      },
    });

    assert.match(html, /class="entity-item open"/);
    assert.match(html, /class="pill warning">Warnung</);
    assert.match(html, /<span class="chip">Zustand ist <strong>on<\/strong><\/span>/);
    assert.match(html, /<strong>15 min<\/strong>/);
    assert.match(html, /<p class="why">Warum dieser Vorschlag: Geräteklasse: window<\/p>/);
    // Beide Antworten stehen am Vorschlag; die Zeile wiederholt sie nicht.
    assert.equal((html.match(/data-action="add-entity"/g) || []).length, 1);
    // Auch "Ohne Regel uebernehmen" fuehrt in den Editor: kein Sonderweg.
    assert.ok(!html.includes("data-stay"));
    assert.match(html, /data-action="accept-suggestion"/);
  });

  it("fuehrt von einer ueberwachten Entity zu ihren Regeln, ohne Entfernen", () => {
    const html = renderDiscovery({
      entities: [{ ...TREFFER[0], monitored: true, rule_count: 2 }],
      suggestions: {},
    });
    assert.match(html, /class="link" data-action="show-rules"/);
    assert.ok(!html.includes('data-action="remove-entity"'));
    assert.ok(!html.includes('data-action="show-suggestions"'));
  });

  it("laesst einen Umschalter weg, hinter dem nichts steht", () => {
    const leer = renderDiscovery({
      entities: [],
      suggestions: {},
      statusCounts: { all: 10, monitored: 2, without_rule: 0, suggested: 0 },
    });
    assert.ok(!leer.includes('data-value="suggested"'));
    assert.ok(!leer.includes('data-value="without_rule"'));
    assert.match(leer, /data-value="monitored"/);

    // Die gewaehlte Ansicht bleibt, auch wenn sie sich geleert hat.
    const gewaehlt = renderDiscovery({
      entities: [],
      suggestions: {},
      status: "suggested",
      statusCounts: { all: 10, monitored: 2, without_rule: 0, suggested: 0 },
    });
    assert.match(gewaehlt, /data-value="suggested"\s+aria-pressed="true"/);
  });

  it("bietet weitere Treffer an, solange das Backend mehr kennt", () => {
    const mehr = renderDiscovery({ entities: TREFFER, suggestions: {}, statusCounts: { all: 120 } });
    assert.match(mehr, /data-action="discovery-more"/);
    assert.match(mehr, /1 von 120/);

    const alles = renderDiscovery({ entities: TREFFER, suggestions: {}, statusCounts: { all: 1 } });
    assert.ok(!alles.includes('data-action="discovery-more"'));

    // Ohne Zahl (aelteres Backend) kein Knopf ins Leere.
    const ohne = renderDiscovery({ entities: TREFFER, suggestions: {} });
    assert.ok(!ohne.includes('data-action="discovery-more"'));
  });

  it("kennzeichnet Ueberwachte ohne Regel", () => {
    const html = renderDiscovery({
      entities: [{ ...TREFFER[0], monitored: true, rule_count: 0 }],
      suggestions: {},
    });
    assert.match(html, /überwacht · keine Regel/);
  });
});

describe("Formatierung", () => {
  it("fasst Dauern lesbar zusammen", () => {
    assert.equal(formatDuration(30), "30 s");
    assert.equal(formatDuration(720), "12 min");
    assert.equal(formatDuration(3600), "1 h");
    assert.equal(formatDuration(5400), "1 h 30 min");
    assert.equal(formatDuration(90000), "1 d 1 h");
  });

  it("uebersetzt die Typen", () => {
    assert.equal(typeLabel("alarm"), "Alarm");
    assert.equal(typeLabel("warning"), "Warnung");
  });

  it("maskiert alle gefaehrlichen Zeichen", () => {
    assert.equal(escapeHtml('<a href="x">&\'</a>'), "&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
  });

  it("vertraegt fehlende Werte", () => {
    assert.equal(escapeHtml(null), "");
    assert.equal(escapeHtml(undefined), "");
  });
});

describe("Regel-Editor", () => {
  const EINE_REGEL = [{ rule_id: "rule_1", entity_id: "light.a", kind: "state_is", type: "info", states: ["off"] }];
  const ZWEI_REGELN = [
    ...EINE_REGEL,
    { rule_id: "rule_2", entity_id: "light.a", kind: "state_is", type: "alarm", states: ["on"] },
  ];

  const zustand = (rules, entwurf) => ({
    entityId: "light.a",
    entityName: "Licht A",
    rules,
    entwurf,
    states: ["on", "off"],
    attributes: [],
  });

  it("bietet ohne offenes Formular je Regel einen Bearbeiten-Knopf", () => {
    const html = renderRules(zustand(ZWEI_REGELN, null));
    assert.equal((html.match(/>Bearbeiten/g) || []).length, 2);
  });

  it("zeigt beim Bearbeiten den Editor statt der Liste (Issue 3)", () => {
    // Der Editor ist eine eigene Seite. Einen Bearbeiten-Knopf, der auf das
    // verweist, was schon offen ist, kann es dort nicht mehr geben.
    const html = renderRules(zustand(ZWEI_REGELN, { ...ZWEI_REGELN[0] }));

    assert.doesNotMatch(html, />Bearbeiten/);
    assert.match(html, /Regel für Licht A/);
    assert.match(html, /data-action="save-rule"/);
    assert.match(html, /data-action="cancel-rule"/);
  });

  it("bietet Loeschen nur an einer vorhandenen Regel", () => {
    const vorhanden = renderRules(zustand(ZWEI_REGELN, { ...ZWEI_REGELN[0] }));
    assert.match(vorhanden, /data-action="delete-rule"/);

    const neu = renderRules(zustand(ZWEI_REGELN, { entity_id: "light.a", kind: "state_is" }));
    assert.ok(!neu.includes('data-action="delete-rule"'));
  });

  it("gliedert den Editor in Ablauf und drei Schritte", () => {
    const html = renderRules(zustand(EINE_REGEL, { ...EINE_REGEL[0] }));

    assert.match(html, /So arbeitet die Regel/);
    assert.match(html, /Wann soll gemeldet werden\?/);
    assert.match(html, /Wie lange muss das anhalten\?/);
    assert.match(html, /Was soll erscheinen\?/);
    assert.ok(html.indexOf("So arbeitet die Regel") < html.indexOf("Wann soll gemeldet werden"));
  });

  it("bietet Zustaende, Wartezeit und Typ zum Anklicken an", () => {
    const html = renderRules(zustand(EINE_REGEL, { ...EINE_REGEL[0], duration_seconds: 300 }));

    assert.match(html, /data-action="toggle-state"[^>]*data-value="off"[^>]*aria-pressed="true"/);
    assert.match(html, /data-action="toggle-state"[^>]*data-value="on"[^>]*aria-pressed="false"/);
    assert.match(html, /data-action="set-duration" data-value="5"\s+aria-pressed="true"/);
    assert.match(html, /data-action="set-type" data-value="info"\s+aria-pressed="true"/);
    assert.match(html, /data-action="insert-placeholder"\s+data-value="\{name\}"/);
  });

  it("nennt Zustaende, wie Home Assistant sie nennt", () => {
    const html = renderRules({
      ...zustand(EINE_REGEL, { ...EINE_REGEL[0] }),
      labels: { "light.a": { on: "An", off: "Aus" } },
      current: { "light.a": { state: "off", attributes: {} } },
    });
    assert.match(html, />Aus</);
    assert.match(html, /gerade: Aus/);
  });

  it("setzt im Ablauf die Werte dieses Augenblicks in den Text", () => {
    const html = renderRules({
      ...zustand(EINE_REGEL, { ...EINE_REGEL[0], message_template: "{name} ist {state}, {value}{unit}" }),
      labels: { "light.a": { on: "An", off: "Aus" } },
      current: { "light.a": { state: "off", attributes: {} } },
    });
    // {unit} ist unbekannt: es bleibt sichtbar, aber nicht als Technik.
    assert.match(html, /ist Aus, off\[Einheit\]/);
    assert.doesNotMatch(html, /class="entity-name">[^<]*\{value\}/);
  });

  it("sagt, warum sich die Regel gerade nicht beurteilen laesst", () => {
    const ohneWert = renderRules(zustand(EINE_REGEL, { ...EINE_REGEL[0] }));
    assert.match(ohneWert, /Stand jetzt: der Wert von [^<]+ ist gerade unbekannt/);

    const leer = renderRules({
      ...zustand(EINE_REGEL, { ...EINE_REGEL[0], states: [] }),
      current: { "light.a": { state: "off", attributes: {} } },
    });
    assert.match(leer, /Stand jetzt: die Bedingung ist noch nicht vollständig/);
  });

  it("bietet die Entity von ihrer Regelseite aus zum Entfernen an", () => {
    const html = renderRules(zustand(ZWEI_REGELN, null));
    assert.match(html, /data-action="remove-entity"\s+data-entity="light.a"/);
  });

  it("markiert in der Uebersicht nichts als in Bearbeitung", () => {
    const html = renderRuleOverview({ entities: ENTITIES, rules: RULES });
    assert.doesNotMatch(html, /wird bearbeitet/);
  });
});

describe("Attribut als Wertquelle (Issue 14)", () => {
  // Ein Maehroboter mit einem Attribut, das ebenfalls "state" heisst: der
  // Zustand der Entity ist klein geschrieben, der Attributwert gross. Eine
  // Regel aus der Zustandsliste konnte deshalb nie zutreffen.
  const ATTRIBUTE = [
    { name: "state", kind: "text", value: "ERROR" },
    { name: "battery_level", kind: "numeric", value: 100 },
  ];

  const zustand = (entwurf) => ({
    entityId: "lawn_mower.rasen",
    entityName: "Rasen",
    rules: [],
    entwurf,
    states: ["mowing", "docked", "paused", "returning", "error"],
    attributes: ATTRIBUTE,
  });

  const entwurfMitAttribut = (states) => ({
    entity_id: "lawn_mower.rasen",
    kind: "state_is",
    type: "warning",
    states,
    value_source: { kind: "attribute", attribute: "state" },
  });

  it("bietet die Zustaende der Entity nicht an, wenn ein Attribut gewaehlt ist", () => {
    const html = renderRules(zustand(entwurfMitAttribut([])));

    assert.ok(!html.includes('data-value="mowing"'));
    assert.match(html, /data-rule-field="states"[^>]*type="text"|type="text"[^>]*data-rule-field="states"/);
  });

  it("zeigt den aktuellen Wert des Attributs", () => {
    const html = renderRules(zustand(entwurfMitAttribut([])));
    assert.match(html, /Aktueller Wert: ERROR/);
  });

  it("warnt, wenn sich der Wert nur in der Schreibweise unterscheidet", () => {
    const html = renderRules(zustand(entwurfMitAttribut(["error"])));
    assert.match(html, /Gross- und Kleinschreibung/);
  });

  it("schweigt, wenn die Schreibweise stimmt", () => {
    const html = renderRules(zustand(entwurfMitAttribut(["ERROR"])));

    assert.match(html, /Aktueller Wert: ERROR/);
    assert.doesNotMatch(html, /Gross- und Kleinschreibung/);
  });

  it("schweigt bei einem ganz anderen Wert", () => {
    // Ein Attribut kann Werte annehmen, die gerade nicht anliegen; davor
    // zu warnen waere falsch.
    const html = renderRules(zustand(entwurfMitAttribut(["OFFLINE"])));
    assert.doesNotMatch(html, /Gross- und Kleinschreibung/);
  });

  it("bietet die Zustandsliste weiterhin an, wenn der Zustand die Quelle ist", () => {
    const html = renderRules(
      zustand({
        entity_id: "lawn_mower.rasen",
        kind: "state_is",
        type: "warning",
        states: ["error"],
        value_source: { kind: "state", attribute: null },
      })
    );

    assert.match(html, /data-action="toggle-state"[^>]*data-value="mowing"/);
    assert.doesNotMatch(html, /Aktueller Wert/);
  });
});

describe("Seitengroesse der Historie (Issue 5)", () => {
  const ZUSTAND = { events: [], total: 0, filter: { ...LEERER_FILTER }, areas: [] };

  it("bietet 50, 100 und 200 an", () => {
    const html = renderHistory(ZUSTAND, "de-DE");

    assert.match(html, /<option value="50"[^>]*>50 pro Seite/);
    assert.match(html, /<option value="100"[^>]*>100 pro Seite/);
    assert.match(html, /<option value="200"[^>]*>200 pro Seite/);
  });

  it("waehlt 100 als Standard vor", () => {
    const html = renderHistory(ZUSTAND, "de-DE");
    assert.match(html, /<option value="100" selected>/);
  });

  it("zeigt die getroffene Wahl wieder an", () => {
    const html = renderHistory({ ...ZUSTAND, filter: { ...LEERER_FILTER, limit: 200 } }, "de-DE");

    assert.match(html, /<option value="200" selected>/);
    assert.doesNotMatch(html, /<option value="100" selected>/);
  });

  it("fragt genau die gewaehlte Menge ab", () => {
    assert.equal(buildQuery({ ...LEERER_FILTER, limit: 200 }).limit, 200);
    assert.equal(buildQuery({ ...LEERER_FILTER }).limit, 100);
  });

  it("faellt bei einem unbekannten Wert auf den Standard zurueck", () => {
    // Ein Filter aus einer aelteren Fassung kennt das Feld nicht.
    assert.equal(seitengroesse({}), 100);
    assert.equal(seitengroesse({ limit: 37 }), 100);
  });

  it("blaettert von der gewaehlten Menge aus weiter", () => {
    const query = buildQuery({ ...LEERER_FILTER, limit: 200 }, 200);
    assert.equal(query.offset, 200);
    assert.equal(query.limit, 200);
  });
});

describe("Typauswahl der Discovery (Issue 4)", () => {
  const HELFER = {
    input_boolean: 4,
    input_number: 3,
    input_select: 2,
    input_text: 1,
    input_datetime: 1,
    counter: 1,
    timer: 1,
    schedule: 1,
  };
  const ZAEHLER = { sensor: 51, binary_sensor: 38, light: 22, switch: 17, climate: 6, ...HELFER };

  it("bietet die Helfer an, sobald alle Typen aufgeklappt sind", () => {
    const html = renderDiscovery({
      entities: [],
      suggestions: {},
      domainCounts: ZAEHLER,
      allDomains: true,
    });
    for (const domaene of Object.keys(HELFER)) {
      assert.match(html, new RegExp(`data-domain="${domaene}"`), `${domaene} fehlt`);
    }
    assert.match(html, />Weniger Typen</);
  });

  it("zeigt zuerst die haeufigsten und nennt, wie viele noch kommen", () => {
    const html = renderDiscovery({ entities: [], suggestions: {}, domainCounts: ZAEHLER });
    assert.equal((html.match(/data-action="set-domain"/g) || []).length, 7);
    assert.match(html, /data-action="toggle-domains" aria-expanded="false">7 weitere Typen</);
  });

  it("behaelt Alle Typen als Voreinstellung", () => {
    const html = renderDiscovery({ entities: [], suggestions: {}, domainCounts: ZAEHLER });
    assert.match(html, /data-domain=""\s+aria-pressed="true">Alle Typen</);
  });

  it("haelt die getroffene Wahl sichtbar, auch wenn der Typ selten ist", () => {
    const html = renderDiscovery({
      entities: [],
      suggestions: {},
      domainCounts: ZAEHLER,
      domain: "counter",
    });
    assert.match(html, /data-domain="counter"\s+aria-pressed="true"/);
  });

  it("bietet Alle Typen genau einmal an", () => {
    // Auswahlfeld und Pillen standen nebeneinander, beide mit "Alle Typen".
    const html = renderDiscovery({ entities: [], suggestions: {}, domainCounts: ZAEHLER });
    assert.equal((html.match(/Alle Typen/g) || []).length, 1);
    assert.ok(!html.includes('data-discovery="domain"'));
  });
});

describe("Die Entity im Regel-Editor (Issue 9)", () => {
  const zustand = {
    entityId: "light.kueche_arbeitsplatte",
    entityName: "Licht Arbeitsplatte",
    rules: [],
    entwurf: null,
    states: [],
    attributes: [],
  };

  it("nennt die Entity-ID auf der Seite", () => {
    // Von hier aus laesst sich die Entity ersetzen; dafuer muss sichtbar
    // sein, welche gerade gemeint ist.
    const html = renderRules(zustand);
    assert.match(html, /light\.kueche_arbeitsplatte/);
  });

  it("setzt sie zurueckhaltend, nicht als Ueberschrift", () => {
    const html = renderRules(zustand);
    assert.match(
      html,
      /<div class="mono"[^>]*>light\.kueche_arbeitsplatte<\/div>/
    );
    assert.match(html, /<h2>Regeln für Licht Arbeitsplatte<\/h2>/);
  });

  it("kommt ohne Anzeigenamen zurecht", () => {
    const html = renderRules({ ...zustand, entityName: "" });
    assert.match(html, /<h2>Regeln für light\./);
  });

  it("maskiert die Kennung", () => {
    const html = renderRules({ ...zustand, entityId: '<img src=x onerror=alert(1)>' });
    assert.doesNotMatch(html, /<img/);
  });
});

describe("Verknuepfte Bedingungen", () => {
  /** Fenster offen, waehrend die Heizung laeuft. */
  const VERKNUEPFT = {
    rule_id: "rule_1",
    entity_id: "binary_sensor.flur_haustuer",
    kind: "state_is",
    type: "warning",
    states: ["on"],
    value_source: { kind: "state", attribute: null },
    logic: "all",
    extra_conditions: [
      {
        entity_id: "climate.wohnzimmer",
        kind: "state_is",
        states: ["heat"],
        negate: false,
        value_source: { kind: "state", attribute: null },
      },
    ],
  };

  const NAMEN = { "climate.wohnzimmer": "Heizung Wohnzimmer" };

  it("beschreibt beide Bedingungen mit dem Verknuepfungswort", () => {
    const text = beschreibung(VERKNUEPFT, NAMEN);
    assert.match(text, /Zustand ist on und Heizung Wohnzimmer: Zustand ist heat/);
  });

  it("verwendet bei 'eine genuegt' das andere Wort", () => {
    const text = beschreibung({ ...VERKNUEPFT, logic: "any" }, NAMEN);
    assert.match(text, / oder Heizung Wohnzimmer/);
  });

  it("zeigt die Kennung, wenn kein Name bekannt ist", () => {
    const text = beschreibung(VERKNUEPFT);
    assert.match(text, /climate\.wohnzimmer: Zustand ist heat/);
  });

  it("verneint eine Bedingung am Verb, wie der Editor", () => {
    // Nicht "nicht (Zustand ist home)": die Klammer las sich wie Technik, und
    // die Karten sagen dasselbe anders. "ist nicht" steht so auch im Editor.
    const text = beschreibung(
      {
        ...VERKNUEPFT,
        extra_conditions: [
          {
            entity_id: "person.alex",
            kind: "state_is",
            states: ["home"],
            negate: true,
            value_source: { kind: "state", attribute: null },
          },
        ],
      },
      { "person.alex": "Alex" }
    );
    assert.match(text, /Alex: Zustand ist nicht home/);
  });

  it("verneint einen Zahlenwert vor dem Vergleich", () => {
    const text = beschreibung(
      {
        ...VERKNUEPFT,
        extra_conditions: [
          {
            entity_id: "climate.wohnzimmer",
            kind: "numeric",
            operator: "gt",
            threshold: 23,
            negate: true,
            value_source: { kind: "attribute", attribute: "temperature" },
          },
        ],
      },
      NAMEN
    );
    assert.match(text, /temperature nicht größer als 23/);
  });

  it("hebt eine verneinte 'ist nicht' wieder auf", () => {
    const text = beschreibung({
      ...VERKNUEPFT,
      extra_conditions: [
        { entity_id: "person.alex", kind: "state_is_not", states: ["home"], negate: true, value_source: { kind: "state", attribute: null } },
      ],
    });
    assert.match(text, /person\.alex: Zustand ist home/);
  });

  it("beschreibt eine einzelne Bedingung unveraendert", () => {
    // Die Erweiterung darf an der bisherigen Darstellung nichts aendern.
    const einfach = { ...VERKNUEPFT, extra_conditions: [] };
    assert.equal(beschreibung(einfach), "Zustand ist on");
  });

  it("haengt die Zeitbedingung an die ganze Verknuepfung", () => {
    const text = beschreibung({ ...VERKNUEPFT, duration_seconds: 900 }, NAMEN);
    assert.match(text, /Zustand ist heat · länger als 15 min$/);
  });
});

describe("Regel-Editor: weitere Bedingungen", () => {
  const BASIS = {
    entityId: "binary_sensor.flur_haustuer",
    entityName: "Haustür",
    rules: [],
    states: ["on", "off"],
    attributes: [],
    candidates: [
      { entity_id: "climate.wohnzimmer", name: "Heizung Wohnzimmer" },
      { entity_id: "person.alex", name: "Alex" },
    ],
  };

  it("bietet eine neue Bedingung an, auch wenn es noch keine gibt", () => {
    const html = renderRules({ ...BASIS, entwurf: leereRegel(BASIS.entityId) });
    assert.match(html, /data-action="add-condition"/);
    // Die Verknuepfung erscheint erst, wenn es etwas zu verknuepfen gibt.
    assert.ok(!html.includes('data-action="set-logic"'));
  });

  it("zeichnet eine Bedingung samt Entity-Feld, Verknuepfung und Vorschlagsliste", () => {
    const entwurf = {
      ...leereRegel(BASIS.entityId),
      extra_conditions: [{ ...leereBedingung(), entity_id: "climate.wohnzimmer" }],
    };
    const html = renderRules({
      ...BASIS,
      entwurf,
      conditionOptions: {
        "climate.wohnzimmer": { states: ["heat", "off"], attributes: [], exists: true },
      },
    });

    assert.match(html, /data-action="set-logic" data-value="all"\s+aria-pressed="true"/);
    assert.match(html, />alle zusammen</);
    assert.match(html, />eine genügt</);
    assert.match(html, /data-cond-field="entity" data-cond-index="0"/);
    assert.match(html, /value="climate\.wohnzimmer"/);
    // Eine Zustandsbedingung verneint man ueber "ist nicht"; der Schalter
    // bleibt den Zahlenvergleichen.
    assert.ok(!html.includes('data-cond-field="negate"'));
    assert.match(html, /data-action="set-kind" data-value="state_is_not" data-index="0"/);
    assert.match(html, /data-action="remove-condition" data-index="0"/);
    // Vorschlagsliste der Entities, einmal je Formular.
    assert.match(html, /<datalist id="nc-entity-liste">/);
    assert.match(html, /Heizung Wohnzimmer/);
    // Die Zustaende der *Partner*-Entity, nicht die der eigenen.
    assert.match(html, /data-action="toggle-state" data-index="0"[^>]*data-value="heat"/);
  });

  it("nimmt fuer eine Bedingung ohne Kennung die Werte der eigenen Entity", () => {
    const entwurf = {
      ...leereRegel(BASIS.entityId),
      extra_conditions: [leereBedingung()],
    };
    const html = renderRules({ ...BASIS, entwurf });

    assert.match(html, /Diese Entity/);
    assert.match(html, /data-action="toggle-state" data-index="0"[^>]*data-value="on"/);
  });

  it("laesst eine Flanke nicht verneinen", () => {
    const entwurf = {
      ...leereRegel(BASIS.entityId),
      extra_conditions: [{ ...leereBedingung(), kind: "state_changed_to" }],
    };
    const html = renderRules({ ...BASIS, entwurf });
    assert.ok(!html.includes('data-cond-field="negate"'));
  });

  it("weist auf eine unbekannte Kennung hin", () => {
    const entwurf = {
      ...leereRegel(BASIS.entityId),
      extra_conditions: [{ ...leereBedingung(), entity_id: "climate.gibtsnicht" }],
    };
    const html = renderRules({
      ...BASIS,
      entwurf,
      conditionOptions: {
        "climate.gibtsnicht": { states: [], attributes: [], exists: false },
      },
    });
    assert.match(html, /Keine Entity mit dieser Kennung/);
  });
});

describe("Uebergabe verknuepfter Bedingungen an die API", () => {
  it("reicht Verknuepfung und Bedingungen weiter", () => {
    const regel = entwurfZuRegel({
      ...leereRegel("binary_sensor.flur_haustuer"),
      states: ["on"],
      logic: "any",
      extra_conditions: [
        {
          ...leereBedingung(),
          entity_id: "climate.wohnzimmer",
          states: ["heat"],
          negate: true,
        },
      ],
    });

    assert.equal(regel.logic, "any");
    assert.equal(regel.extra_conditions.length, 1);
    assert.equal(regel.extra_conditions[0].entity_id, "climate.wohnzimmer");
    assert.deepEqual(regel.extra_conditions[0].states, ["heat"]);
    assert.equal(regel.extra_conditions[0].negate, true);
    // Die numerische Haelfte wird geleert, sonst weist das Backend ab.
    assert.equal(regel.extra_conditions[0].threshold, null);
    assert.equal(regel.extra_conditions[0].operator, null);
  });

  it("macht aus einer leeren Kennung 'diese Entity'", () => {
    const regel = entwurfZuRegel({
      ...leereRegel("sensor.temperatur"),
      states: ["on"],
      extra_conditions: [{ ...leereBedingung(), entity_id: "  " }],
    });
    assert.equal(regel.extra_conditions[0].entity_id, null);
  });

  it("raeumt die Zustandsliste einer numerischen Bedingung weg", () => {
    const regel = entwurfZuRegel({
      ...leereRegel("sensor.temperatur"),
      states: ["on"],
      extra_conditions: [
        { ...leereBedingung(), kind: "numeric", operator: "gte", threshold: "70", states: ["alt"] },
      ],
    });

    const bedingung = regel.extra_conditions[0];
    assert.equal(bedingung.threshold, 70);
    assert.equal(bedingung.operator, "gte");
    assert.deepEqual(bedingung.states, []);
  });

  it("verneint eine Flanke nie, auch wenn der Entwurf es behauptet", () => {
    const regel = entwurfZuRegel({
      ...leereRegel("sensor.temperatur"),
      states: ["on"],
      extra_conditions: [
        { ...leereBedingung(), kind: "state_changed_to", states: ["on"], negate: true },
      ],
    });
    assert.equal(regel.extra_conditions[0].negate, false);
  });

  it("laesst eine Regel ohne weitere Bedingungen schlank", () => {
    const regel = entwurfZuRegel({ ...leereRegel("sensor.temperatur"), states: ["on"] });
    assert.equal(regel.logic, "all");
    assert.deepEqual(regel.extra_conditions, []);
  });
});

describe("HA-Systemnachrichten in den Uebersichten", () => {
  const JETZT = new Date().toISOString();

  /** Eine uebernommene Meldung von Home Assistant: ohne Entity, ohne Regel. */
  const SYSTEM = {
    event_id: "ev_system",
    source: "ha_system",
    type: "warning",
    active: true,
    start_time: JETZT,
    message: "Fehlgeschlagener Anmeldeversuch",
    entity_id: null,
    area_id: null,
  };

  const AUS_REGEL = {
    event_id: "ev_regel",
    source: "entity_rule",
    type: "info",
    active: true,
    start_time: JETZT,
    message: "Licht Arbeitsplatte an",
    entity_id: "light.kueche_arbeitsplatte",
    area_id: "kueche",
  };

  const abzeichen = (html) => (html.match(/>HA</g) || []).length;

  it("kennzeichnet die Meldung im Dashboard", () => {
    const html = renderDashboard(
      { active: [SYSTEM, AUS_REGEL], counts: { events_today: 2 } },
      "de"
    );
    assert.equal(abzeichen(html), 1);
    assert.match(html, /Fehlgeschlagener Anmeldeversuch/);
  });

  it("kennzeichnet sie in der Historie", () => {
    const html = renderHistory(
      { events: [SYSTEM, AUS_REGEL], total: 2, filter: { ...LEERER_FILTER }, areas: [] },
      "de"
    );
    assert.equal(abzeichen(html), 1);
  });

  it("laesst sich in der Historie als Herkunft auswaehlen", () => {
    const html = renderHistory(
      { events: [], total: 0, filter: { ...LEERER_FILTER }, areas: [] },
      "de"
    );
    assert.match(html, /<option value="ha_system"/);
    assert.match(html, /Systemnachricht/);
  });

  it("nennt die ganze Herkunft im Titel", () => {
    // "HA" allein erklaert nichts; der ausgeschriebene Text liegt im Titel.
    assert.match(sourceBadge(SYSTEM), /title="Systemnachricht von Home Assistant"/);
  });

  it("beschriftet nur, was der Erklaerung bedarf", () => {
    // Regeln und Automationen sind das Erwartbare und bleiben unbeschriftet.
    assert.equal(sourceBadge(AUS_REGEL), "");
    assert.equal(sourceBadge({ source: "automation" }), "");
    assert.equal(sourceBadge(undefined), "");
  });

  it("bietet keinen Klick an, wo keine Entity verknuepft ist", () => {
    const html = renderDashboard({ active: [SYSTEM], counts: {} }, "de");
    assert.ok(!html.includes("clickable"));
  });
});

describe("Maskieren in den Ansichten (Issue 15)", () => {
  it("maskiert den Namen einer Entity im Regel-Editor", () => {
    const html = renderRules({
      entityId: "sensor.a",
      entityName: "<b>fett</b>",
      rules: [],
      states: [],
    });
    assert.ok(!html.includes("<b>fett</b>"));
    assert.match(html, /&lt;b&gt;fett&lt;\/b&gt;/);
  });

  it("haelt den Verweis im Leerzustand eine Schaltflaeche", () => {
    // Die Gegenprobe zum Maskieren: gewolltes Markup bleibt Markup.
    const html = renderRuleOverview({ entities: [], rules: [] });
    assert.match(html, /<button class="link" data-nav="discovery">/);
  });

  it("maskiert den aktuellen Wert eines Attributs", () => {
    const html = renderRules({
      entityId: "sensor.a",
      entityName: "A",
      rules: [],
      states: [],
      attributes: [{ name: "mode", kind: "text", value: '<script>alert(1)</script>' }],
      entwurf: {
        entity_id: "sensor.a",
        kind: "state_is",
        type: "warning",
        states: [],
        value_source: { kind: "attribute", attribute: "mode" },
      },
    });
    assert.ok(!html.includes("<script>"));
    assert.match(html, /&lt;script&gt;/);
  });
});

describe("Meldungen von Hand deaktivieren", () => {
  const JETZT = new Date().toISOString();

  const LAUFEND = {
    event_id: "ev_laufend",
    source: "entity_rule",
    type: "warning",
    active: true,
    start_time: JETZT,
    message: "Fenster offen",
    entity_id: "binary_sensor.fenster",
    close_reason: null,
  };

  const DEAKTIVIERT = {
    event_id: "ev_deaktiviert",
    source: "entity_rule",
    type: "warning",
    active: false,
    start_time: JETZT,
    end_time: JETZT,
    duration: 120,
    message: "Fenster offen",
    entity_id: "binary_sensor.fenster",
    close_reason: "deactivated",
  };

  const BEENDET = { ...DEAKTIVIERT, event_id: "ev_beendet", close_reason: "condition_cleared" };

  it("erkennt nur von Hand Beendetes als deaktiviert", () => {
    assert.equal(deaktiviert(DEAKTIVIERT), true);
    assert.equal(deaktiviert(BEENDET), false);
    assert.equal(deaktiviert(LAUFEND), false);
    assert.equal(deaktiviert(undefined), false);
  });

  it("bietet im Dashboard an jeder laufenden Meldung das Deaktivieren an", () => {
    const html = renderDashboard({ active: [LAUFEND], counts: {} }, "de");
    assert.match(html, /data-action="deactivate-event"/);
    assert.match(html, /data-event="ev_laufend"/);
    assert.match(html, /Deaktivieren/);
  });

  it("kennzeichnet den Eintrag in der Historie und laesst ihn fortsetzen", () => {
    const html = renderHistory(
      { events: [DEAKTIVIERT], total: 1, filter: { ...LEERER_FILTER }, areas: [] },
      "de"
    );
    assert.match(html, />deaktiviert</);
    assert.match(html, /data-action="reactivate-event"/);
    assert.match(html, /Wieder aktivieren/);
    // Loeschen bleibt moeglich: ein Eintrag, zwei Wege.
    assert.match(html, /data-action="delete-event"/);
  });

  it("bietet das Fortsetzen nicht an, wo die Bedingung entfiel", () => {
    const html = renderHistory(
      { events: [BEENDET], total: 1, filter: { ...LEERER_FILTER }, areas: [] },
      "de"
    );
    assert.ok(!html.includes('data-action="reactivate-event"'));
    assert.ok(!html.includes(">deaktiviert<"));
  });

  it("laesst eine laufende Meldung in der Historie unangetastet", () => {
    // Dort gibt es weder Loeschen noch Fortsetzen: sie laeuft ja.
    const html = renderHistory(
      { events: [LAUFEND], total: 1, filter: { ...LEERER_FILTER }, areas: [] },
      "de"
    );
    assert.ok(!html.includes('data-action="reactivate-event"'));
    assert.ok(!html.includes('data-action="delete-event"'));
  });

  it("kommt mit einem Eintrag ohne Abschlussgrund zurecht", () => {
    // Aus einer aelteren Fassung: das Feld gab es noch nicht.
    const alt = { ...BEENDET };
    delete alt.close_reason;
    assert.equal(deaktiviert(alt), false);
    const html = renderHistory(
      { events: [alt], total: 1, filter: { ...LEERER_FILTER }, areas: [] },
      "de"
    );
    assert.ok(!html.includes('data-action="reactivate-event"'));
  });
});

describe("Dashboard: Kacheln als Filter", () => {
  const JETZT = new Date().toISOString();
  const basis = { source: "entity_rule", active: true, start_time: JETZT, entity_id: null };
  const AKTIV = [
    { ...basis, event_id: "a", type: "alarm", message: "Wasser im Keller", area_id: "keller" },
    { ...basis, event_id: "w", type: "warning", message: "Fenster offen" },
    { ...basis, event_id: "i", type: "info", message: "Licht an" },
  ];

  it("zeigt ohne Filter alle Dringlichkeiten", () => {
    const html = renderDashboard({ active: AKTIV, counts: {} }, "de");
    assert.match(html, /Wasser im Keller/);
    assert.match(html, /Fenster offen/);
    assert.match(html, /Licht an/);
    assert.ok(!html.includes('aria-pressed="true"'));
  });

  it("zeigt mit gewaehlter Kachel nur diese Dringlichkeit", () => {
    const html = renderDashboard({ active: AKTIV, counts: {}, filter: "alarm" }, "de");
    assert.match(html, /Wasser im Keller/);
    assert.ok(!html.includes("Fenster offen"));
    assert.ok(!html.includes("Licht an"));
    assert.match(html, /data-type="alarm"\s+aria-pressed="true"/);
  });

  it("sagt es, wenn die gewaehlte Dringlichkeit leer ist", () => {
    // Wer "Alarme" anklickt, soll lesen, dass es keine gibt -- nicht raten.
    const html = renderDashboard({ active: [AKTIV[2]], counts: {}, filter: "alarm" }, "de");
    assert.match(html, /Hier liegt gerade nichts an/);
  });

  it("uebergeht einen unbekannten Filter", () => {
    const html = renderDashboard({ active: AKTIV, counts: {}, filter: "quatsch" }, "de");
    assert.match(html, /Licht an/);
  });

  it("nennt den Raum und den Beginn der Meldung", () => {
    const html = renderDashboard(
      { active: [AKTIV[0]], counts: {}, areas: { keller: "Keller" } },
      "de"
    );
    assert.match(html, /Keller · seit /);
  });

  it("zeigt die Version nur, wenn sie mitgegeben wird", () => {
    assert.match(renderDashboard({ active: [], counts: {}, version: "9.9.9" }, "de"), /9\.9\.9/);
    assert.ok(!renderDashboard({ active: [], counts: {} }, "de").includes('class="version"'));
  });
});

describe("Historie nach Tagen", () => {
  const JETZT = new Date(2026, 10, 14, 12, 0);
  const um = (tag, stunde) => ({
    event_id: `e${tag}${stunde}`,
    start_time: new Date(2026, 10, tag, stunde, 0).toISOString(),
  });

  it("fasst die Ereignisse eines Tages zusammen", () => {
    const tage = nachTagen([um(14, 11), um(14, 9), um(13, 20), um(10, 8)], "de", JETZT);
    assert.deepEqual(
      tage.map((tag) => tag.events.length),
      [2, 1, 1]
    );
  });

  it("nennt heute und gestern beim Namen, aeltere Tage mit Datum", () => {
    const tage = nachTagen([um(14, 11), um(13, 20), um(10, 8)], "de", JETZT);
    assert.equal(tage[0].titel, "Heute");
    assert.equal(tage[1].titel, "Gestern");
    assert.match(tage[2].titel, /10\. November/);
  });

  it("bietet den Zeitraum als Umschalter an", () => {
    const html = renderHistory(
      { events: [], total: 0, filter: { ...LEERER_FILTER, zeitraum: "30" }, areas: [] },
      "de"
    );
    assert.match(html, /data-action="set-period" data-value="30"\s+aria-pressed="true"/);
    assert.match(html, /data-action="set-period" data-value="heute"\s+aria-pressed="false"/);
  });
});

describe("Regeluebersicht bei wachsendem Bestand", () => {
  const laufend = (ruleId) => ({
    event_id: `ev_${ruleId}`,
    rule_id: ruleId,
    active: true,
    start_time: new Date(Date.now() - 300000).toISOString(),
  });

  it("heftet an, was gerade meldet", () => {
    const html = renderRuleOverview({ entities: ENTITIES, rules: RULES, active: [laufend("rule_1")] });
    assert.match(html, /Meldet gerade · 1/);
    assert.match(html, /meldet seit 5 min/);
  });

  it("zeigt die Anheftung nicht, wenn nichts meldet", () => {
    const html = renderRuleOverview({ entities: ENTITIES, rules: RULES });
    assert.ok(!html.includes("Meldet gerade"));
  });

  it("filtert nach Typ", () => {
    const html = renderRuleOverview({ entities: ENTITIES, rules: RULES, filter: "info" });
    const erwartet = RULES.filter((regel) => regel.type === "info").length;
    assert.equal((html.match(/data-action="edit-rule"/g) || []).length, erwartet);
  });

  it("sucht ueber Entity und Raum", () => {
    const html = renderRuleOverview({ entities: ENTITIES, rules: RULES, search: "haustür" });
    assert.match(html, /Haustür/);
    assert.ok(!html.includes("Licht Arbeitsplatte"));
  });

  it("sagt es, wenn nichts passt", () => {
    const html = renderRuleOverview({ entities: ENTITIES, rules: RULES, search: "gibtsnicht" });
    assert.match(html, /Keine Regel passt/);
  });

  it("klappt einen Abschnitt zu und nennt seinen Inhalt", () => {
    const offen = renderRuleOverview({ entities: ENTITIES, rules: RULES });
    const zu = renderRuleOverview({
      entities: ENTITIES,
      rules: RULES,
      collapsed: { "room:Erdgeschoss": true },
    });
    assert.ok(
      (zu.match(/data-action="edit-rule"/g) || []).length <
        (offen.match(/data-action="edit-rule"/g) || []).length
    );
    assert.match(zu, /data-key="room:Erdgeschoss" aria-expanded="false"/);
    // Zugeklappt bleibt sichtbar, wie viel dahinter liegt.
    assert.match(zu, /Regeln · \d+ R(aum|äume)/);
  });

  it("klappt mit einer Vorgabe alle Abschnitte zu", () => {
    const html = renderRuleOverview({ entities: ENTITIES, rules: RULES, collapsed: { "*": true } });
    assert.equal((html.match(/data-action="edit-rule"/g) || []).length, 0);
    assert.match(html, /Alle ausklappen/);
  });

  it("zeigt in der dichten Liste je Raum ein eigenes Feld", () => {
    const html = renderRuleOverview({ entities: ENTITIES, rules: RULES, density: "list" });
    assert.match(html, /class="room-cluster"/);
    assert.equal((html.match(/data-action="edit-rule"/g) || []).length, RULES.length);
  });

  it("waehlt die dichte Liste bei grossem Bestand von selbst", () => {
    const viele = Array.from({ length: LISTE_AB + 1 }, (_, i) => ({
      ...RULES[0],
      rule_id: `viel_${i}`,
    }));
    // Meldet nichts, startet ein grosser Bestand zugeklappt.
    const html = renderRuleOverview({ entities: ENTITIES, rules: viele });
    assert.match(html, /aria-expanded="false"/);
    const offen = renderRuleOverview({ entities: ENTITIES, rules: viele, collapsed: { "*": false } });
    assert.match(offen, /class="room-cluster"/);
  });

  it("gliedert wahlweise nach Typ", () => {
    const html = renderRuleOverview({ entities: ENTITIES, rules: RULES, group: "type" });
    assert.match(html, /data-key="type:info"/);
  });

  it("schreibt die Verknuepfung als Wort vor den Baustein", () => {
    const regel = {
      ...RULES[0],
      rule_id: "rule_verknuepft",
      extra_conditions: [
        {
          entity_id: "person.alex",
          kind: "state_is",
          states: ["home"],
          negate: true,
          value_source: { kind: "state", attribute: null },
        },
      ],
    };
    const html = renderRuleOverview({
      entities: ENTITIES,
      rules: [regel],
      names: { "person.alex": "Alex" },
    });
    assert.match(html, /<span class="logic">und nicht<\/span>/);
    assert.match(html, /Alex · Zustand ist <strong>home<\/strong>/);
    assert.match(html, /2 Bedingungen/);
  });
});

describe("Discovery: Gliederung und Schnellwahl", () => {
  const TREFFER_BEREICHE = [
    { entity_id: "sensor.a", name: "A", domain: "sensor", state: "21", unit: "°C", area_name: "Bad", monitored: false, rule_count: 0, has_suggestions: false },
    { entity_id: "sensor.b", name: "B", domain: "sensor", state: "on", area_name: null, monitored: false, rule_count: 0, has_suggestions: false },
    { entity_id: "sensor.c", name: "C", domain: "sensor", state: "5", area_name: "Bad", monitored: true, rule_count: 2, has_suggestions: false },
  ];

  it("gliedert nach Bereich, Unzugeordnetes ans Ende", () => {
    const html = renderDiscovery({ entities: TREFFER_BEREICHE, suggestions: {} });
    assert.match(html, /Bad · 2 Entities/);
    assert.ok(html.indexOf("Bad · 2") < html.indexOf("Ohne Raum"));
  });

  it("zeigt den aktuellen Wert samt Einheit", () => {
    const html = renderDiscovery({ entities: TREFFER_BEREICHE, suggestions: {} });
    assert.match(html, />21 °C</);
  });

  it("bietet die haeufigsten Typen als Schnellwahl an", () => {
    const html = renderDiscovery({
      entities: [],
      suggestions: {},
      domainCounts: { sensor: 51, light: 22, switch: 0 },
      domain: "light",
    });
    assert.match(html, /data-action="set-domain" data-domain="sensor"/);
    assert.match(html, /data-domain="light"\s+aria-pressed="true"/);
    // Was nicht vorkommt, wird nicht angeboten.
    assert.ok(!html.includes('data-domain="switch"'));
  });

  it("kommt ohne Typzaehler aus", () => {
    // Ein aelteres Backend liefert sie nicht; dann gibt es keine Pillen,
    // Suche und Umschalter bleiben.
    const html = renderDiscovery({ entities: [], suggestions: {} });
    assert.ok(!html.includes('data-action="set-domain"'));
    assert.match(html, /data-discovery="search"/);
  });

  it("schaltet zwischen allen, ueberwachten und vorgeschlagenen um", () => {
    const html = renderDiscovery({ entities: [], suggestions: {}, status: "monitored" });
    assert.match(html, /data-value="monitored"\s+aria-pressed="true"/);
  });
});

describe("Dichte Liste: lange Raeume kuerzen", () => {
  const regeln = (anzahl) =>
    Array.from({ length: anzahl }, (_, i) => ({ ...RULES[0], rule_id: `r_${i}` }));

  it("laesst kurze Raeume vollstaendig", () => {
    // Bis knapp unter der Grenze lohnt der Knopf nicht: er waere selbst eine Zeile.
    const { gezeigt, verborgen } = kuerzeRaum(regeln(KUERZEN_AB - 1), new Map());
    assert.equal(gezeigt.length, KUERZEN_AB - 1);
    assert.equal(verborgen, 0);
  });

  it("kuerzt lange Raeume auf die ersten Zeilen", () => {
    const { gezeigt, verborgen } = kuerzeRaum(regeln(KUERZEN_AB + 3), new Map());
    assert.equal(gezeigt.length, ZEILEN_JE_RAUM);
    assert.equal(verborgen, KUERZEN_AB + 3 - ZEILEN_JE_RAUM);
  });

  it("verbirgt nie, was gerade meldet", () => {
    const alle = regeln(KUERZEN_AB + 3);
    const letzte = alle[alle.length - 1];
    const meldend = new Map([[letzte.rule_id, { rule_id: letzte.rule_id }]]);
    const { gezeigt, verborgen } = kuerzeRaum(alle, meldend);
    assert.ok(gezeigt.includes(letzte));
    assert.equal(gezeigt.length + verborgen, alle.length);
  });

  it("bietet an, den Rest zu zeigen, und nennt Zahl und Raum", () => {
    const html = renderRuleOverview({
      entities: ENTITIES,
      rules: regeln(KUERZEN_AB + 3),
      density: "list",
      collapsed: { "*": false },
    });
    assert.match(html, /data-action="show-all-room"/);
    assert.match(html, new RegExp(`${KUERZEN_AB + 3 - ZEILEN_JE_RAUM} weitere in Küche zeigen`));
    assert.equal((html.match(/data-action="edit-rule"/g) || []).length, ZEILEN_JE_RAUM);
  });

  it("zeigt einen aufgeklappten Raum ganz", () => {
    const html = renderRuleOverview({
      entities: ENTITIES,
      rules: regeln(KUERZEN_AB + 3),
      density: "list",
      collapsed: { "*": false },
      expandedRooms: ["room:Erdgeschoss|Küche"],
    });
    assert.ok(!html.includes('data-action="show-all-room"'));
    assert.equal((html.match(/data-action="edit-rule"/g) || []).length, KUERZEN_AB + 3);
  });

  it("kuerzt nicht, waehrend gesucht oder gefiltert wird", () => {
    // Wer sucht, will die Treffer sehen und nicht aufklappen.
    const html = renderRuleOverview({
      entities: ENTITIES,
      rules: regeln(KUERZEN_AB + 3),
      density: "list",
      collapsed: { "*": false },
      search: "arbeitsplatte",
    });
    assert.ok(!html.includes('data-action="show-all-room"'));
  });
});

describe("Discovery: Zahlen und der zweite Knopf am Vorschlag", () => {
  it("schreibt die Anzahl an die Umschalter", () => {
    const html = renderDiscovery({
      entities: [],
      suggestions: {},
      statusCounts: { all: 142, monitored: 10, suggested: 7 },
    });
    assert.match(html, />Alle 142</);
    assert.match(html, />Überwacht 10</);
    assert.match(html, />Mit Vorschlag 7</);
  });

  it("kommt ohne die Zahlen aus", () => {
    const html = renderDiscovery({ entities: [], suggestions: {} });
    assert.match(html, />Überwacht</);
  });

  it("bietet am Vorschlag beide Antworten an", () => {
    const eintrag = {
      entity_id: "sensor.bad_temperatur",
      name: "Temperatur Bad",
      domain: "sensor",
      state: "22",
      area_name: "Bad",
      monitored: false,
      rule_count: 0,
      has_suggestions: true,
    };
    const html = renderDiscovery({
      entities: [eintrag],
      suggestions: {
        "sensor.bad_temperatur": [{ key: "v1", title: "Warnung über 26 °C", type: "warning" }],
      },
    });
    assert.match(html, /data-action="accept-suggestion"[^>]*data-suggestion="v1"[^>]*>Mit dieser Regel übernehmen/s);
    assert.match(html, /class="suggestion"[\s\S]*data-action="add-entity"[^>]*>Ohne Regel übernehmen/);
  });
});

describe("Regel-Editor: viele Zustaende und Messwerte", () => {
  const basis = (states, entwurf) => ({
    entityId: "select.programm",
    entityName: "Programm",
    rules: [],
    entwurf,
    states,
    attributes: [],
  });
  const VIELE = Array.from({ length: 30 }, (_, stelle) => `programm_${stelle}`);

  it("zeichnet bis zu einer Handvoll Zustaende als Knoepfe", () => {
    const html = renderRules(basis(["a", "b", "c"], leereRegel("select.programm")));
    assert.equal((html.match(/data-action="toggle-state"/g) || []).length, 3);
  });

  it("bietet viele Zustaende als Textfeld mit Vorschlaegen an", () => {
    const html = renderRules(basis(VIELE, leereRegel("select.programm")));

    assert.ok(!html.includes('data-action="toggle-state"'));
    assert.match(html, /<input type="text" list="nc-zustaende-x" data-rule-field="states"/);
    assert.equal((html.match(/<option value="programm_/g) || []).length, 30);
    assert.match(html, /30 bekannte Zustände/);
  });

  it("beginnt bei einer messenden Entity mit dem Zahlenvergleich", () => {
    assert.equal(leereRegel("sensor.a", true).kind, "numeric");
    assert.equal(leereRegel("sensor.a").kind, "state_is");

    const html = renderRules(basis([], leereRegel("sensor.a", true)));
    assert.match(html, /data-action="set-kind" data-value="numeric"\s+aria-pressed="true"/);
    assert.match(html, /data-rule-field="threshold"/);
  });
});

describe("Filterleiste: gleich auf allen drei Seiten", () => {
  const leisten = () => [
    renderHistory({ events: [], total: 0, filter: { ...LEERER_FILTER } }, "de"),
    renderRuleOverview({ entities: ENTITIES, rules: RULES }),
    renderDiscovery({ entities: [], suggestions: {}, domainCounts: { sensor: 5 }, statusCounts: { all: 5 } }),
  ];

  it("hat ueberall dieselben vier Plaetze", () => {
    for (const html of leisten()) {
      assert.match(html, /class="card pad filterbar"/);
      const top = html.indexOf('class="bar-top"');
      const side = html.indexOf('class="bar-side"');
      const filters = html.indexOf('class="bar-filters"');
      const meta = html.indexOf('class="bar-meta"');
      assert.ok(top > 0 && top < side && side < filters && filters < meta, "Reihenfolge der Plaetze");
      // Das Suchfeld ist das erste Kind der ersten Zeile.
      assert.match(html, /class="bar-top">\s*<label class="search">/);
    }
  });

  it("nennt rechts unten ueberall die Anzahl", () => {
    for (const html of leisten()) {
      assert.match(html, /class="bar-meta">\s*<span>\d+ von \d+<\/span>/);
    }
  });

  it("fuehrt die Nebenaktion als leisen Knopf an derselben Stelle", () => {
    const [historie, regeln] = leisten();
    assert.match(historie, /class="btn quiet danger" data-action="clear-history"/);
    assert.match(regeln, /class="btn quiet" data-action="collapse-all-rules"/);
  });

  it("kennt nur noch eine Art Umschalter", () => {
    for (const html of leisten()) assert.ok(!html.includes("segmented view"));
  });
});

describe("Typ-Pillen der Discovery springen nicht", () => {
  const anfang = typPillen(null, { sensor: 1155, light: 83, switch: 153 });

  it("ordnet beim ersten Mal nach Haeufigkeit", () => {
    assert.deepEqual(anfang.order, ["sensor", "switch", "light"]);
    assert.deepEqual(anfang.widths, { sensor: 4, switch: 3, light: 2 });
  });

  it("behaelt Reihenfolge und Breite, wenn die Zahlen sich aendern", () => {
    // Beim Suchen: Licht ueberholt Sensor, Schalter faellt auf null.
    const danach = typPillen(anfang, { sensor: 2, light: 40 });
    assert.deepEqual(danach.order, ["sensor", "switch", "light"]);
    assert.deepEqual(danach.widths, { sensor: 4, switch: 3, light: 2 });
  });

  it("haengt einen neuen Typ hinten an", () => {
    const danach = typPillen(anfang, { sensor: 2, climate: 15 });
    assert.deepEqual(danach.order, ["sensor", "switch", "light", "climate"]);
  });

  it("zeichnet in dieser Reihenfolge, mit fester Zahlenbreite und ohne Luecke", () => {
    const html = renderDiscovery({
      entities: [],
      suggestions: {},
      domainCounts: { sensor: 2, light: 40 },
      domainOrder: anfang.order,
      domainWidths: anfang.widths,
    });
    const stelle = (domaene) => html.indexOf(`data-domain="${domaene}"`);
    assert.ok(stelle("sensor") < stelle("switch") && stelle("switch") < stelle("light"));
    assert.match(html, /<span class="num" style="min-width: 4ch">2<\/span>/);
    // Ein Typ ohne Treffer bleibt stehen, blass.
    assert.match(html, /class="btn filter plain none" data-action="set-domain" data-domain="switch"/);
    assert.match(html, /<span class="num" style="min-width: 3ch">0<\/span>/);
  });
});

describe("Speichern behaelt, was der Editor nicht zeigt (Code-Review)", () => {
  const stufe = {
    rule_id: "rule_s1",
    entity_id: "sensor.feuchte",
    kind: "numeric",
    type: "warning",
    operator: "gt",
    threshold: 60,
    enabled: false,
    title: "Feuchte",
    auto_end_seconds: 300,
    group_id: "group_1",
    level: 1,
  };

  it("gibt Gruppe, Stufe, Schalter, Titel und Endedauer unveraendert zurueck", () => {
    const regel = entwurfZuRegel(stufe);
    assert.equal(regel.enabled, false);
    assert.equal(regel.title, "Feuchte");
    assert.equal(regel.auto_end_seconds, 300);
    assert.equal(regel.group_id, "group_1");
    assert.equal(regel.level, 1);
  });

  it("schickt bei einer neuen Regel nichts davon mit", () => {
    const regel = entwurfZuRegel(leereRegel("sensor.feuchte"));
    for (const feld of ["enabled", "title", "auto_end_seconds", "group_id", "level"]) {
      assert.equal(feld in regel, false, feld);
    }
  });
});

