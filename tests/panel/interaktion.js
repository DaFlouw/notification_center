/**
 * Bedienungstests des Panels: Schaltflaechen, Filter, Eingabefelder.
 *
 * Geprueft wird beides -- was die Oberflaeche anzeigt und **welches Kommando
 * sie mit welchen Parametern abschickt**. Das zweite ist der eigentliche
 * Zweck: die Naht zwischen Bedienung und Backend hat sich als die Stelle
 * erwiesen, an der Fehler unbemerkt bleiben.
 *
 * Was das Backend aus den Kommandos macht, steht nicht hier. Das ist in
 * `SYSTEMTESTS.md`, Abschnitte A bis J, gegen eine laufende Instanz geprueft.
 */

import { MASSE, alsRgb, farbe } from "./konzept.js";

const P = () => window.__panel;
const SR = () => window.__panel.shadowRoot;

const warte = (ms) => new Promise((r) => setTimeout(r, ms));

/** Laesst angestossene Aufrufe und das Neuzeichnen zur Ruhe kommen. */
const ruhe = async () => {
  await warte(40);
  await warte(40);
};

/** Wartezeit ueber die Entprellung der Eingabefelder hinaus (500 ms). */
const nachEntprellung = () => warte(750);

const marke = () => window.__protokoll.length;
const seither = (ab) => window.__protokoll.slice(ab);
const letztes = (ab, kommando) =>
  seither(ab)
    .filter((e) => e.kommando === kommando)
    .pop();
const anzahl = (ab, kommando) => seither(ab).filter((e) => e.kommando === kommando).length;

function pruefe(bedingung, meldung) {
  if (!bedingung) throw new Error(meldung);
}

function gleich(ist, soll, was) {
  const a = JSON.stringify(ist);
  const b = JSON.stringify(soll);
  if (a !== b) throw new Error(`${was}: ${a} statt ${b}`);
}

function element(auswahl, index = 0) {
  const treffer = SR().querySelectorAll(auswahl);
  if (!treffer[index]) throw new Error(`Element fehlt: ${auswahl} [${index}]`);
  return treffer[index];
}

/**
 * Wartet, bis ein Element da ist, statt auf eine feste Zeit zu setzen.
 *
 * Eine Aktion kann eine oder zwei Abfragen nach sich ziehen, je nachdem, was
 * schon geladen ist. Eine feste Wartezeit trifft mal zu, mal nicht, und der
 * Test wird launisch.
 */
async function bisSichtbar(auswahl, grenze = 2000) {
  const ende = Date.now() + grenze;
  for (;;) {
    const treffer = SR().querySelector(auswahl);
    if (treffer) return treffer;
    if (Date.now() > ende) throw new Error(`erschien nicht: ${auswahl}`);
    await warte(20);
  }
}

async function klick(auswahl, index = 0) {
  element(auswahl, index).click();
  await ruhe();
}

/** Setzt ein Auswahlfeld und meldet die Aenderung wie ein Anwender. */
async function waehle(auswahl, wert) {
  const feld = element(auswahl);
  feld.value = wert;
  feld.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  await ruhe();
}

/** Tippt in ein Textfeld. */
async function tippe(auswahl, wert) {
  const feld = element(auswahl);
  feld.value = wert;
  feld.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
}

async function seite(id) {
  await klick(`nav button[data-page="${id}"]`);
  await bisSichtbar(`nav button[data-page="${id}"][aria-current="page"]`);
}

/** Legt eine Datei in ein Dateifeld, als haette man sie gewaehlt. */
async function waehleDatei(auswahl, inhalt, name = "regeln.json") {
  const feld = element(auswahl);
  const uebergabe = new DataTransfer();
  uebergabe.items.add(new File([inhalt], name, { type: "application/json" }));
  feld.files = uebergabe.files;
  feld.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  await ruhe();
  await ruhe();
}

/**
 * Faengt ein Herunterladen ab und liefert Dateiname und Inhalt.
 *
 * Das Panel laedt ueber einen unsichtbaren Verweis mit ``download``; dessen
 * Klick wird hier abgefangen, statt eine Datei zu speichern.
 */
async function fangeDownload(handlung) {
  const original = HTMLAnchorElement.prototype.click;
  let gefangen = null;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) gefangen = { name: this.download, adresse: this.href };
    else original.call(this);
  };
  try {
    await handlung();
    await ruhe();
  } finally {
    HTMLAnchorElement.prototype.click = original;
  }
  if (!gefangen) throw new Error("es wurde nichts heruntergeladen");
  const text = await (await fetch(gefangen.adresse)).text();
  return { name: gefangen.name, daten: JSON.parse(text) };
}

const REGELDATEI = (rules) =>
  JSON.stringify({ format: "notification_center.rules", version: 1, rules, groups: [] });

/** Oeffnet den Regel-Editor einer Entity mit zwei Regeln. */
const HEIZUNG = "climate.schlafzimmer_heizung";
const REGEL_NUMERISCH = "rule_klima_temp";
const REGEL_ZUSTAND = "rule_klima_modus";

async function oeffneEditor(regelId = REGEL_NUMERISCH) {
  await seite("rules");
  await bisSichtbar(`[data-action="edit-rule"][data-rule="${regelId}"]`);
  await klick(`[data-action="edit-rule"][data-rule="${regelId}"]`);
  await bisSichtbar(".editor-head");
}

// ---------------------------------------------------------------------------
// HMI: Farben und Masse nach dem Konzept (docs/UI-KONZEPT.md, konzept.js)
// ---------------------------------------------------------------------------

/** Faehrt die Ansicht an, auf der ein Messpunkt liegt. */
async function zurAnsicht(name) {
  if (name === "editor") {
    await oeffneEditor("rule_fenster_heizung");
    return;
  }
  if (name === "vorschlag") {
    await seite("discovery");
    if (!SR().querySelector(".entity-item.open")) {
      await klick('[data-action="show-suggestions"]');
      await bisSichtbar(".suggestion");
    }
    return;
  }
  await seite(name);
  if (name === "discovery" && SR().querySelector(".entity-item.open")) {
    await klick('.entity-item.open [data-action="show-suggestions"]');
  }
}

/** Der Sollwert in der Schreibweise von ``getComputedStyle``. */
function sollwert(eigenschaft, angabe, dunkel) {
  if (angabe.startsWith("#")) return alsRgb(angabe);
  // "dashed" ist ein Schluesselwort *und* der Name einer Farbe; was gemeint
  // ist, sagt die Eigenschaft.
  if (eigenschaft.endsWith("-style")) return angabe;
  if (/^[a-z-]+$/.test(angabe)) return alsRgb(farbe(angabe, dunkel));
  return angabe;
}

/** Misst einen Messpunkt nach und sammelt alle Abweichungen. */
function messe(punkt, dunkel) {
  const ziel = punkt.auswahl === ":host" ? P() : SR().querySelector(punkt.auswahl);
  if (!ziel) throw new Error(`Element fehlt: ${punkt.auswahl}`);
  const stil = getComputedStyle(ziel);
  const abweichungen = [];
  for (const [eigenschaft, angabe] of Object.entries(punkt.soll)) {
    const soll = sollwert(eigenschaft, angabe, dunkel);
    const ist = stil.getPropertyValue(eigenschaft);
    if (ist !== soll) abweichungen.push(`${eigenschaft}: ${ist} statt ${soll}`);
  }
  if (abweichungen.length) throw new Error(abweichungen.join("; "));
}

/** Aus jedem Messpunkt des Konzepts ein Fall, hell gemessen und dunkel. */
const HMI_FAELLE = MASSE.map((punkt) => ({
  id: punkt.id,
  titel: `Konzept: ${punkt.was} (${punkt.seite})`,
  async fn() {
    // Die Masse des Konzepts gelten fuer den Desktop. Auf dem Handy weicht
    // die Gestaltung mit Absicht ab (kompakte Kacheln, Reiter als Raster);
    // dort prueft L94 den Aufbau.
    if (matchMedia("(max-width: 760px)").matches) return;
    await zurAnsicht(punkt.seite);
    const hass = P().hass;
    try {
      messe(punkt, false);
      P().hass = { ...hass, themes: { darkMode: true } };
      await ruhe();
      try {
        messe(punkt, true);
      } catch (fehler) {
        throw new Error(`dunkel -- ${fehler.message}`);
      }
    } finally {
      P().hass = hass;
      if (punkt.seite === "editor") await klick('[data-action="cancel-rule"]');
    }
  },
}));

// ---------------------------------------------------------------------------

