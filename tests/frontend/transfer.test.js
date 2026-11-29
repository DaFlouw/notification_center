/**
 * Export und Import von Regeln: Datei bauen, Datei pruefen, Regel fuer eine
 * andere Entity umschreiben, Vorschau zeichnen.
 */

import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { setzeSprache } from "../../custom_components/notification_center/frontend/i18n.js";
import {
  TRANSFER_FORMAT,
  TRANSFER_VERSION,
  TransferFehler,
  dateiname,
  editorKandidaten,
  exportDokument,
  fuerEntity,
  liesDatei,
} from "../../custom_components/notification_center/frontend/transfer.js";
import {
  leereRegel,
  renderRuleOverview,
  renderRules,
} from "../../custom_components/notification_center/frontend/views/rules.js";
import { renderImport } from "../../custom_components/notification_center/frontend/views/transfer.js";

before(() => setzeSprache("de"));

const FENSTER = "binary_sensor.kueche_fenster";
const BAD = "binary_sensor.bad_fenster";

const fensterregel = {
  rule_id: "rule_a",
  entity_id: FENSTER,
  kind: "state_is",
  type: "warning",
  states: ["on"],
  duration_seconds: 900,
  message_template: "{name} offen",
  logic: "all",
  extra_conditions: [
    { kind: "state_is", entity_id: "climate.kueche", states: ["heat"], negate: false },
    { kind: "state_changed_to", entity_id: FENSTER, states: ["on"], negate: false },
  ],
};

const gruppe = {
  group_id: "g1",
  entity_id: "sensor.feuchte",
  name: "Feuchte",
  rules: [
    { rule_id: "s1", entity_id: "sensor.feuchte", kind: "numeric", type: "warning", group_id: "g1", level: 1 },
    { rule_id: "s2", entity_id: "sensor.feuchte", kind: "numeric", type: "alarm", group_id: "g1", level: 2 },
  ],
};

const datei = (inhalt) => JSON.stringify({ format: TRANSFER_FORMAT, version: TRANSFER_VERSION, ...inhalt });

describe("Export", () => {
  const jetzt = new Date("2026-11-29T10:00:00Z");

  it("traegt Kopf, Zeit und Version", () => {
    const dokument = exportDokument({ rules: [fensterregel] }, { version: "1.6.0", jetzt });
    assert.equal(dokument.format, TRANSFER_FORMAT);
    assert.equal(dokument.version, TRANSFER_VERSION);
    assert.equal(dokument.exported_at, "2026-11-29T10:00:00.000Z");
    assert.equal(dokument.integration_version, "1.6.0");
    assert.deepEqual(dokument.rules, [fensterregel]);
    assert.deepEqual(dokument.groups, []);
  });

  it("fuehrt die Stufen einer mitgelieferten Gruppe nur in der Gruppe", () => {
    const dokument = exportDokument({ rules: [fensterregel, ...gruppe.rules], groups: [gruppe] }, { jetzt });
    assert.deepEqual(
      dokument.rules.map((r) => r.rule_id),
      ["rule_a"]
    );
    assert.equal(dokument.groups.length, 1);
  });

  it("macht eine Stufe ohne ihre Gruppe zur eigenen Regel", () => {
    const dokument = exportDokument({ rules: [gruppe.rules[0]] }, { jetzt });
    assert.equal(dokument.rules[0].group_id, null);
    assert.equal(dokument.rules[0].level, null);
  });

  it("benennt die Datei nach Inhalt und Tag", () => {
    assert.equal(dateiname(null, jetzt), "notification-center-regeln-2026-11-29.json");
    assert.equal(dateiname(FENSTER, jetzt), "notification-center-regel-kueche_fenster-2026-11-29.json");
  });

  it("laesst sich wieder einlesen", () => {
    const dokument = exportDokument({ rules: [fensterregel], groups: [gruppe] }, { jetzt });
    assert.deepEqual(liesDatei(JSON.stringify(dokument)), dokument);
  });
});