const FAELLE = [
  // -- Navigation ---------------------------------------------------------
  {
    id: "L1",
    titel: "Die vier Reiter wechseln die Seite und markieren den aktiven",
    async fn() {
      for (const [id, ueberschrift] of [
        ["history", "Alle Typen"],
        ["rules", "Regeln"],
        ["discovery", "Alle Typen"],
        ["dashboard", "Ereignisse heute"],
      ]) {
        await seite(id);
        const aktiv = SR().querySelector('nav button[aria-current="page"]');
        pruefe(aktiv, `${id}: kein Reiter markiert`);
        gleich(aktiv.dataset.page, id, `${id}: markierter Reiter`);
        pruefe(window.__text().includes(ueberschrift), `${id}: Inhalt fehlt`);
      }
    },
  },
  {
    id: "L2",
    titel: "Der Verweis 'Historie' im Dashboard fuehrt zur Historie",
    async fn() {
      await seite("dashboard");
      await klick('[data-action="show-today"]');
      gleich(
        SR().querySelector('nav button[aria-current="page"]').dataset.page,
        "history",
        "Seite nach dem Verweis"
      );
    },
  },
  {
    id: "L3",
    titel: "'Alle Regeln' fuehrt aus dem Editor zurueck und laedt neu",
    async fn() {
      await oeffneEditor();
      const ab = marke();
      await klick('[data-action="back-to-rules"]');
      gleich(
        SR().querySelector('nav button[aria-current="page"]').dataset.page,
        "rules",
        "Seite nach dem Zurueck"
      );
      pruefe(letztes(ab, "get_config"), "Uebersicht wurde nicht neu geladen");
    },
  },

  // -- Dashboard ----------------------------------------------------------
  {
    id: "L4",
    titel: "Eine Meldung mit Entity oeffnet die Detailansicht",
    async fn() {
      await seite("dashboard");
      window.__ereignisse.length = 0;
      await klick(".row.clickable");
      const ereignis = window.__ereignisse.pop();
      pruefe(ereignis, "kein hass-more-info gemeldet");
      pruefe(ereignis.detail.entityId, "keine Entity im Ereignis");
    },
  },
  {
    id: "L5",
    titel: "Anklickbar ist jede Meldung mit einer Entity",
    async fn() {
      await seite("dashboard");
      const alle = [...SR().querySelectorAll("main .row")];
      const mitEntity = alle.filter((zeile) => zeile.dataset.entity).length;
      const klickbar = alle.filter((zeile) => zeile.classList.contains("clickable")).length;
      // Eine Systemnachricht von Home Assistant traegt keine Entity; ein
      // Klick darauf koennte nichts oeffnen und wird deshalb nicht angeboten.
      gleich(klickbar, mitEntity, "anklickbare Zeilen");
      pruefe(klickbar < alle.length, "die Systemnachricht bleibt ohne Klickziel");
    },
  },

  // -- Filter der Historie ------------------------------------------------
  {
    id: "L6",
    titel: "Filter Typ schickt 'types' mit",
    async fn() {
      await seite("history");
      const ab = marke();
      await waehle('[data-filter="typ"]', "alarm");
      gleich(letztes(ab, "get_history").nachricht.types, ["alarm"], "types");
    },
  },
  {
    id: "L7",
    titel: "Filter Quelle schickt 'sources' mit",
    async fn() {
      await seite("history");
      const ab = marke();
      await waehle('[data-filter="quelle"]', "automation");
      gleich(letztes(ab, "get_history").nachricht.sources, ["automation"], "sources");
    },
  },
  {
    id: "L8",
    titel: "Filter Bereich schickt 'area_ids' mit",
    async fn() {
      await seite("history");
      const ab = marke();
      await waehle('[data-filter="bereich"]', "kueche");
      gleich(letztes(ab, "get_history").nachricht.area_ids, ["kueche"], "area_ids");
    },
  },
  {
    id: "L9",
    titel: "Filter Zeitraum setzt 'start', 'Alle' laesst es weg",
    async fn() {
      await seite("history");
      let ab = marke();
      await klick('[data-action="set-period"][data-value="heute"]');
      const heute = letztes(ab, "get_history").nachricht.start;
      pruefe(heute, "heute: kein start");
      pruefe(new Date(heute).getHours() === 0 || heute.includes("T"), "heute: kein Zeitpunkt");

      ab = marke();
      await klick('[data-action="set-period"][data-value="30"]');
      const dreissig = letztes(ab, "get_history").nachricht.start;
      pruefe(new Date(dreissig) < new Date(heute), "30 Tage liegt nicht vor heute");

      ab = marke();
      await klick('[data-action="set-period"][data-value="alle"]');
      pruefe(!("start" in letztes(ab, "get_history").nachricht), "Alle: start wurde mitgeschickt");
    },
  },
  {
    id: "L10",
    titel: "Filter Seitengroesse setzt 'limit' und beginnt von vorn",
    async fn() {
      await seite("history");
      const ab = marke();
      await waehle('[data-filter="umfang"]', "200");
      const nachricht = letztes(ab, "get_history").nachricht;
      gleich(nachricht.limit, 200, "limit");
      gleich(nachricht.offset, 0, "offset");
      gleich(element('[data-filter="umfang"]').value, "200", "Auswahl nach dem Neuzeichnen");
    },
  },
  {
    id: "L11",
    titel: "Das Suchfeld fragt entprellt und mit 'search' ab",
    async fn() {
      await seite("history");
      const ab = marke();
      await tippe('[data-filter="suche"]', "Kueche");
      gleich(anzahl(ab, "get_history"), 0, "Abfragen sofort nach dem Tippen");
      await nachEntprellung();
      gleich(letztes(ab, "get_history").nachricht.search, "Kueche", "search");
    },
  },
  {
    id: "L12",
    titel: "Mehrere Filter wirken gemeinsam",
    async fn() {
      await seite("history");
      await waehle('[data-filter="typ"]', "alarm");
      await waehle('[data-filter="bereich"]', "flur");
      const ab = marke();
      await waehle('[data-filter="quelle"]', "entity_rule");
      const nachricht = letztes(ab, "get_history").nachricht;
      gleich(nachricht.types, ["alarm"], "types");
      gleich(nachricht.area_ids, ["flur"], "area_ids");
      gleich(nachricht.sources, ["entity_rule"], "sources");
    },
  },
  {
    id: "L13",
    titel: "Die leere Auswahl eines Filters entfernt ihn wieder",
    async fn() {
      await seite("history");
      await waehle('[data-filter="typ"]', "alarm");
      const ab = marke();
      await waehle('[data-filter="typ"]', "");
      pruefe(!("types" in letztes(ab, "get_history").nachricht), "types blieb gesetzt");
    },
  },
  {
    id: "L14",
    titel: "'Weitere laden' blaettert mit dem Versatz der geladenen Menge",
    async fn() {
      await seite("history");
      const geladen = SR().querySelectorAll("main .row").length;
      const ab = marke();
      await klick('[data-action="load-more"]');
      gleich(letztes(ab, "get_history").nachricht.offset, geladen, "offset");
    },
  },
  {
    id: "L15",
    titel: "Das Kreuz an einer Zeile loescht genau dieses Ereignis",
    async fn() {
      await seite("history");
      const knopf = element('[data-action="delete-event"]');
      const kennung = knopf.dataset.event;
      window.__confirmAntwort = true;
      const ab = marke();
      knopf.click();
      await ruhe();
      gleich(letztes(ab, "delete_event").nachricht.event_id, kennung, "event_id");
      pruefe(letztes(ab, "get_history"), "Liste wurde nicht neu geladen");
    },
  },
  {
    id: "L16",
    titel: "Aktive Ereignisse tragen kein Loeschkreuz",
    async fn() {
      await seite("history");
      const zeilen = [...SR().querySelectorAll("main .row")];
      // Am Kennzeichen erkannt, nicht am Wort: "deaktiviert" enthaelt es auch.
      const aktive = zeilen.filter((z) => z.querySelector(".pill.ok"));
      pruefe(aktive.length > 0, "keine aktiven Zeilen in den Testdaten");
      for (const zeile of aktive) {
        pruefe(
          !zeile.querySelector('[data-action="delete-event"]'),
          "aktive Zeile bietet ein Loeschkreuz an"
        );
      }
    },
  },
  {
    id: "L17",
    titel: "'Alle loeschen' fragt nach und bricht auf Abbruch folgenlos ab",
    async fn() {
      await seite("history");
      window.__dialoge.length = 0;
      window.__confirmAntwort = false;
      const ab = marke();
      await klick('[data-action="clear-history"]');
      window.__confirmAntwort = true;
      pruefe(window.__dialoge.some((d) => d.art === "confirm"), "es wurde nicht nachgefragt");
      gleich(anzahl(ab, "clear_history"), 0, "Aufrufe trotz Abbruch");
    },
  },
  {
    id: "L18",
    titel: "'Alle loeschen' loescht nach Bestaetigung",
    async fn() {
      await seite("history");
      window.__confirmAntwort = true;
      const ab = marke();
      await klick('[data-action="clear-history"]');
      gleich(anzahl(ab, "clear_history"), 1, "Aufrufe");
      pruefe(letztes(ab, "get_history"), "Liste wurde nicht neu geladen");
    },
  },

  // -- Regeluebersicht ----------------------------------------------------
  {
    id: "L19",
    titel: "'Bearbeiten' oeffnet den Editor mit genau dieser Regel",
    async fn() {
      await oeffneEditor(REGEL_ZUSTAND);
      pruefe(window.__text().includes("Heizung Schlafzimmer"), "falsche Entity");
      gleich(
        element('[data-action="delete-rule"]').dataset.rule,
        REGEL_ZUSTAND,
        "die offene Regel"
      );
      gleich(element('[data-rule-field="states"]').value, "idle, heating", "ihre Zustaende");
      pruefe(!SR().querySelector('[data-action="edit-rule"]'), "die Liste steht noch daneben");
    },
  },
  {
    id: "L20",
    titel: "'Loeschen' fragt nach und bricht auf Abbruch folgenlos ab",
    async fn() {
      await seite("rules");
      window.__dialoge.length = 0;
      window.__confirmAntwort = false;
      const ab = marke();
      await klick('[data-action="delete-rule"]');
      window.__confirmAntwort = true;
      pruefe(window.__dialoge.some((d) => d.art === "confirm"), "es wurde nicht nachgefragt");
      gleich(anzahl(ab, "delete_rule"), 0, "Aufrufe trotz Abbruch");
    },
  },
  {
    id: "L21",
    titel: "'Loeschen' schickt nach Bestaetigung die richtige Regel",
    async fn() {
      await seite("rules");
      const knopf = element('[data-action="delete-rule"]');
      const kennung = knopf.dataset.rule;
      window.__confirmAntwort = true;
      const ab = marke();
      knopf.click();
      await ruhe();
      gleich(letztes(ab, "delete_rule").nachricht.rule_id, kennung, "rule_id");
    },
  },

  // -- Regel-Editor -------------------------------------------------------
  {
    id: "L22",
    titel: "'Regel erstellen' oeffnet einen leeren Editor",
    async fn() {
      await oeffneEditor();
      await klick('[data-action="cancel-rule"]');
      await klick('[data-action="new-rule"]');
      await bisSichtbar(".editor-head");
      gleich(
        element('[data-action="set-kind"][aria-pressed="true"]').dataset.value,
        "state_is",
        "Bedingung"
      );
      gleich(
        element('[data-action="set-type"][aria-pressed="true"]').dataset.value,
        "warning",
        "Typ"
      );
      gleich(element('[data-rule-field="message"]').value, "", "Meldungstext");
      pruefe(!SR().querySelector('[data-action="delete-rule"]'), "eine neue Regel bietet Loeschen an");
    },
  },
  {
    id: "L23",
    titel: "Die Bedingung schaltet zwischen Zustands- und Wertfeldern um",
    async fn() {
      await oeffneEditor();
      await klick('[data-action="cancel-rule"]');
      await klick('[data-action="new-rule"]');
      await bisSichtbar(".editor-head");
      pruefe(SR().querySelector('[data-action="toggle-state"]'), "Zustaende fehlen");
      await klick('[data-action="set-kind"][data-value="numeric"]');
      pruefe(SR().querySelector('[data-rule-field="operator"]'), "Vergleichsfeld fehlt");
      pruefe(SR().querySelector('[data-rule-field="threshold"]'), "Schwellenfeld fehlt");
      pruefe(!SR().querySelector('[data-action="toggle-state"]'), "Zustaende blieben stehen");
      await klick('[data-action="set-kind"][data-value="state_is"]');
      pruefe(SR().querySelector('[data-action="toggle-state"]'), "Zustaende kamen nicht zurueck");
    },
  },
  {
    id: "L24",
    titel: "Die Wertquelle laesst sich auf ein Attribut umstellen",
    async fn() {
      await oeffneEditor();
      const feld = element('[data-rule-field="source"]');
      const attribut = [...feld.options].find((o) => o.value === "temperature");
      pruefe(attribut, "das Attribut steht nicht zur Auswahl");
      await waehle('[data-rule-field="source"]', "temperature");
      const ab = marke();
      await klick('[data-action="save-rule"]');
      const regel = letztes(ab, "save_rule").nachricht.rule;
      gleich(regel.value_source, { kind: "attribute", attribute: "temperature" }, "value_source");
      // Kein Zuruecksetzen des Feldes: Speichern schliesst das Formular. Jeder
      // Fall oeffnet den Editor ohnehin neu.
      pruefe(!SR().querySelector('[data-rule-field="source"]'), "das Formular blieb nach dem Speichern offen");
    },
  },
  {
    id: "L25",
    titel: "Vergleich und Schwelle wandern als Zahl in die Regel",
    async fn() {
      await oeffneEditor();
      await waehle('[data-rule-field="operator"]', "lt");
      await tippe('[data-rule-field="threshold"]', "12.5");
      const ab = marke();
      await klick('[data-action="save-rule"]');
      const regel = letztes(ab, "save_rule").nachricht.rule;
      gleich(regel.operator, "lt", "operator");
      gleich(regel.threshold, 12.5, "threshold");
      pruefe(typeof regel.threshold === "number", "Schwelle ist keine Zahl");
    },
  },
  {
    id: "L26",
    titel: "Angeklickte Zustaende landen als Liste in der Regel",
    async fn() {
      // Eine Regel auf den Zustand selbst: nur dort gibt es Knoepfe. Bei einem
      // Attribut als Quelle kennt niemand die moeglichen Werte vorab.
      await oeffneEditor("rule_kuechenfenster");
      // Alles anwaehlen, was noch nicht gewaehlt ist.
      for (;;) {
        const offen = SR().querySelector('[data-action="toggle-state"][aria-pressed="false"]');
        if (!offen) break;
        offen.click();
        await ruhe();
      }
      const alle = [...SR().querySelectorAll('[data-action="toggle-state"]')].map(
        (knopf) => knopf.dataset.value
      );
      pruefe(alle.length > 1, "zu wenige Zustaende in den Testdaten");
      const ab = marke();
      await klick('[data-action="save-rule"]');
      gleich(
        [...letztes(ab, "save_rule").nachricht.rule.states].sort(),
        [...alle].sort(),
        "states"
      );
    },
  },
  {
    id: "L27",
    titel: "Der Meldungstext zeichnet nicht neu, damit der Fokus bleibt",
    async fn() {
      await oeffneEditor();
      const feld = element('[data-rule-field="message"]');
      feld.focus();
      await tippe('[data-rule-field="message"]', "Neuer Text {value}");
      await ruhe();
      pruefe(
        SR().activeElement === element('[data-rule-field="message"]'),
        "der Fokus ist beim Tippen verlorengegangen"
      );
      const ab = marke();
      await klick('[data-action="save-rule"]');
      gleich(
        letztes(ab, "save_rule").nachricht.rule.message_template,
        "Neuer Text {value}",
        "message_template"
      );
    },
  },
  {
    id: "L28",
    titel: "Hysterese und Wartezeit wandern in die Regel",
    async fn() {
      await oeffneEditor();
      await tippe('[data-rule-field="release"]', "7");
      await klick('[data-action="set-duration"][data-value="15"]');
      gleich(element('[data-rule-field="duration"]').value, "15", "Minutenfeld folgt dem Knopf");
      const ab = marke();
      await klick('[data-action="save-rule"]');
      const regel = letztes(ab, "save_rule").nachricht.rule;
      gleich(regel.release_threshold, 7, "release_threshold");
      gleich(regel.duration_seconds, 900, "duration_seconds (15 Minuten)");
    },
  },
  {
    id: "L29",
    titel: "'Speichern' behaelt die Kennung einer bestehenden Regel",
    async fn() {
      await oeffneEditor();
      const ab = marke();
      await klick('[data-action="save-rule"]');
      gleich(letztes(ab, "save_rule").nachricht.rule.rule_id, REGEL_NUMERISCH, "rule_id");
    },
  },
  {
    id: "L30",
    titel: "'Abbrechen' schliesst das Formular ohne Kommando",
    async fn() {
      await oeffneEditor();
      const ab = marke();
      await klick('[data-action="cancel-rule"]');
      gleich(anzahl(ab, "save_rule"), 0, "Speicheraufrufe");
      pruefe(!SR().querySelector(".editor-head"), "der Editor steht noch");
    },
  },
  {
    id: "L31",
    titel: "'Entity ersetzen' fragt nach und bricht ohne Eingabe ab",
    async fn() {
      await oeffneEditor();
      await klick('[data-action="cancel-rule"]');
      await bisSichtbar('[data-action="replace-entity"]');
      window.__dialoge.length = 0;
      window.__promptAntwort = null;
      const ab = marke();
      await klick('[data-action="replace-entity"]');
      pruefe(window.__dialoge.some((d) => d.art === "prompt"), "es wurde nicht nachgefragt");
      gleich(anzahl(ab, "replace_entity"), 0, "Aufrufe trotz Abbruch");
    },
  },
  {
    id: "L32",
    titel: "'Entity ersetzen' schickt alte und neue Kennung, ohne Leerzeichen",
    async fn() {
      await oeffneEditor();
      await klick('[data-action="cancel-rule"]');
      await bisSichtbar('[data-action="replace-entity"]');
      window.__promptAntwort = "  switch.neue_entity  ";
      const ab = marke();
      await klick('[data-action="replace-entity"]');
      window.__promptAntwort = null;
      const nachricht = letztes(ab, "replace_entity").nachricht;
      gleich(nachricht.old_entity_id, HEIZUNG, "old_entity_id");
      gleich(nachricht.new_entity_id, "switch.neue_entity", "new_entity_id");
    },
  },

  {
    id: "L47",
    titel: "Der Ersetzen-Dialog nennt die aktuelle Entity (Issue 9)",
    async fn() {
      await oeffneEditor();
      await klick('[data-action="cancel-rule"]');
      await bisSichtbar('[data-action="replace-entity"]');
      window.__dialoge.length = 0;
      window.__promptAntwort = null;
      await klick('[data-action="replace-entity"]');
      const dialog = window.__dialoge.find((d) => d.art === "prompt");
      pruefe(dialog, "es wurde nicht nachgefragt");
      pruefe(dialog.text.includes(HEIZUNG), "der Dialog nennt die aktuelle Entity nicht");
    },
  },
  {
    id: "L48",
    titel: "Die Seite des Editors zeigt die aktuelle Entity (Issue 9)",
    async fn() {
      await oeffneEditor();
      pruefe(window.__text().includes(HEIZUNG), "die Entity-ID fehlt auf der Seite");
    },
  },
  {
    id: "L49",
    titel: "Die unveraendert bestaetigte Entity loest kein Ersetzen aus",
    async fn() {
      await oeffneEditor();
      await klick('[data-action="cancel-rule"]');
      await bisSichtbar('[data-action="replace-entity"]');
      // Die aktuelle Kennung steht als Vorgabe im Feld; wer nur bestaetigt,
      // will nichts ersetzen.
      window.__promptAntwort = HEIZUNG;
      const ab = marke();
      await klick('[data-action="replace-entity"]');
      window.__promptAntwort = null;
      gleich(anzahl(ab, "replace_entity"), 0, "Aufrufe");
    },
  },

  {
    id: "L50",
    titel: "Die Ablehnung des Backends erscheint als Fehlermeldung (Issue 10)",
    async fn() {
      await oeffneEditor();
      await klick('[data-action="cancel-rule"]');
      await bisSichtbar('[data-action="replace-entity"]');
      window.__promptAntwort = "switch.gibt_es_nicht";
      window.__naechsterFehler = "Die Entity switch.gibt_es_nicht gibt es nicht.";
      await klick('[data-action="replace-entity"]');
      window.__promptAntwort = null;
      pruefe(
        window.__text().includes("gibt es nicht"),
        "die Ablehnung wird dem Anwender nicht gezeigt"
      );
    },
  },

  // -- Discovery ----------------------------------------------------------
  {
    id: "L33",
    titel: "Die Typ-Pille schickt 'domain' mit, 'Alle Typen' nimmt sie zurueck",
    async fn() {
      await seite("discovery");
      let ab = marke();
      await klick('[data-action="set-domain"][data-domain="light"]');
      gleich(letztes(ab, "discover").nachricht.domain, "light", "domain");
      ab = marke();
      await klick('[data-action="set-domain"][data-domain=""]');
      gleich(letztes(ab, "discover").nachricht.domain, null, "domain nach 'Alle Typen'");
    },
  },
  {
    id: "L34",
    titel: "Das Suchfeld der Discovery fragt entprellt ab",
    async fn() {
      await seite("discovery");
      const ab = marke();
      await tippe('[data-discovery="search"]', "fenster");
      gleich(anzahl(ab, "discover"), 0, "Abfragen sofort nach dem Tippen");
      await nachEntprellung();
      gleich(letztes(ab, "discover").nachricht.search, "fenster", "search");
      await tippe('[data-discovery="search"]', "");
      await nachEntprellung();
    },
  },
  {
    id: "L35",
    titel: "'Uebernehmen' meldet die Entity an und fuehrt in den Editor ihrer ersten Regel",
    async fn() {
      await seite("discovery");
      const knopf = element('[data-action="add-entity"]');
      const kennung = knopf.dataset.entity;
      const ab = marke();
      knopf.click();
      await ruhe();
      await bisSichtbar(".editor-head");
      gleich(letztes(ab, "add_entities").nachricht.entity_ids, [kennung], "entity_ids");
      pruefe(element(".editor-head .mono").textContent.includes(kennung), "Editor einer anderen Entity");
      pruefe(!SR().querySelector('[data-action="delete-rule"]'), "es ist keine neue Regel");
      const ab2 = marke();
      await klick('[data-action="save-rule"]');
      gleich(letztes(ab2, "save_rule").nachricht.rule.entity_id, kennung, "entity_id der Regel");
    },
  },
  {
    id: "L36",
    titel: "'Entity entfernen' steht bei ihren Regeln, fragt nach und schickt die Entity",
    async fn() {
      await seite("discovery");
      pruefe(
        !SR().querySelector('[data-action="remove-entity"]'),
        "die Discovery bietet das Entfernen an"
      );
      await klick('[data-action="show-rules"]');
      await bisSichtbar('[data-action="remove-entity"]');
      const kennung = element('[data-action="remove-entity"]').dataset.entity;

      window.__dialoge.length = 0;
      window.__confirmAntwort = false;
      let ab = marke();
      element('[data-action="remove-entity"]').click();
      await ruhe();
      pruefe(window.__dialoge.some((d) => d.art === "confirm"), "es wurde nicht nachgefragt");
      gleich(anzahl(ab, "remove_entity"), 0, "Aufrufe trotz Abbruch");

      window.__confirmAntwort = true;
      ab = marke();
      element('[data-action="remove-entity"]').click();
      await ruhe();
      gleich(letztes(ab, "remove_entity").nachricht.entity_id, kennung, "entity_id");
      pruefe(letztes(ab, "get_config"), "die Uebersicht wurde nicht neu geladen");
    },
  },
  {
    id: "L37",
    titel: "'Vorschlaege' holt sie, derselbe Knopf klappt sie wieder ein",
    async fn() {
      await seite("discovery");
      let ab = marke();
      await klick('[data-action="show-suggestions"]');
      gleich(anzahl(ab, "get_suggestions"), 1, "Abfragen beim Aufklappen");
      pruefe(SR().querySelector(".suggestions"), "die Vorschlaege sind nicht sichtbar");
      pruefe(
        element('[data-action="show-suggestions"]').textContent.includes("ausblenden"),
        "die Beschriftung wechselt nicht"
      );

      ab = marke();
      await klick('[data-action="show-suggestions"]');
      gleich(anzahl(ab, "get_suggestions"), 0, "Abfragen beim Einklappen");
      pruefe(!SR().querySelector(".suggestions"), "die Vorschlaege blieben stehen");
    },
  },
  {
    id: "L38",
    titel: "Ein Vorschlag uebernimmt Entity und Regel in einem Zug",
    async fn() {
      await seite("discovery");
      await klick('[data-action="show-suggestions"]');
      const knopf = element('[data-action="accept-suggestion"]');
      const kennung = knopf.dataset.entity;
      const ab = marke();
      knopf.click();
      await ruhe();
      gleich(letztes(ab, "add_entities").nachricht.entity_ids, [kennung], "entity_ids");
      const regel = letztes(ab, "save_rule").nachricht.rule;
      gleich(regel.entity_id, kennung, "entity_id der Regel");
      gleich(regel.kind, "state_is", "kind aus dem Vorschlag");
      gleich(regel.type, "warning", "type aus dem Vorschlag");
      gleich(regel.duration_seconds, 900, "duration_seconds aus dem Vorschlag");
      gleich(regel.message_template, "{name} steht offen", "message_template");
    },
  },
  {
    id: "L39",
    titel: "Ein Vorschlag zeigt Bausteine und nennt seine Begruendung",
    async fn() {
      await seite("discovery");
      await klick('[data-action="show-suggestions"]');
      const vorschlag = element(".suggestion");
      pruefe(vorschlag.querySelector(".pill"), "der Typ fehlt");
      pruefe(vorschlag.querySelector(".chip"), "die Bedingung steht nicht in Bausteinen da");
      const grund = vorschlag.querySelector(".why");
      pruefe(grund, "die Begruendung fehlt");
      pruefe(
        grund.textContent.includes("window") || grund.textContent.includes("Geräteklasse"),
        "die Begruendung nennt ihre Quelle nicht"
      );
      pruefe(!vorschlag.querySelector("details"), "die Begruendung ist noch versteckt");
      await klick('[data-action="show-suggestions"]');
    },
  },
  {
    id: "L40",
    titel: "'Regeln' fuehrt aus der Discovery in den Editor",
    async fn() {
      await seite("discovery");
      const knopf = element('[data-action="show-rules"]');
      const kennung = knopf.dataset.entity;
      knopf.click();
      await ruhe();
      pruefe(SR().querySelector('[data-action="back-to-rules"]'), "der Editor ist nicht offen");
      pruefe(
        window.__text().includes("Regeln für"),
        "die Ueberschrift des Editors fehlt"
      );
      pruefe(kennung, "am Knopf fehlt die Entity");
    },
  },

  // -- Kacheln als Filter -------------------------------------------------
  {
    id: "L58",
    titel: "Eine Kachel des Dashboards filtert, der zweite Klick hebt es auf",
    async fn() {
      await seite("dashboard");
      const alle = SR().querySelectorAll("main .row").length;
      await klick('[data-action="filter-dashboard"][data-type="alarm"]');
      const gefiltert = [...SR().querySelectorAll("main .row")];
      pruefe(gefiltert.length > 0 && gefiltert.length < alle, "der Filter greift nicht");
      pruefe(
        gefiltert.every((zeile) => zeile.classList.contains("alarm")),
        "es stehen auch andere Dringlichkeiten da"
      );
      await klick('[data-action="filter-dashboard"][data-type="alarm"]');
      gleich(SR().querySelectorAll("main .row").length, alle, "Zeilen nach dem Aufheben");
    },
  },
  {
    id: "L59",
    titel: "Ein Abschnitt der Regeln laesst sich zu- und wieder aufklappen",
    async fn() {
      await seite("rules");
      const vorher = SR().querySelectorAll('[data-action="edit-rule"]').length;
      await klick('[data-action="toggle-rule-section"]');
      pruefe(
        SR().querySelectorAll('[data-action="edit-rule"]').length < vorher,
        "der Abschnitt blieb offen"
      );
      await klick('[data-action="toggle-rule-section"]');
      gleich(SR().querySelectorAll('[data-action="edit-rule"]').length, vorher, "Regeln danach");
    },
  },

  // -- rc2 ----------------------------------------------------------------
  {
    id: "L60",
    titel: "Der Knopf fuer Vorschlaege steht nur, wo welche zu erwarten sind",
    async fn() {
      await seite("discovery");
      const zeilen = [...SR().querySelectorAll(".entity-item")];
      const mitKnopf = zeilen.filter((z) => z.querySelector('[data-action="show-suggestions"]'));
      const uebernehmbar = zeilen.filter((z) => z.querySelector('[data-action="add-entity"]'));
      pruefe(mitKnopf.length > 0, "keine Entity mit Vorschlag in den Testdaten");
      pruefe(
        uebernehmbar.length > mitKnopf.length,
        "jede uebernehmbare Entity traegt den Knopf -- auch die ohne Vorschlag"
      );
    },
  },
  {
    id: "L61",
    titel: "'Alle Typen' gibt es genau einmal; seltene Typen klappen dazu",
    async fn() {
      await seite("discovery");
      pruefe(!SR().querySelector('[data-discovery="domain"]'), "das zweite Auswahlfeld steht noch");
      gleich(
        [...SR().querySelectorAll("main button, main option")].filter(
          (e) => e.textContent.trim() === "Alle Typen"
        ).length,
        1,
        "Anzahl 'Alle Typen'"
      );
      const vorher = SR().querySelectorAll('[data-action="set-domain"]').length;
      await klick('[data-action="toggle-domains"]');
      pruefe(
        SR().querySelectorAll('[data-action="set-domain"]').length > vorher,
        "es kamen keine Typen dazu"
      );
      await klick('[data-action="toggle-domains"]');
      gleich(SR().querySelectorAll('[data-action="set-domain"]').length, vorher, "Typen danach");
    },
  },
  {
    id: "L62",
    titel: "'Weitere laden' holt die naechsten fuenfzig; ein Filterwechsel beginnt von vorn",
    async fn() {
      await seite("discovery");
      let ab = marke();
      await klick('[data-action="discovery-more"]');
      gleich(letztes(ab, "discover").nachricht.limit, 100, "limit nach dem ersten Nachladen");
      ab = marke();
      await klick('[data-action="set-discovery-status"][data-value="monitored"]');
      gleich(letztes(ab, "discover").nachricht.limit, 50, "limit nach dem Filterwechsel");
      await klick('[data-action="set-discovery-status"][data-value="all"]');
    },
  },
  {
    id: "L63",
    titel: "Uebernommene Entities ohne Regel stehen eigens in der Regeluebersicht",
    async fn() {
      await seite("rules");
      const abschnitt = [...SR().querySelectorAll("main .section")].find((s) =>
        s.textContent.includes("ohne Regel")
      );
      pruefe(abschnitt, "der Abschnitt fehlt");
      pruefe(abschnitt.querySelector('[data-action="show-rules"]'), "kein Weg zur ersten Regel");
      pruefe(abschnitt.querySelector('[data-action="remove-entity"]'), "kein Entfernen");
      pruefe(
        SR().querySelector('[data-action="set-discovery-status"]') === null,
        "falsche Seite"
      );
    },
  },
  {
    id: "L64",
    titel: "Der Verweis 'Einstellungen' fuehrt zur Integration, ohne neu zu laden",
    async fn() {
      await seite("dashboard");
      const zurueck = location.href;
      let gemeldet = false;
      const hoerer = () => (gemeldet = true);
      window.addEventListener("location-changed", hoerer);
      try {
        await klick('[data-action="open-integration"]');
        gleich(
          location.pathname,
          "/config/integrations/integration/notification_center",
          "Adresse"
        );
        pruefe(gemeldet, "Home Assistant erfuhr nichts von der neuen Adresse");
      } finally {
        window.removeEventListener("location-changed", hoerer);
        history.replaceState(null, "", zurueck);
      }
    },
  },
  {
    id: "L65",
    titel: "Im Editor: 'eine genuegt' und der Typ wandern in die Regel",
    async fn() {
      await oeffneEditor("rule_fenster_heizung");
      await klick('[data-action="set-logic"][data-value="any"]');
      await klick('[data-action="set-type"][data-value="alarm"]');
      const ab = marke();
      await klick('[data-action="save-rule"]');
      const regel = letztes(ab, "save_rule").nachricht.rule;
      gleich(regel.logic, "any", "logic");
      gleich(regel.type, "alarm", "type");
      gleich(regel.extra_conditions.length, 2, "weitere Bedingungen");
    },
  },
  {
    id: "L66",
    titel: "Im Editor: ein Platzhalter-Knopf haengt ihn an den Meldungstext",
    async fn() {
      await oeffneEditor();
      await tippe('[data-rule-field="message"]', "Es ist");
      await klick('[data-action="insert-placeholder"][data-value="{value}"]');
      gleich(element('[data-rule-field="message"]').value, "Es ist {value}", "Meldungstext");
      await klick('[data-action="cancel-rule"]');
    },
  },
  {
    id: "L67",
    titel: "Das Panel folgt dem Theme nur in hell und dunkel",
    async fn() {
      await seite("dashboard");
      const hass = P().hass;
      try {
        P().hass = { ...hass, themes: { darkMode: true } };
        pruefe(P().hasAttribute("dark"), "das dunkle Theme kam nicht an");
        P().hass = { ...hass, themes: { darkMode: false } };
        pruefe(!P().hasAttribute("dark"), "das helle Theme kam nicht an");
        // Eine Theme-Farbe darf nichts verschieben.
        P().style.setProperty("--primary-color", "#009688");
        gleich(
          getComputedStyle(element(".brand-mark")).backgroundColor,
          alsRgb(farbe("accent")),
          "Marke trotz tuerkisem Theme"
        );
      } finally {
        P().style.removeProperty("--primary-color");
        P().hass = hass;
      }
    },
  },
  {
    id: "L68",
    titel: "'Ohne Regel uebernehmen' am Vorschlag fuehrt ebenfalls in den Editor",
    async fn() {
      await seite("discovery");
      await klick('[data-action="show-suggestions"]');
      const knopf = element('.suggestion [data-action="add-entity"]');
      const kennung = knopf.dataset.entity;
      const ab = marke();
      knopf.click();
      await bisSichtbar(".editor-head");
      gleich(letztes(ab, "add_entities").nachricht.entity_ids, [kennung], "entity_ids");
      gleich(anzahl(ab, "save_rule"), 0, "es wurde eine Regel angelegt");
      pruefe(element(".editor-head .mono").textContent.includes(kennung), "Editor einer anderen Entity");
      await klick('[data-action="cancel-rule"]');
      await seite("discovery");
      pruefe(!SR().querySelector(".entity-item.open"), "der Vorschlag steht noch offen");
    },
  },
  {
    id: "L69",
    titel: "Die Filterleiste steht auf allen drei Seiten an derselben Stelle",
    async fn() {
      const masse = [];
      for (const name of ["history", "rules", "discovery"]) {
        await seite(name);
        // Gemessen ab der Oberkante des Panels, nicht des Fensters: wie weit
        // gerade gerollt ist, hat mit dem Aufbau nichts zu tun.
        const oben = P().getBoundingClientRect().top;
        const leiste = element(".filterbar").getBoundingClientRect();
        const suche = element(".filterbar .search").getBoundingClientRect();
        masse.push([
          Math.round(leiste.top - oben),
          Math.round(leiste.height),
          Math.round(suche.left),
          Math.round(suche.width),
          Math.round(element(".bar-bottom").getBoundingClientRect().top - oben),
        ]);
      }
      // Schmal brechen die Leisten um, und dann haengt die Hoehe vom Inhalt
      // ab. Gleich hoch sein muessen sie dort, wo alles in zwei Zeilen passt.
      const breit = P().getBoundingClientRect().width >= 1000;
      const teil = (m) => (breit ? m : [m[0], m[2], m[3]]);
      gleich(teil(masse[1]), teil(masse[0]), "Regeln gegen Historie (oben, Hoehe, Suchfeld links, Breite, Zeile 2)");
      gleich(teil(masse[2]), teil(masse[0]), "Discovery gegen Historie");
    },
  },
  {
    id: "L70",
    titel: "Der Seitengrund fuellt das Fenster, auch wenn ein Filter fast alles ausblendet",
    async fn() {
      await seite("dashboard");
      await klick('[data-action="filter-dashboard"][data-type="alarm"]');
      try {
        pruefe(
          P().getBoundingClientRect().height >= window.innerHeight,
          "der Grund endet ueber dem unteren Fensterrand"
        );
      } finally {
        await klick('[data-action="filter-dashboard"][data-type="alarm"]');
      }
    },
  },
  {
    id: "L71",
    titel: "Das Loeschen eines einzelnen Eintrags fragt nach und bricht auf Abbruch ab",
    async fn() {
      await seite("history");
      window.__dialoge.length = 0;
      window.__confirmAntwort = false;
      const ab = marke();
      await klick('[data-action="delete-event"]');
      window.__confirmAntwort = true;
      pruefe(window.__dialoge.some((d) => d.art === "confirm"), "es wurde nicht nachgefragt");
      gleich(anzahl(ab, "delete_event"), 0, "Aufrufe trotz Abbruch");
    },
  },
  {
    id: "L72",
    titel: "'Exportieren' im Editor laedt den Stand des Editors herunter, auch ungespeichert",
    async fn() {
      await oeffneEditor();
      await tippe('[data-rule-field="message"]', "Ungespeicherter Text");
      const { name, daten } = await fangeDownload(() => klick('[data-action="export-rule"]'));
      pruefe(/^notification-center-regel-schlafzimmer_heizung-\d{4}-\d\d-\d\d\.json$/.test(name), `Dateiname ${name}`);
      gleich(daten.format, "notification_center.rules", "format");
      gleich(daten.rules.length, 1, "Anzahl Regeln");
      gleich(daten.rules[0].message_template, "Ungespeicherter Text", "Meldungstext");
      gleich(daten.rules[0].entity_id, HEIZUNG, "entity_id");
      await klick('[data-action="cancel-rule"]');
    },
  },
  {
    id: "L73",
    titel: "'Aus Datei laden' fuellt den Editor fuer diese Entity und speichert nichts",
    async fn() {
      await seite("rules");
      await klick('[data-action="edit-rule"][data-rule="rule_kuechenfenster"]');
      await bisSichtbar(".editor-head");
      await klick('[data-action="cancel-rule"]');
      await klick('[data-action="new-rule"]');
      await bisSichtbar(".editor-head");
      const ab = marke();
      await waehleDatei(
        '[data-import="editor"]',
        REGELDATEI([
          {
            rule_id: "rule_von_anderswo",
            entity_id: "binary_sensor.anderes_fenster",
            kind: "state_is",
            type: "alarm",
            states: ["on"],
            duration_seconds: 600,
            message_template: "Aus der Datei",
          },
        ])
      );
      gleich(anzahl(ab, "save_rule"), 0, "es wurde schon gespeichert");
      pruefe(SR().querySelector(".notice"), "kein Hinweis, dass noch zu speichern ist");
      gleich(element('[data-rule-field="message"]').value, "Aus der Datei", "Meldungstext");
      await klick('[data-action="save-rule"]');
      const regel = letztes(ab, "save_rule").nachricht.rule;
      gleich(regel.entity_id, "binary_sensor.kueche_fenster", "entity_id der offenen Entity");
      gleich(regel.type, "alarm", "type aus der Datei");
      gleich(regel.duration_seconds, 600, "duration_seconds aus der Datei");
      gleich("rule_id" in regel, false, "Kennung aus der Datei uebernommen");
    },
  },
  {
    id: "L74",
    titel: "Mehrere Regeln in der Datei: der Editor laesst waehlen",
    async fn() {
      await oeffneEditor();
      const regel = (nachricht) => ({ entity_id: HEIZUNG, kind: "state_is", type: "info", states: ["heat"], message_template: nachricht });
      await waehleDatei('[data-import="editor"]', REGELDATEI([regel("Erste"), regel("Zweite")]));
      gleich(SR().querySelectorAll('[data-action="choose-import-rule"]').length, 2, "Auswahl");
      await klick('[data-action="choose-import-rule"][data-index="1"]');
      gleich(element('[data-rule-field="message"]').value, "Zweite", "die gewaehlte Regel");
      pruefe(!SR().querySelector('[data-action="choose-import-rule"]'), "die Auswahl steht noch");
      const ab = marke();
      await klick('[data-action="save-rule"]');
      gleich(letztes(ab, "save_rule").nachricht.rule.rule_id, REGEL_NUMERISCH, "ersetzt die offene Regel");
    },
  },
  {
    id: "L75",
    titel: "'Alle Regeln exportieren' laedt den ganzen Bestand herunter",
    async fn() {
      await seite("rules");
      const { name, daten } = await fangeDownload(() => klick('[data-action="export-rules"]'));
      pruefe(/^notification-center-regeln-\d{4}-\d\d-\d\d\.json$/.test(name), `Dateiname ${name}`);
      // So viele, wie die Uebersicht zaehlt -- nicht nur die sichtbaren.
      const gezaehlt = Number(element('.btn.filter.all').textContent.replace(/\D+/g, ""));
      gleich(daten.rules.length, gezaehlt, "Regeln");
      gleich(Array.isArray(daten.groups), true, "groups");
    },
  },
  {
    id: "L76",
    titel: "'Regeln importieren' zeigt erst den Plan und legt erst auf Klick an",
    async fn() {
      await seite("rules");
      let ab = marke();
      await waehleDatei(
        '[data-import="overview"]',
        REGELDATEI([
          { entity_id: "binary_sensor.kueche_fenster", kind: "state_is", type: "info", states: ["off"] },
          { entity_id: "light.gibt_es_hier_nicht", kind: "state_is", type: "info", states: ["on"] },
        ]),
        "umzug.json"
      );
      await bisSichtbar('[data-action="apply-import"]');
      gleich(letztes(ab, "import_rules").nachricht.dry_run, true, "erst nur planen");
      pruefe(window.__text().includes("umzug.json"), "Dateiname fehlt");
      gleich(SR().querySelectorAll('[data-status]').length, 2, "Eintraege");
      pruefe(window.__text().includes("Gibt es hier nicht: light.gibt_es_hier_nicht"), "fehlende Entity nicht benannt");
      gleich(SR().querySelector('nav button[aria-current="page"]').dataset.page, "rules", "Reiter");

      ab = marke();
      await klick('[data-action="apply-import"]');
      await bisSichtbar(".notice");
      gleich(letztes(ab, "import_rules").nachricht.dry_run, false, "jetzt anlegen");
      pruefe(letztes(ab, "get_config"), "die Uebersicht wurde nicht neu geladen");
      pruefe(element(".notice").textContent.includes("1 Regel importiert"), element(".notice").textContent);
    },
  },
  {
    id: "L77",
    titel: "'Abbrechen' in der Vorschau legt nichts an",
    async fn() {
      await seite("rules");
      await waehleDatei(
        '[data-import="overview"]',
        REGELDATEI([{ entity_id: "binary_sensor.kueche_fenster", kind: "state_is", type: "info", states: ["off"] }])
      );
      await bisSichtbar('[data-action="cancel-import"]');
      const ab = marke();
      await klick('[data-action="cancel-import"]');
      await bisSichtbar(".filterbar");
      gleich(anzahl(ab, "import_rules"), 0, "Importaufrufe");
    },
  },
  {
    id: "L78",
    titel: "Eine fremde Datei wird mit einem lesbaren Grund abgelehnt",
    async fn() {
      await seite("rules");
      const ab = marke();
      await waehleDatei('[data-import="overview"]', '{"irgendwas": true}', "falsch.json");
      gleich(anzahl(ab, "import_rules"), 0, "das Backend wurde gefragt");
      pruefe(
        element(".error").textContent.includes("kein Regel-Export"),
        element(".error").textContent
      );
      await waehleDatei('[data-import="overview"]', "{kaputt", "kaputt.json");
      pruefe(element(".error").textContent.includes("kein gültiges JSON"), element(".error").textContent);
    },
  },
  {
    id: "L79",
    titel: "Ein Doppelklick auf 'Speichern' legt eine neue Regel nur einmal an",
    async fn() {
      await oeffneEditor();
      await klick('[data-action="cancel-rule"]');
      await klick('[data-action="new-rule"]');
      await bisSichtbar(".editor-head");
      window.__verzoegerung = (kommando) => (kommando === "save_rule" ? 200 : 0);
      try {
        const ab = marke();
        const knopf = element('[data-action="save-rule"]');
        knopf.click();
        knopf.click();
        await warte(400);
        gleich(anzahl(ab, "save_rule"), 1, "Speicheraufrufe");
      } finally {
        window.__verzoegerung = null;
      }
    },
  },
  {
    id: "L80",
    titel: "Eine verspaetete Antwort auf eine alte Suche ueberschreibt die neue nicht",
    async fn() {
      await seite("discovery");
      window.__verzoegerung = (kommando, nachricht) =>
        kommando === "discover" && nachricht.search === "bad" ? 900 : 0;
      try {
        await tippe('[data-discovery="search"]', "bad");
        await nachEntprellung();
        await tippe('[data-discovery="search"]', "spiegel");
        await nachEntprellung();
        await warte(500);
        const namen = [...SR().querySelectorAll(".entity-name")].map((e) => e.textContent);
        gleich(namen, ["Spiegellicht"], "Treffer nach der neuen Suche");
      } finally {
        window.__verzoegerung = null;
        await tippe('[data-discovery="search"]', "");
        await nachEntprellung();
      }
    },
  },
  {
    id: "L81",
    titel: "Nach 'Entity ersetzen' traegt die Seite den Namen der neuen Entity",
    async fn() {
      await oeffneEditor();
      await klick('[data-action="cancel-rule"]');
      window.__promptAntwort = "person.alex";
      await klick('[data-action="replace-entity"]');
      await bisSichtbar('[data-action="new-rule"]');
      pruefe(window.__text().includes("Regeln für Alex"), "noch der alte Name");
      window.__promptAntwort = null;
    },
  },

  // -- Feinschliff: Abstand, Kacheln, Uebergaenge ---------------------------
  {
    id: "L82",
    titel: "Das Loeschkreuz der Historie steht abgesetzt von 'Wieder aktivieren'",
    async fn() {
      await seite("history");
      const zeile = [...SR().querySelectorAll(".row")].find(
        (z) => z.querySelector('[data-action="reactivate-event"]') && z.querySelector('[data-action="delete-event"]')
      );
      pruefe(Boolean(zeile), "keine Zeile mit beiden Knoepfen im Prüfstand");
      const links = zeile.querySelector('[data-action="reactivate-event"]').getBoundingClientRect();
      const rechts = zeile.querySelector('[data-action="delete-event"]').getBoundingClientRect();
      pruefe(rechts.left - links.right >= 20, `nur ${Math.round(rechts.left - links.right)} px Abstand`);
      if (matchMedia("(hover: hover)").matches) {
        const kreuz = zeile.querySelector('[data-action="delete-event"]');
        gleich(getComputedStyle(kreuz).opacity, "0", "Kreuz ohne Zeiger sichtbar");
      }
    },
  },
  {
    id: "L83",
    titel: "Die gewaehlte Kachel traegt einen Ring, die anderen treten zurueck",
    async fn() {
      await seite("dashboard");
      await klick(".tile.alarm");
      const gewaehlt = element('.tile[aria-pressed="true"]');
      pruefe(getComputedStyle(gewaehlt).boxShadow !== "none", "kein Ring an der gewaehlten Kachel");
      pruefe(SR().querySelectorAll(".tile.dimmed").length > 0, "die anderen Kacheln treten nicht zurueck");
      await klick(".tile.alarm");
    },
  },
  {
    id: "L84",
    titel: "Seiten- und Filterwechsel blenden ein, Aktualisierungen nicht",
    async fn() {
      await seite("rules");
      await seite("dashboard");
      gleich(element("main").className, "enter-page", "Seitenwechsel");
      // Ein Live-Update zeichnet das Panel vollstaendig neu -- genau dann
      // darf nichts einblenden, sonst flackert die Liste bei jedem Ereignis.
      window.__push(await P().hass.connection.sendMessagePromise({ type: "notification_center/get_active" }));
      await ruhe();
      gleich(element("main").className, "", "Aktualisierung aus Home Assistant");
      await klick(".tile.alarm");
      gleich(element("main").className, "enter-list", "Filterwechsel");
      await klick(".tile.alarm");
    },
  },

  // -- Editor: Weg zur Entity -------------------------------------------------
  {
    id: "L90",
    titel: "Aus dem Editor fuehrt der Name der Entity auf ihre Seite, ohne Rueckfrage",
    async fn() {
      await oeffneEditor();
      window.__dialoge.length = 0;
      await klick('[data-action="show-entity"]');
      await bisSichtbar('[data-action="new-rule"]');
      pruefe(!SR().querySelector('[data-action="save-rule"]'), "der Editor ist noch offen");
      gleich(window.__dialoge.length, 0, "Rueckfragen bei unveraendertem Entwurf");
    },
  },
  {
    id: "L91",
    titel: "Mit ungespeicherten Aenderungen fragt der Weg zur Entity nach",
    async fn() {
      await oeffneEditor();
      await tippe('[data-rule-field="message"]', "Geaenderter Text");
      window.__dialoge.length = 0;
      window.__confirmAntwort = false;
      await klick('[data-action="show-entity"]');
      pruefe(window.__dialoge.some((d) => d.art === "confirm"), "es wurde nicht nachgefragt");
      pruefe(SR().querySelector('[data-action="save-rule"]'), "trotz Abbruch verlassen");
      window.__confirmAntwort = true;
      await klick('[data-action="show-entity"]');
      await bisSichtbar('[data-action="new-rule"]');
    },
  },
  {
    id: "L92",
    titel: "Auch 'Alle Regeln' fragt bei ungespeicherten Aenderungen nach",
    async fn() {
      await oeffneEditor();
      await tippe('[data-rule-field="message"]', "Noch ein Text");
      window.__dialoge.length = 0;
      window.__confirmAntwort = false;
      await klick('[data-action="back-to-rules"]');
      pruefe(window.__dialoge.some((d) => d.art === "confirm"), "es wurde nicht nachgefragt");
      pruefe(SR().querySelector('[data-action="save-rule"]'), "trotz Abbruch verlassen");
      window.__confirmAntwort = true;
      await klick('[data-action="cancel-rule"]');
    },
  },

  // -- Discovery: Umfang aus den Einstellungen -------------------------------
  {
    id: "L93",
    titel: "Die Discovery nennt, was die Einstellungen ausblenden, und fuehrt dorthin",
    async fn() {
      await seite("discovery");
      const hinweis = element(".excluded-note");
      pruefe(hinweis.textContent.includes("23"), `Hinweis lautet "${hinweis.textContent.trim()}"`);
      pruefe(hinweis.querySelector('[data-action="open-integration"]'), "kein Weg zu den Einstellungen");
      pruefe(!element(".filterbar").textContent.includes("23 "), "der Hinweis steht in der Filterleiste");
    },
  },

  // -- Handy -------------------------------------------------------------------
  {
    id: "L94",
    titel: "Handy: Reiter in einer Zeile, Kacheln zu zweit, Umschalter als Raster",
    async fn() {
      // Nur bei Handybreite aussagekraeftig; der Pruefstand laeuft dafuer
      // ein zweites Mal mit 375 px (siehe SYSTEMTESTS.md).
      if (!matchMedia("(max-width: 600px)").matches) return;

      await seite("dashboard");
      const reiter = [...SR().querySelectorAll("nav button")].map((b) => b.getBoundingClientRect());
      pruefe(new Set(reiter.map((r) => Math.round(r.top))).size === 1, "Reiter brechen um");
      pruefe(
        Math.max(...reiter.map((r) => r.width)) - Math.min(...reiter.map((r) => r.width)) < 2,
        "Reiter sind nicht gleich breit"
      );
      pruefe(SR().querySelector("nav .count"), "die Zahlen an den Reitern fehlen");

      const kacheln = [...SR().querySelectorAll(".tile")].map((k) => k.getBoundingClientRect());
      gleich(new Set(kacheln.map((k) => Math.round(k.top))).size, 2, "Kachelreihen");
      pruefe(kacheln[0].height < 110, `Kachel ${Math.round(kacheln[0].height)} px hoch`);

      await seite("discovery");
      const knoepfe = [...SR().querySelectorAll(".segmented.status button")].map((b) =>
        b.getBoundingClientRect()
      );
      gleich(new Set(knoepfe.map((b) => Math.round(b.left))).size, 2, "Spalten der Umschalter");
      const meta = element(".bar-meta").getBoundingClientRect();
      const pillen = [...SR().querySelectorAll(".bar-filters > *")].map((p) => p.getBoundingClientRect());
      pruefe(meta.top >= Math.max(...pillen.map((p) => p.bottom)) - 1, "Anzahl steht zwischen den Pillen");
      pruefe(document.documentElement.scrollWidth <= innerWidth, "die Seite laeuft seitlich ueber");
    },
  },

  // -- Deaktivieren -------------------------------------------------------
  {
    id: "L56",
    titel: "Deaktivieren schickt die Kennung der gemeinten Meldung mit",
    async fn() {
      await seite("dashboard");
      const knopf = SR().querySelector('[data-action="deactivate-event"]');
      pruefe(Boolean(knopf), "im Dashboard wird das Deaktivieren nicht angeboten");
      const erwartet = knopf.dataset.event;
      const ab = marke();
      await klick('[data-action="deactivate-event"]');
      gleich(letztes(ab, "deactivate_event").nachricht.event_id, erwartet, "event_id");
    },
  },
  {
    id: "L57",
    titel: "Ein deaktivierter Eintrag der Historie laesst sich fortsetzen",
    async fn() {
      await seite("history");
      const knopf = SR().querySelector('[data-action="reactivate-event"]');
      pruefe(Boolean(knopf), "das Fortsetzen wird nicht angeboten");
      const erwartet = knopf.dataset.event;
      const ab = marke();
      await klick('[data-action="reactivate-event"]');
      gleich(letztes(ab, "reactivate_event").nachricht.event_id, erwartet, "event_id");
    },
  },

  // -- Fehlerbehandlung ---------------------------------------------------
  {
    id: "L55",
    titel: "Ein Fehlertext wird als Text gezeigt, nicht als Markup (Issue 15)",
    async fn() {
      await seite("history");
      // Das Backend gibt in seinen Ablehnungen die Eingabe wieder. Landet sie
      // unmaskiert im HTML, entsteht aus einer Eingabe ein Element.
      window.__naechsterFehler = '<img src=x onerror="window.__xss=1">Abgelehnt';
      await waehle('[data-filter="typ"]', "info");

      pruefe(!SR().querySelector("main .error img"), "aus dem Fehlertext entstand ein Element");
      pruefe(window.__xss === undefined, "Code aus dem Fehlertext wurde ausgefuehrt");
      pruefe(window.__text().includes("Abgelehnt"), "der Fehlertext wird nicht gezeigt");
    },
  },
  {
    id: "L41",
    titel: "Ein Fehler des Backends wird angezeigt, das Panel bleibt bedienbar",
    async fn() {
      await seite("history");
      window.__naechsterFehler = "Datenbank nicht erreichbar";
      await waehle('[data-filter="typ"]', "info");
      pruefe(
        window.__text().includes("Datenbank nicht erreichbar"),
        "die Fehlermeldung wird nicht angezeigt"
      );
      await seite("dashboard");
      pruefe(window.__text().includes("Ereignisse heute"), "das Panel reagiert nicht mehr");
    },
  },
  {
    id: "L85",
    titel: "Ein Fehler weit unten wird ins Bild geholt und einmal angesagt",
    async fn() {
      await seite("rules");
      // Die Aktion liegt am Ende der Seite, die Meldung erscheint oben.
      const knopf = element('[data-action="remove-entity"]');
      knopf.scrollIntoView({ block: "center" });
      window.__confirmAntwort = true;
      window.__naechsterFehler = "Entfernen fehlgeschlagen";
      await klick('[data-action="remove-entity"]');

      const fehler = SR().querySelector("main .error");
      pruefe(fehler, "keine Fehlermeldung");
      pruefe(fehler.getAttribute("role") === "alert", "die Meldung wird nicht angesagt");
      const oben = fehler.getBoundingClientRect().top;
      // Ein Rest unter einem Pixel ist Rundung, kein Versatz.
      pruefe(oben >= -1 && oben < window.innerHeight, `die Meldung liegt ausserhalb des Bildes (${Math.round(oben)} px)`);

      // Beim naechsten Zeichnen kommt dieselbe Meldung nicht noch einmal.
      await klick('[data-action="set-rule-group"][data-value="type"]');
      pruefe(!SR().querySelector("main .error[role]"), "die Meldung wird wiederholt angesagt");
      await klick('[data-action="set-rule-group"][data-value="room"]');
      window.scrollTo(0, 0);
    },
  },
  {
    id: "L86",
    titel: "Zustände und Attribute stehen da, wie Home Assistant sie nennt",
    async fn() {
      await seite("rules");
      const text = window.__text();
      pruefe(text.includes("Zustand ist Offen"), "der Zustand der Haustür steht roh da");
      pruefe(text.includes("Aktion ist nicht Untätig oder Heizt"), "Attribut und Werte stehen roh da");
      pruefe(!/Zustand ist on\b/.test(text), "es steht noch »Zustand ist on« da");

      await seite("discovery");
      pruefe(window.__text().includes("Geschlossen"), "der Wert des Badfensters steht roh da");
    },
  },
  {
    id: "L87",
    titel: "Gleichlautende Knöpfe nennen für Screenreader, worauf sie wirken",
    async fn() {
      await seite("dashboard");
      const namen = [...SR().querySelectorAll('[data-action="deactivate-event"]')].map((k) =>
        k.getAttribute("aria-label")
      );
      pruefe(namen.length > 1, "zu wenige Knöpfe zum Vergleichen");
      pruefe(namen.every((n) => n && n.startsWith("Deaktivieren: ")), "der sichtbare Text steht nicht vorn");
      pruefe(new Set(namen).size === namen.length, "zwei Knöpfe heißen gleich");

      await seite("rules");
      const loeschen = element('.rule [data-action="delete-rule"]').getAttribute("aria-label") || "";
      pruefe(loeschen.startsWith("Löschen: "), `Löschen ohne Bezug: ${loeschen}`);
    },
  },
];

/**
 * Der Einrichtungsassistent laeuft in einer eigenen Instanz.
 *
 * Er zeigt sich nur, solange weder `setup_completed` gesetzt ist noch
 * Entities ueberwacht werden. Das laesst sich an der bestehenden Instanz
 * nicht mehr herstellen (Ticket 9).
 */
async function mitFrischemPanel(konfiguration) {
  const protokoll = [];
  const element = document.createElement("notification-center-panel");
  element.hass = {
    locale: { language: "de" },
    areas: {},
    states: {},
    connection: {
      async sendMessagePromise(nachricht) {
        const kommando = String(nachricht.type).replace("notification_center/", "");
        protokoll.push({ kommando, nachricht });
        if (kommando === "get_config") return konfiguration;
        if (kommando === "get_active") return { api_version: 1, version: "1.1.3", counts: {}, active: [] };
        if (kommando === "discover") return { api_version: 1, version: "1.1.3", entities: [] };
        return { api_version: 1, version: "1.1.3" };
      },
      async subscribeMessage() {
        return () => {};
      },
    },
  };
  document.body.appendChild(element);
  await warte(120);
  return { element, protokoll, aufraeumen: () => element.remove() };
}

const LEERE_KONFIGURATION = {
  api_version: 1,
  version: "1.1.3",
  entities: [],
  rules: [],
  groups: [],
  settings: { paused: false, retention_days: 90, max_events: 5000, analysis_days: 7, setup_completed: false },
  options: { retention_days: [7, 30, 90, 365, 0], max_events: [1000, 5000, 10000, 50000] },
};