describe("Datei lesen", () => {
  const fehlerCode = (text) => {
    try {
      liesDatei(text);
    } catch (fehler) {
      assert.ok(fehler instanceof TransferFehler);
      return fehler.code;
    }
    return null;
  };

  it("lehnt ab, was keine Regel-Datei ist", () => {
    assert.equal(fehlerCode("{kein json"), "json");
    assert.equal(fehlerCode("[]"), "format");
    assert.equal(fehlerCode(JSON.stringify({ format: "anders", version: 1, rules: [{}] })), "format");
    assert.equal(fehlerCode(JSON.stringify({ format: TRANSFER_FORMAT, rules: [{}] })), "format");
    assert.equal(fehlerCode(datei({ version: TRANSFER_VERSION + 1, rules: [{}] })), "version");
    assert.equal(fehlerCode(datei({ rules: {} })), "format");
    assert.equal(fehlerCode(datei({ rules: [] })), "empty");
  });

  it("nimmt fehlende Gruppen als leer", () => {
    assert.deepEqual(liesDatei(datei({ rules: [fensterregel] })).groups, []);
  });

  it("bietet Einzelregeln und Stufen fuer den Editor an, sonst nichts", () => {
    const dokument = liesDatei(datei({ rules: [fensterregel, "unsinn", {}], groups: [gruppe] }));
    assert.deepEqual(
      editorKandidaten(dokument).map((r) => r.rule_id),
      ["rule_a", "s1", "s2"]
    );
  });
});

describe("Regel fuer eine andere Entity", () => {
  it("haengt Regel und Bedingungen auf die eigene Entity um, Fremdes bleibt", () => {
    const regel = fuerEntity(fensterregel, BAD);

    assert.equal(regel.entity_id, BAD);
    assert.equal(regel.extra_conditions[0].entity_id, "climate.kueche");
    // Meinte die Entity der Regel selbst: wandert mit.
    assert.equal(regel.extra_conditions[1].entity_id, "");
  });

  it("uebernimmt keine Kennung aus der Datei", () => {
    assert.equal("rule_id" in fuerEntity(fensterregel, BAD), false);
    assert.equal(fuerEntity(fensterregel, BAD, "rule_offen").rule_id, "rule_offen");
  });

  it("loest eine Stufe von ihrer Gruppe", () => {
    const regel = fuerEntity(gruppe.rules[1], "sensor.anders");
    assert.equal("group_id" in regel, false);
    assert.equal("level" in regel, false);
  });

  it("veraendert die Regel aus der Datei nicht", () => {
    const vorher = structuredClone(fensterregel);
    const regel = fuerEntity(fensterregel, BAD);
    regel.states.push("off");
    regel.extra_conditions[0].states.push("cool");
    assert.deepEqual(fensterregel, vorher);
  });
});

describe("Knoepfe fuer Export und Import", () => {
  const editor = (entwurf, mehr = {}) =>
    renderRules({ entityId: FENSTER, entityName: "Küchenfenster", rules: [], entwurf, states: ["on", "off"], ...mehr });

  it("stehen im Editor, mit Dateifeld", () => {
    const html = editor(leereRegel(FENSTER));
    assert.match(html, /data-action="export-rule"/);
    assert.match(html, /data-action="pick-import" data-target="editor"/);
    assert.match(html, /<input type="file" accept="application\/json,\.json" data-import="editor" hidden>/);
  });

  it("zeigen nach dem Laden, dass noch nichts gespeichert ist", () => {
    assert.match(editor(leereRegel(FENSTER), { importHinweis: true }), /class="notice" role="status">Aus der Datei/);
    assert.doesNotMatch(editor(leereRegel(FENSTER)), /class="notice"/);
  });

  it("lassen bei mehreren Regeln waehlen", () => {
    const html = editor(leereRegel(FENSTER), { importAuswahl: [fensterregel, gruppe.rules[0]] });
    assert.match(html, /Die Datei enthält 2 Regeln/);
    assert.equal((html.match(/data-action="choose-import-rule"/g) || []).length, 2);
    assert.match(html, /data-action="choose-import-rule" data-index="1"/);
    assert.match(html, /data-action="cancel-import-choice"/);
  });

  it("stehen unter der Regeluebersicht", () => {
    const html = renderRuleOverview({ entities: [], rules: [fensterregel] });
    assert.match(html, /class="footer-link end"/);
    assert.match(html, /data-action="export-rules"/);
    assert.match(html, /data-action="pick-import" data-target="overview"/);
    assert.match(html, /data-import="overview"/);
  });

  it("bieten ohne Regeln nur den Import an", () => {
    const html = renderRuleOverview({ entities: [], rules: [] });
    assert.match(html, /data-action="pick-import" data-target="overview"/);
    assert.doesNotMatch(html, /data-action="export-rules"/);
  });

  it("melden einen abgeschlossenen Import oben in der Uebersicht", () => {
    const html = renderRuleOverview({ entities: [], rules: [fensterregel], notice: "3 Regeln importiert" });
    assert.ok(html.indexOf('class="notice"') < html.indexOf('class="card pad filterbar"'));
  });
});

describe("Vorschau eines Imports", () => {
  const plan = {
    counts: { new: 1, duplicate: 1, missing_entity: 1, invalid: 1 },
    rule_count: 3,
    adopt: [FENSTER],
    items: [
      { index: 0, kind: "rule", status: "duplicate", entity_id: FENSTER, rule: fensterregel },
      { index: 1, kind: "rule", status: "invalid", entity_id: null, error: "Feld fehlt: kind" },
      { index: 2, kind: "rule", status: "missing_entity", entity_id: "light.weg", missing: ["light.weg"], rule: { ...fensterregel, entity_id: "light.weg" } },
      { index: 0, kind: "group", status: "new", entity_id: "sensor.feuchte", group: gruppe },
    ],
  };
  const names = { [FENSTER]: "Küchenfenster" };

  it("zaehlt je Ausgang und nennt, was mit uebernommen wird", () => {
    const html = renderImport({ datei: "regeln.json", plan, names });
    assert.match(html, /<span class="pill ok">1 neu<\/span>/);
    assert.match(html, /<span class="pill">1 schon vorhanden<\/span>/);
    assert.match(html, /<span class="badge uncertain">1 Entity fehlt<\/span>/);
    assert.match(html, /<span class="pill alarm">1 ungültig<\/span>/);
    assert.match(html, /Dabei in die Überwachung übernommen: Küchenfenster/);
    assert.match(html, /regeln\.json/);
  });

  it("ordnet nach Ausgang: neu zuerst", () => {
    const html = renderImport({ plan, names });
    const reihenfolge = [...html.matchAll(/data-status="([a-z_]+)"/g)].map((m) => m[1]);
    assert.deepEqual(reihenfolge, ["new", "duplicate", "missing_entity", "invalid"]);
  });

  it("sagt je Eintrag, warum", () => {
    const html = renderImport({ plan, names });
    assert.match(html, /Eskalationsgruppe »Feuchte« · 2 Stufen/);
    assert.match(html, /Gibt es hier nicht: light\.weg/);
    assert.match(html, /Feld fehlt: kind/);
    assert.match(html, /Küchenfenster/);
  });

  it("nennt die Zahl der Regeln auf dem Knopf, Gruppenstufen eingerechnet", () => {
    const html = renderImport({ plan, names });
    assert.match(html, /data-action="apply-import" >3 Regeln importieren</);
  });

  it("sperrt den Knopf, wenn nichts zu importieren ist", () => {
    const html = renderImport({ plan: { ...plan, rule_count: 0 }, names });
    assert.match(html, /data-action="apply-import" disabled>Nichts zu importieren</);
  });

  it("maskiert, was aus der Datei kommt", () => {
    const boese = {
      ...plan,
      items: [{ index: 0, kind: "rule", status: "invalid", entity_id: "<b>x</b>", error: "<img src=x>" }],
    };
    const html = renderImport({ datei: "<script>.json", plan: boese, names: {} });
    assert.doesNotMatch(html, /<img|<script|<b>x/);
  });
});