FAELLE.push(
  {
    id: "L42",
    titel: "Ohne Einrichtung und ohne Entities erscheint der Assistent",
    async fn() {
      const { element, aufraeumen } = await mitFrischemPanel(LEERE_KONFIGURATION);
      try {
        const text = element.shadowRoot.textContent;
        pruefe(
          element.shadowRoot.querySelector('[data-action="start-setup"]'),
          "der Assistent fehlt"
        );
        pruefe(text.includes("Überspringen"), "der Ueberspringen-Knopf fehlt");
      } finally {
        aufraeumen();
      }
    },
  },
  {
    id: "L43",
    titel: "'Ueberspringen' merkt sich das und fuehrt ins Dashboard (Ticket 9)",
    async fn() {
      const { element, protokoll, aufraeumen } = await mitFrischemPanel(LEERE_KONFIGURATION);
      try {
        element.shadowRoot.querySelector('[data-action="skip-setup"]').click();
        await warte(120);
        const gesetzt = protokoll.filter((e) => e.kommando === "set_settings").pop();
        pruefe(gesetzt, "die Einrichtung wurde nicht als erledigt gemeldet");
        gleich(gesetzt.nachricht.setup_completed, true, "setup_completed");
        pruefe(
          !element.shadowRoot.querySelector('[data-action="start-setup"]'),
          "der Assistent steht noch"
        );
      } finally {
        aufraeumen();
      }
    },
  },
  {
    id: "L44",
    titel: "'Einrichtung starten' merkt sich das und fuehrt in die Discovery",
    async fn() {
      const { element, protokoll, aufraeumen } = await mitFrischemPanel(LEERE_KONFIGURATION);
      try {
        element.shadowRoot.querySelector('[data-action="start-setup"]').click();
        await warte(150);
        const gesetzt = protokoll.filter((e) => e.kommando === "set_settings").pop();
        pruefe(gesetzt, "die Einrichtung wurde nicht als erledigt gemeldet");
        gleich(gesetzt.nachricht.setup_completed, true, "setup_completed");
        pruefe(
          protokoll.some((e) => e.kommando === "discover"),
          "die Discovery wurde nicht geladen"
        );
      } finally {
        aufraeumen();
      }
    },
  },
  {
    id: "L45",
    titel: "Mit vorhandenen Entities bleibt der Assistent fort",
    async fn() {
      const konfiguration = {
        ...LEERE_KONFIGURATION,
        entities: [{ entity_id: "switch.a", name: "A", area_name: null, floor_name: null }],
      };
      const { element, aufraeumen } = await mitFrischemPanel(konfiguration);
      try {
        pruefe(
          !element.shadowRoot.querySelector('[data-action="start-setup"]'),
          "der Assistent erscheint trotz vorhandener Entities"
        );
      } finally {
        aufraeumen();
      }
    },
  }
);

/** Fuehrt alle Faelle nacheinander aus. */
export async function lauf() {
  const ergebnis = [];
  // Erst die Bedienung, dann das Aussehen: ein Messpunkt, der an einem
  // Bedienfehler scheitert, soll nicht als Farbfehler erscheinen.
  for (const fall of [...FAELLE, ...HMI_FAELLE]) {
    try {
      await fall.fn();
      ergebnis.push({ id: fall.id, titel: fall.titel, bestanden: true });
    } catch (fehler) {
      ergebnis.push({
        id: fall.id,
        titel: fall.titel,
        bestanden: false,
        fehler: fehler.message || String(fehler),
      });
    }
  }
  return ergebnis;
}
