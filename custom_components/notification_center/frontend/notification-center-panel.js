/**
 * Das Notification-Center-Panel.
 *
 * Bewusst buildfrei: native Web Components, keine Bibliothek, kein Bundler.
 * Die ausgelieferten Dateien sind genau die im Repository.
 *
 * Hier steht ausschliesslich Darstellung und Bedienung. Jede Entscheidung
 * darueber, was eine Notification ist, wann sie entsteht und wann sie endet,
 * faellt im Backend (Spezifikation 50).
 */

import { MODULE_VERSION, api, backendZuAlt, versionsKonflikt } from "./api.js";
import { escapeHtml } from "./html.js";
import { setzeHass } from "./anzeige.js";
import { t, waehleSprache } from "./i18n.js";
import { icon } from "./icons.js";
import { adoptStyles } from "./styles.js";
import { renderDashboard } from "./views/dashboard.js";
import { LEERER_FILTER, buildQuery, renderHistory } from "./views/history.js";
import { renderDiscovery, typPillen } from "./views/discovery.js";
import { renderImport } from "./views/transfer.js";
import {
  dateiname,
  editorKandidaten,
  exportDokument,
  fuerEntity,
  liesDatei,
} from "./transfer.js";
import {
  entwurfZuRegel,
  leereBedingung,
  leereRegel,
  renderRuleOverview,
  renderRules,
  uebersichtAusKonfiguration,
} from "./views/rules.js";

const SEITEN = ["dashboard", "history", "rules", "discovery"];

/** Wartezeit, bis eine Eingabe als fertig gilt. */
const ENTPRELLUNG = 500;

/**
 * Wie viele Entities die Discovery auf einmal holt und zeigt.
 *
 * Eine Anlage hat leicht ueber tausend Entities. Fuenfzig fuellen zwei
 * Bildschirme und sind sofort da; wer mehr will, holt die naechsten fuenfzig
 * -- oder grenzt ein, was fast immer der schnellere Weg ist.
 */
export const DISCOVERY_SCHRITT = 50;

/** Der Pfad der Integration in den Einstellungen von Home Assistant. */
const INTEGRATION_PFAD = "/config/integrations/integration/notification_center";

/**
 * Aktionen, die etwas veraendern und deshalb nicht doppelt laufen duerfen.
 *
 * Bewusst nicht alle: ein zweiter Klick auf "Vorschlaege ansehen" einer
 * anderen Entity, waehrend die erste noch laedt, soll nicht verpuffen.
 */
const EINMALIG = new Set([
  "save-rule",
  "delete-rule",
  "add-entity",
  "remove-entity",
  "replace-entity",
  "accept-suggestion",
  "apply-import",
  "export-rules",
  "deactivate-event",
  "reactivate-event",
  "delete-event",
  "clear-history",
  "start-setup",
  "skip-setup",
]);

/**
 * Aktionen, nach denen die Liste sanft eingeblendet wird.
 *
 * Nur Filter: sie tauschen den Inhalt aus, und ohne Uebergang springt er.
 * Alles andere -- vor allem die Aktualisierungen aus Home Assistant, die
 * das Panel jedes Mal vollstaendig neu zeichnen -- blendet nicht ein, sonst
 * flackerte die Liste bei jeder Zustandsaenderung.
 */
const EINBLENDEN = new Set([
  "filter-dashboard",
  "show-today",
  "set-period",
  "set-rule-filter",
  "set-rule-group",
  "set-discovery-status",
  "set-domain",
]);

/** Unter diesem Schluessel merkt sich der Browser die Ansicht der Regeln. */
const ANSICHT_SCHLUESSEL = "notification-center.regelansicht";

/**
 * Die gemerkte Ansicht der Regeluebersicht.
 *
 * Reine Bequemlichkeit eines einzelnen Browsers: Gliederung, Dichte und was
 * zugeklappt ist. Fehlt der Speicher oder ist er gesperrt, gilt die Vorgabe.
 */
function ladeAnsicht() {
  try {
    const roh = JSON.parse(localStorage.getItem(ANSICHT_SCHLUESSEL) || "{}");
    return {
      group: roh.group === "type" ? "type" : "room",
      density: roh.density === "cards" || roh.density === "list" ? roh.density : null,
      collapsed: roh.collapsed && typeof roh.collapsed === "object" ? roh.collapsed : {},
    };
  } catch {
    return { group: "room", density: null, collapsed: {} };
  }
}

/**
 * Schreibt eine verneinte Zustandsbedingung als ihr Gegenstueck.
 *
 * "Nicht: Zustand ist X" und "Zustand ist nicht X" bedeuten dasselbe. Der
 * Editor kennt deshalb fuer Zustaende nur die zweite Schreibweise und spart
 * sich den Schalter; fuer Zahlenvergleiche bleibt die Verneinung, wie sie ist.
 */
export function ohneVerneinung(bedingung) {
  if (!bedingung.negate) return bedingung;
  if (bedingung.kind === "state_is") return { ...bedingung, kind: "state_is_not", negate: false };
  if (bedingung.kind === "state_is_not") return { ...bedingung, kind: "state_is", negate: false };
  return bedingung;
}

/**
 * Ob eine Entity misst, statt einen Zustand zu haben.
 *
 * Erkannt am Wert selbst: eine Zahl. Geraeteklasse oder Einheit taugen dafuer
 * nicht -- ein Helfer ohne Einheit misst genauso.
 */
export function istMesswert(stand) {
  if (!stand || stand.state === "" || stand.state == null) return false;
  return Number.isFinite(Number(stand.state));
}

/**
 * Der Text zu einem Fehler beim Import.
 *
 * Fehler beim Lesen der Datei kommen aus ``liesDatei`` (``json``,
 * ``format``, ...), die des Backends als ``import_format`` und so fort.
 * Beide fuehren auf denselben Text.
 */
function transferText(fehler) {
  const code = String(fehler?.code || "").replace(/^import_/, "");
  if (["json", "format", "version", "empty"].includes(code)) return t(`transfer.error.${code}`);
  return fehler?.message || String(fehler);
}

/** Zustaende aus einem Textfeld: durch Komma getrennt, ohne Leeres. */
function kommaListe(text) {
  return text
    .split(",")
    .map((wert) => wert.trim())
    .filter(Boolean);
}

function merkeAnsicht(ansicht) {
  try {
    localStorage.setItem(
      ANSICHT_SCHLUESSEL,
      JSON.stringify({
        group: ansicht.group,
        density: ansicht.density,
        collapsed: ansicht.collapsed,
      })
    );
  } catch {
    // Ohne Speicher bleibt die Ansicht bis zum Neuladen bestehen.
  }
}

class NotificationCenterPanel extends HTMLElement {
  #hass = null;
  #unsubscribe = null;
  #tick = null;
  #alterRand = "";
  #seite = "dashboard";

  #dashboard = { active: [], counts: {}, paused: false };
  /** Die gewaehlte Kachel des Dashboards; ``null`` zeigt alles. */
  #dashboardFilter = null;
  #regelAnzahl = 0;
  #history = { events: [], total: 0, hasMore: false, filter: { ...LEERER_FILTER }, areas: [] };
  #discovery = {
    entities: [],
    domain: "",
    search: "",
    suggestions: {},
    status: "all",
    domainCounts: {},
    statusCounts: {},
    limit: DISCOVERY_SCHRITT,
    allDomains: false,
    domainOrder: [],
    domainWidths: {},
  };
  #rules = {
    entityId: null,
    entityName: "",
    rules: [],
    entwurf: null,
    states: [],
    attributes: [],
    names: {},
    candidates: [],
    conditionOptions: {},
  };
  #ruleOverview = { entities: [], rules: [], loading: false, names: {} };

  /**
   * Der Entwurf, wie er geoeffnet wurde, als Text -- oder ``null``, wenn er
   * noch nirgends gespeichert ist (aus einer Datei geladen). Daran erkennt
   * der Editor, ob Verlassen etwas verwirft.
   */
  #entwurfStand = null;
  #regelAnsicht = { search: "", filter: "all", expandedRooms: [], ...ladeAnsicht() };
  #setupErledigt = true;
  #backendZuAlt = false;
  #fehler = null;
  // Der Fehler, der schon angesagt und ins Bild geholt wurde. Das Panel
  // zeichnet bei jedem Ereignis neu; ohne diese Marke kaeme dieselbe Meldung
  // jedes Mal wieder.
  #fehlerGezeigt = null;

  /** Was beim naechsten fertigen Zeichnen eingeblendet wird: ``page``, ``list`` oder nichts. */
  #einblenden = null;

  /** Fortlaufende Nummer der letzten Anfrage je Liste, gegen veraltete Antworten. */
  #anfragen = { history: 0, discovery: 0 };

  /**
   * Ein Import in der Vorschau: Dateiname, Inhalt und der Plan des Backends.
   * Solange er steht, zeigt die Regelseite die Vorschau statt der Uebersicht.
   */
  #import = null;

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    adoptStyles(this.shadowRoot);
  }

  set hass(hass) {
    const ersteZuweisung = this.#hass === null;
    this.#hass = hass;
    // Vom Theme uebernimmt das Panel nur hell oder dunkel; die Farben selbst
    // stehen fest (siehe styles.js).
    this.toggleAttribute("dark", Boolean(hass?.themes?.darkMode));
    if (ersteZuweisung) {
      this.#verbinden();
    }
  }

  get hass() {
    return this.#hass;
  }

  connectedCallback() {
    // Platz fuer den Rollbalken freihalten, solange das Panel zu sehen ist.
    // Sonst rutscht der zentrierte Inhalt um die Breite des Balkens, sobald
    // man von einer langen Seite auf eine kurze wechselt. Beim Verlassen
    // wird der alte Wert wiederhergestellt.
    const wurzel = document.documentElement;
    this.#alterRand = wurzel.style.scrollbarGutter;
    wurzel.style.scrollbarGutter = "stable";

    this.shadowRoot.addEventListener("click", this.#onClick);
    this.shadowRoot.addEventListener("change", this.#onChange);
    this.shadowRoot.addEventListener("input", this.#onInput);
    this.shadowRoot.addEventListener("keydown", this.#onKeydown);

    // Aktive Notifications tragen eine mitlaufende Dauer (Spezifikation 33).
    // Ein Takt pro Minute genuegt dafuer; Daten holt er keine.
    this.#tick = setInterval(() => {
      if (this.#seite === "dashboard" && this.#dashboard.active.length) this.#render();
    }, 60000);

    this.#render();
  }

  disconnectedCallback() {
    document.documentElement.style.scrollbarGutter = this.#alterRand || "";

    this.shadowRoot.removeEventListener("click", this.#onClick);
    this.shadowRoot.removeEventListener("change", this.#onChange);
    this.shadowRoot.removeEventListener("input", this.#onInput);
    this.shadowRoot.removeEventListener("keydown", this.#onKeydown);

    if (this.#tick) clearInterval(this.#tick);
    if (this.#unsubscribe) {
      Promise.resolve(this.#unsubscribe)
        .then((ab) => ab())
        .catch(() => undefined);
      this.#unsubscribe = null;
    }
  }

  // -- Daten -------------------------------------------------------------

  async #verbinden() {
    try {
      // Der Einrichtungsassistent ist uebersprungbar und erscheint nur
      // einmal (Spezifikation 67).
      const konfiguration = await api.getConfig(this.#hass);
      this.#backendZuAlt = backendZuAlt(konfiguration);
      this.#setupErledigt =
        Boolean(konfiguration.settings.setup_completed) ||
        (konfiguration.entities || []).length > 0;
      if (!this.#setupErledigt) this.#seite = "welcome";
      this.#regelAnzahl = (konfiguration.rules || []).length;

      // Aenderungen werden zugestellt, nicht abgefragt (Spezifikation 45).
      this.#unsubscribe = await api.subscribeUpdates(this.#hass, (nachricht) => {
        this.#dashboard = {
          active: nachricht.active || [],
          counts: nachricht.counts || {},
          paused: Boolean(nachricht.paused),
        };
        // Auch die Regeluebersicht zeigt die laufenden Meldungen: welche
        // Regel gerade meldet, aendert sich mit ihnen.
        if (this.#seite === "dashboard" || this.#seite === "rules") this.#render();
      });
      this.#render();
    } catch (fehler) {
      this.#fehler = fehler.message || String(fehler);
      this.#render();
    }
  }

  async #ladeHistorie({ anhaengen = false } = {}) {
    const nummer = ++this.#anfragen.history;
    this.#history.loading = true;
    this.#render();

    try {
      const offset = anhaengen ? this.#history.events.length : 0;
      const antwort = await api.getHistory(
        this.#hass,
        buildQuery(this.#history.filter, offset)
      );
      // Eine spaetere Anfrage ist schon unterwegs: diese Antwort gilt nicht mehr.
      if (nummer !== this.#anfragen.history) return;

      this.#history.events = anhaengen
        ? [...this.#history.events, ...antwort.events]
        : antwort.events;
      this.#history.total = antwort.total;
      this.#history.hasMore = antwort.has_more;
      this.#history.areas = this.#bereiche();
      this.#fehler = null;
    } catch (fehler) {
      if (nummer === this.#anfragen.history) this.#fehler = fehler.message || String(fehler);
    } finally {
      if (nummer === this.#anfragen.history) {
        this.#history.loading = false;
        this.#render();
      }
    }
  }

  async #ladeDiscovery() {
    const nummer = ++this.#anfragen.discovery;
    this.#discovery.loading = true;
    this.#render();

    try {
      const antwort = await api.discover(this.#hass, {
        domain: this.#discovery.domain || null,
        search: this.#discovery.search || null,
        status: this.#discovery.status,
        limit: this.#discovery.limit,
      });
      // Wer "fen" und dann "fenster" tippt, will die Treffer fuer "fenster",
      // auch wenn die Antwort auf "fen" spaeter ankommt.
      if (nummer !== this.#anfragen.discovery) return;
      this.#discovery.entities = antwort.entities;
      this.#discovery.domainCounts = antwort.domain_counts || {};
      // Platz und Breite der Typ-Pillen bleiben stehen, auch wenn sich die
      // Zahlen beim Suchen aendern.
      const pillen = typPillen(
        { order: this.#discovery.domainOrder, widths: this.#discovery.domainWidths },
        this.#discovery.domainCounts
      );
      this.#discovery.domainOrder = pillen.order;
      this.#discovery.domainWidths = pillen.widths;
      this.#discovery.statusCounts = antwort.status_counts || {};
      this.#fehler = null;
    } catch (fehler) {
      if (nummer === this.#anfragen.discovery) this.#fehler = fehler.message || String(fehler);
    } finally {
      if (nummer === this.#anfragen.discovery) {
        this.#discovery.loading = false;
        this.#render();
      }
    }
  }

  async #ladeRegeluebersicht() {
    this.#ruleOverview.loading = true;
    this.#render();

    try {
      const konfiguration = await api.getConfig(this.#hass);
      this.#ruleOverview = { ...uebersichtAusKonfiguration(konfiguration), names: this.#namen() };
      this.#regelAnzahl = this.#ruleOverview.rules.length;
      this.#fehler = null;
    } catch (fehler) {
      this.#fehler = fehler.message || String(fehler);
    } finally {
      this.#ruleOverview.loading = false;
      this.#render();
    }
  }

  async #ladeRegeln(entityId, name) {
    try {
      const [konfiguration, optionen] = await Promise.all([
        api.getConfig(this.#hass),
        api.getSuggestions(this.#hass, entityId),
      ]);

      this.#rules = {
        entityId,
        entityName: name || this.#rules.entityName,
        rules: konfiguration.rules.filter((regel) => regel.entity_id === entityId),
        entwurf: null,
        states: optionen.states || [],
        attributes: optionen.attributes || [],
        names: this.#namen(),
        candidates: this.#kandidaten(),
        conditionOptions: {},
      };
      this.#seite = "rule-editor";
      this.#fehler = null;
    } catch (fehler) {
      this.#fehler = fehler.message || String(fehler);
    }
    this.#render();
  }

  #bereiche() {
    const registry = this.#hass?.areas || {};
    return Object.values(registry)
      .map((bereich) => ({ area_id: bereich.area_id, name: bereich.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // -- Ereignisse --------------------------------------------------------

  #onClick = (ereignis) => {
    const ziel = ereignis.composedPath().find((el) => el instanceof HTMLElement && el.dataset);
    if (!ziel) return;

    const knopf = ereignis
      .composedPath()
      .find((el) => el instanceof HTMLElement && (el.dataset.action || el.dataset.nav));

    if (knopf?.dataset.nav) {
      this.#wechsle(knopf.dataset.nav);
      return;
    }

    if (knopf?.dataset.action) {
      ereignis.stopPropagation();
      this.#aktion(knopf.dataset.action, knopf.dataset);
      return;
    }

    const nav = ereignis.composedPath().find((el) => el instanceof HTMLElement && el.dataset.page);
    if (nav) {
      this.#wechsle(nav.dataset.page);
      return;
    }

    const zeile = ereignis
      .composedPath()
      .find((el) => el instanceof HTMLElement && el.dataset.entity && el.classList.contains("row"));
    if (zeile) this.#zeigeEntity(zeile.dataset.entity);
  };

  #onKeydown = (ereignis) => {
    if (ereignis.key !== "Enter" && ereignis.key !== " ") return;
    const zeile = ereignis
      .composedPath()
      .find((el) => el instanceof HTMLElement && el.dataset.entity && el.classList.contains("row"));
    if (zeile) {
      ereignis.preventDefault();
      this.#zeigeEntity(zeile.dataset.entity);
    }
  };

  #onChange = (ereignis) => {
    const feld = ereignis.target;
    if (!(feld instanceof HTMLElement)) return;

    if (feld.dataset.import) {
      this.#dateiGewaehlt(feld.dataset.import, feld);
      return;
    }

    if (feld.dataset.ruleField) {
      this.#entwurfGeaendert(feld.dataset.ruleField, feld);
      return;
    }
    if (feld.dataset.condField) {
      this.#bedingungGeaendert(Number(feld.dataset.condIndex), feld.dataset.condField, feld);
      return;
    }
    if (feld.dataset.filter) {
      this.#filterGeaendert(feld.dataset.filter, feld.value);
    }
  };

  #onInput = (ereignis) => {
    const feld = ereignis.target;
    if (!(feld instanceof HTMLElement)) return;

    if (feld.dataset.ruleField) {
      // Ohne erneutes Zeichnen: der Fokus soll im Feld bleiben.
      this.#entwurfGeaendert(feld.dataset.ruleField, feld, { neuZeichnen: false });
      return;
    }
    if (feld.dataset.condField) {
      this.#bedingungGeaendert(Number(feld.dataset.condIndex), feld.dataset.condField, feld, {
        neuZeichnen: false,
      });
      return;
    }
    if (feld.dataset.filter === "suche") {
      this.#history.filter.search = feld.value;
      this.#entprellt(() => this.#ladeHistorie());
    }
    if (feld.dataset.ruleSearch !== undefined) {
      // Gesucht wird im geladenen Bestand; ein Abruf ist nicht noetig.
      this.#regelAnsicht.search = feld.value;
      this.#render();
    }
    if (feld.dataset.discovery === "search") {
      this.#discovery.search = feld.value;
      this.#discovery.limit = DISCOVERY_SCHRITT;
      this.#entprellt(() => this.#ladeDiscovery());
    }
  };

  #entprellTimer = null;

  #entprellt(fn) {
    if (this.#entprellTimer) clearTimeout(this.#entprellTimer);
    this.#entprellTimer = setTimeout(fn, ENTPRELLUNG);
  }

  #filterGeaendert(feld, wert) {
    const filter = this.#history.filter;
    if (feld === "typ") filter.types = wert ? [wert] : [];
    if (feld === "quelle") filter.sources = wert ? [wert] : [];
    if (feld === "bereich") filter.area_ids = wert ? [wert] : [];
    if (feld === "zeitraum") filter.zeitraum = wert;
    // Eine andere Seitengroesse beginnt die Liste von vorn: die bereits
    // geladenen Eintraege passen sonst nicht mehr zum Versatz.
    if (feld === "umfang") filter.limit = Number(wert);
    this.#ladeHistorie();
  }

  #entwurfGeaendert(feld, element, { neuZeichnen = true } = {}) {
    const entwurf = this.#rules.entwurf;
    if (!entwurf) return;

    // Art, Verknuepfung und Typ setzen Schaltflaechen (set-kind, set-logic,
    // set-type); hier kommen nur noch Eingabefelder an.
    if (feld === "operator") entwurf.operator = element.value;
    else if (feld === "threshold") entwurf.threshold = element.value;
    else if (feld === "release") entwurf.release_threshold = element.value;
    else if (feld === "message") entwurf.message_template = element.value;
    else if (feld === "duration") {
      const minuten = Number(element.value);
      entwurf.duration_seconds = minuten > 0 ? minuten * 60 : null;
    } else if (feld === "source") {
      entwurf.value_source = element.value
        ? { kind: "attribute", attribute: element.value }
        : { kind: "state", attribute: null };
    } else if (feld === "states") {
      entwurf.states = kommaListe(element.value);
    }

    if (neuZeichnen) this.#render();
  }

  /**
   * Eine weitere Bedingung hat sich geaendert.
   *
   * Die Werte werden hier nur uebernommen; geprueft wird im Backend. Ein
   * Wechsel der Entity holt deren Zustandswerte und Attribute nach, sonst
   * boete das Wertfeld die Auswahl der vorigen Entity an.
   */
  async #bedingungGeaendert(index, feld, element, { neuZeichnen = true } = {}) {
    const bedingung = this.#rules.entwurf?.extra_conditions?.[index];
    if (!bedingung) return;

    if (feld === "operator") bedingung.operator = element.value;
    else if (feld === "threshold") bedingung.threshold = element.value;
    else if (feld === "negate") bedingung.negate = element.checked;
    else if (feld === "source") {
      bedingung.value_source = element.value
        ? { kind: "attribute", attribute: element.value }
        : { kind: "state", attribute: null };
    } else if (feld === "states") {
      bedingung.states = kommaListe(element.value);
    } else if (feld === "entity") {
      const kennung = element.value.trim();
      if (kennung !== bedingung.entity_id) {
        bedingung.entity_id = kennung;
        // Die Werte der alten Entity passen nicht mehr zur neuen.
        bedingung.states = [];
        bedingung.value_source = { kind: "state", attribute: null };
        if (neuZeichnen) await this.#ladeBedingungsOptionen(kennung);
      }
    }

    if (neuZeichnen) this.#render();
  }

  /**
   * Holt Zustandswerte und Attribute einer Entity einer Teilbedingung.
   *
   * Eigenes, billiges Kommando statt ``get_suggestions``: die Entity muss
   * nicht uebernommen sein, und eine Vorschlagsanalyse waere fuer sie weder
   * noetig noch gewollt. Bereits geholte Entities werden nicht erneut
   * befragt.
   */
  async #ladeBedingungsOptionen(entityId) {
    if (!entityId || this.#rules.conditionOptions[entityId]) return;

    try {
      const antwort = await api.getEntityOptions(this.#hass, entityId);
      this.#rules.conditionOptions[entityId] = {
        states: antwort.states || [],
        attributes: antwort.attributes || [],
        exists: antwort.exists !== false,
      };
    } catch {
      // Eine unbekannte Kennung ist kein Fehler des Panels: der Hinweis im
      // Formular genuegt, und tippen laesst sich weiter.
      this.#rules.conditionOptions[entityId] = { states: [], attributes: [], exists: false };
    }
  }

  /** Die Entities aller Teilbedingungen eines Entwurfs nachladen. */
  async #ladeAlleBedingungsOptionen(entwurf) {
    for (const bedingung of entwurf?.extra_conditions || []) {
      await this.#ladeBedingungsOptionen(bedingung.entity_id);
    }
  }

  /**
   * Anzeigenamen aller Entities, fuer die Beschreibung verknuepfter Regeln.
   *
   * Eine Teilbedingung darf eine Entity betrachten, die nicht uebernommen
   * ist; ihr Name steht deshalb nicht in der Konfiguration, sondern nur in
   * Home Assistant selbst.
   */
  #namen() {
    const namen = {};
    for (const [entityId, zustand] of Object.entries(this.#hass?.states || {})) {
      namen[entityId] = zustand.attributes?.friendly_name || entityId;
    }
    return namen;
  }

  /** Die Vorschlagsliste des Entity-Felds im Regel-Editor. */
  #kandidaten() {
    return Object.entries(this.#hass?.states || {})
      .map(([entityId, zustand]) => ({
        entity_id: entityId,
        name: zustand.attributes?.friendly_name || entityId,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Fuehrt eine Aktion aus einem ``data-action`` aus.
   *
   * Was etwas veraendert, laeuft nicht zweimal gleichzeitig: ein Doppelklick
   * auf "Speichern" legte eine neue Regel doppelt an, weil sie beim zweiten
   * Klick noch keine Kennung hatte.
   */
  async #aktion(aktion, daten) {
    const handler = this.#aktionen[aktion];
    if (!handler) return;

    if (EINBLENDEN.has(aktion)) this.#einblenden ??= "list";
    const gesperrt = EINMALIG.has(aktion);
    if (gesperrt) {
      if (this.#laufend.has(aktion)) return;
      this.#laufend.add(aktion);
    }
    try {
      await handler(daten, aktion);
    } catch (fehler) {
      this.#fehler = fehler.message || String(fehler);
      this.#render();
    } finally {
      if (gesperrt) this.#laufend.delete(aktion);
    }
  }

  /** Aktionen, die gerade laufen; siehe ``EINMALIG``. */
  #laufend = new Set();

  /**
   * Je Aktion ein Handler, nach Bereich geordnet.
   *
   * Frueher eine einzige if-Kette ueber rund 400 Zeilen. Als Tabelle steht
   * jede Aktion fuer sich, und eine neue verlaengert keine Kette.
   */
  #aktionen = {
    "filter-dashboard": (daten) => {
      // Ein zweiter Klick auf dieselbe Kachel hebt den Filter wieder auf.
      this.#dashboardFilter = this.#dashboardFilter === daten.type ? null : daten.type;
      this.#render();
    },

    "show-today": async () => {
      this.#history.filter.zeitraum = "heute";
      this.#seite = "history";
      await this.#ladeHistorie();
    },

    "set-period": async (daten) => {
      this.#history.filter.zeitraum = daten.value;
      await this.#ladeHistorie();
    },

    "set-rule-filter": (daten) => {
      this.#regelAnsicht.filter = daten.value;
      this.#render();
    },

    "set-rule-group": (daten) => this.#regelAnsichtSetzen("group", daten.value),
    "set-rule-density": (daten) => this.#regelAnsichtSetzen("density", daten.value),

    "toggle-rule-section": (daten) => {
      const offen = this.shadowRoot
        .querySelector(`[data-action="toggle-rule-section"][data-key="${CSS.escape(daten.key)}"]`)
        ?.getAttribute("aria-expanded");
      this.#regelAnsicht.collapsed = {
        ...this.#regelAnsicht.collapsed,
        [daten.key]: offen === "true",
      };
      merkeAnsicht(this.#regelAnsicht);
      this.#render();
    },

    "show-all-room": (daten) => {
      // Nicht gemerkt: beim naechsten Oeffnen der Seite ist der Raum
      // wieder kurz. Aufgeklappt wird fuer einen Blick, nicht fuer immer.
      this.#regelAnsicht.expandedRooms = [...this.#regelAnsicht.expandedRooms, daten.key];
      this.#render();
    },

    "collapse-all-rules": (daten) => {
      // Eine Vorgabe fuer alle; einzelne Abschnitte lassen sich danach
      // wieder gezielt oeffnen oder schliessen.
      this.#regelAnsicht.collapsed = { "*": daten.value === "close" };
      merkeAnsicht(this.#regelAnsicht);
      this.#render();
    },

    "set-discovery-status": async (daten) => {
      this.#discovery.status = daten.value;
      this.#discovery.limit = DISCOVERY_SCHRITT;
      await this.#ladeDiscovery();
    },

    "set-domain": async (daten) => {
      this.#discovery.domain = daten.domain || "";
      this.#discovery.limit = DISCOVERY_SCHRITT;
      await this.#ladeDiscovery();
    },

    "toggle-domains": () => {
      this.#discovery.allDomains = !this.#discovery.allDomains;
      this.#render();
    },

    "discovery-more": async () => {
      // Das Backend laesst hoechstens 500 Treffer zu; darueber hilft nur
      // noch eingrenzen.
      this.#discovery.limit = Math.min(this.#discovery.limit + DISCOVERY_SCHRITT, 500);
      await this.#ladeDiscovery();
    },

    "open-integration": () => {
      // Navigation innerhalb von Home Assistant, ohne die Seite neu zu
      // laden: Adresse setzen und dem Frontend Bescheid geben.
      history.pushState(null, "", INTEGRATION_PFAD);
      window.dispatchEvent(new CustomEvent("location-changed"));
    },

    // -- Regel-Editor: Schalter statt Auswahlfelder ----------------------
    "set-kind": (daten) => {
      const ziel = this.#editorZiel(daten.index);
      if (!ziel) return;
      ziel.kind = daten.value;
      this.#render();
    },

    "toggle-state": (daten) => {
      const ziel = this.#editorZiel(daten.index);
      if (!ziel) return;
      const werte = new Set(ziel.states || []);
      if (werte.has(daten.value)) werte.delete(daten.value);
      else werte.add(daten.value);
      ziel.states = [...werte];
      this.#render();
    },

    "set-logic": (daten) => this.#entwurfSetzen({ logic: daten.value }),
    "set-type": (daten) => this.#entwurfSetzen({ type: daten.value }),
    "set-duration": (daten) => {
      const minuten = Number(daten.value);
      this.#entwurfSetzen({ duration_seconds: minuten > 0 ? minuten * 60 : null });
    },

    "insert-placeholder": (daten) => {
      const entwurf = this.#rules.entwurf;
      if (!entwurf) return;
      const bisher = entwurf.message_template || "";
      entwurf.message_template = `${bisher}${bisher && !bisher.endsWith(" ") ? " " : ""}${daten.value}`;
      this.#render();
    },

    "show-rules": async (daten) => {
      await this.#ladeRegeln(daten.entity, daten.name);
    },

    "new-rule": () => {
      this.#rules.importHinweis = false;
      this.#rules.importAuswahl = null;
      this.#entwurfOeffnen(
        leereRegel(this.#rules.entityId, istMesswert(this.#hass?.states?.[this.#rules.entityId]))
      );
      this.#render();
    },

    "edit-rule": async (daten) => {
      // Aus der Uebersicht heraus sind die Regeln der Entity noch nicht
      // geladen; ohne das faende der Editor nichts zu bearbeiten.
      if (daten.entity && this.#rules.entityId !== daten.entity) {
        await this.#ladeRegeln(daten.entity, daten.name);
      }
      const regel = this.#rules.rules.find((eintrag) => eintrag.rule_id === daten.rule);
      this.#rules.importHinweis = false;
      this.#rules.importAuswahl = null;
      if (regel) {
        // Eigene Kopien der Teilbedingungen: sonst veraendert das Formular
        // die geladene Regel mit, und ein Abbruch waere keiner.
        this.#entwurfOeffnen({
          ...regel,
          extra_conditions: (regel.extra_conditions || []).map((bedingung) =>
            ohneVerneinung({ ...bedingung, entity_id: bedingung.entity_id || "" })
          ),
        });
        this.#seite = "rule-editor";
        this.#render();
        await this.#ladeAlleBedingungsOptionen(this.#rules.entwurf);
        this.#render();
      }
    },

    "add-condition": () => {
      const entwurf = this.#rules.entwurf;
      if (!entwurf) return;
      entwurf.extra_conditions = [...(entwurf.extra_conditions || []), leereBedingung()];
      this.#render();
    },

    "remove-condition": (daten) => {
      const entwurf = this.#rules.entwurf;
      if (!entwurf) return;
      const index = Number(daten.index);
      entwurf.extra_conditions = (entwurf.extra_conditions || []).filter(
        (_eintrag, stelle) => stelle !== index
      );
      this.#render();
    },

    // Aus dem Editor zur Seite der Entity: ihre Regeln, Ersetzen, Entfernen.
    // Bisher ging das nur ueber "Abbrechen", und das sagt es nicht.
    "show-entity": () => {
      if (!this.#entwurfVerwerfen()) return;
      this.#entwurfOeffnen(null);
      this.#rules.importHinweis = false;
      this.#rules.importAuswahl = null;
      this.#einblenden = "page";
      this.#render();
    },

    "cancel-rule": () => {
      this.#entwurfOeffnen(null);
      this.#rules.importHinweis = false;
      this.#rules.importAuswahl = null;
      this.#render();
    },

    // -- Export und Import ----------------------------------------------
    "export-rules": async () => {
      const konfiguration = await api.getConfig(this.#hass);
      this.#herunterladen(
        exportDokument(konfiguration, { version: MODULE_VERSION }),
        dateiname()
      );
    },

    "export-rule": () => {
      // Was im Editor steht, auch wenn es noch nicht gespeichert ist.
      this.#herunterladen(
        exportDokument({ rules: [entwurfZuRegel(this.#rules.entwurf)] }, { version: MODULE_VERSION }),
        dateiname(this.#rules.entityId)
      );
    },

    "pick-import": (daten) => {
      this.shadowRoot.querySelector(`input[data-import="${daten.target}"]`)?.click();
    },

    "choose-import-rule": async (daten) => {
      const kandidat = this.#rules.importAuswahl?.[Number(daten.index)];
      if (kandidat) await this.#ladeInEditor(kandidat);
    },

    "cancel-import-choice": () => {
      this.#rules.importAuswahl = null;
      this.#render();
    },

    "cancel-import": async () => {
      this.#import = null;
      this.#seite = "rules";
      await this.#ladeRegeluebersicht();
    },

    "apply-import": async () => {
      const antwort = await api.importRules(this.#hass, this.#import.dokument, false);
      this.#import = null;
      this.#seite = "rules";
      await this.#ladeRegeluebersicht();
      this.#ruleOverview.notice = antwort.adopt?.length
        ? t("transfer.doneAdopted", { count: antwort.rule_count, entities: antwort.adopt.length })
        : t("transfer.done", { count: antwort.rule_count });
      this.#render();
    },

    "save-rule": async () => {
      await api.saveRule(this.#hass, entwurfZuRegel(this.#rules.entwurf));
      await this.#ladeRegeln(this.#rules.entityId);
    },

    "back-to-rules": async () => {
      // Auch aus dem Editor heraus: ein offener Entwurf ist damit verworfen
      // -- mit Rueckfrage, wenn darin etwas geaendert wurde.
      if (!this.#entwurfVerwerfen()) return;
      this.#entwurfOeffnen(null);
      await this.#ladeRegeluebersicht();
      this.#seite = "rules";
      this.#render();
    },

    "delete-rule": async (daten) => {
      if (!confirm(t("panel.confirmDeleteRule"))) return;
      await api.deleteRule(this.#hass, daten.rule);
      if (this.#seite === "rules") await this.#ladeRegeluebersicht();
      else await this.#ladeRegeln(this.#rules.entityId);
    },

    "replace-entity": async (daten) => {
      // Die aktuelle Kennung steht im Text und als Vorgabe im Feld: beim
      // Geraetetausch unterscheidet sich die neue oft nur in einem Wort,
      // und aus dem Kopf getippt trifft man sie selten.
      const neu = prompt(t("panel.replacePrompt", { entity: daten.entity }), daten.entity);
      if (!neu) return;
      const kennung = neu.trim();
      if (!kennung || kennung === daten.entity) return;
      await api.replaceEntity(this.#hass, daten.entity, kennung);
      // Der Name der neuen Entity, nicht der zuletzt gezeigte der alten.
      await this.#ladeRegeln(
        kennung,
        this.#hass?.states?.[kennung]?.attributes?.friendly_name || kennung
      );
    },

    "start-setup": async () => {
      await this.#einrichtungErledigt();
      this.#seite = "discovery";
      await this.#ladeDiscovery();
    },

    "skip-setup": async () => {
      await this.#einrichtungErledigt();
      this.#seite = "dashboard";
      this.#render();
    },

    "load-more": async () => {
      await this.#ladeHistorie({ anhaengen: true });
    },

    "deactivate-event": async (daten) => {
      await api.deactivateEvent(this.#hass, daten.event);
      // Das Abonnement meldet die neue Lage von selbst; die Historie wird
      // nur neu geholt, wenn sie gerade zu sehen ist.
      if (this.#seite === "history") await this.#ladeHistorie();
    },

    "reactivate-event": async (daten) => {
      await api.reactivateEvent(this.#hass, daten.event);
      if (this.#seite === "history") await this.#ladeHistorie();
    },

    "delete-event": async (daten) => {
      // Geloescht ist geloescht: auch ein einzelner Eintrag kommt nicht
      // wieder. Bisher fragte nur "Alle loeschen" nach.
      if (!confirm(t("panel.confirmDeleteEvent"))) return;
      await api.deleteEvent(this.#hass, daten.event);
      await this.#ladeHistorie();
    },

    "clear-history": async () => {
      // Ausdrueckliche Bestaetigung (Spezifikation 39).
      if (!confirm(t("panel.confirmClearHistory"))) return;
      await api.clearHistory(this.#hass);
      await this.#ladeHistorie();
    },

    "add-entity": async (daten) => {
      await api.addEntities(this.#hass, [daten.entity]);
      // Auch "Ohne Regel uebernehmen" am Vorschlag: gemeint ist "ohne
      // *diese* Regel", nicht "ohne jede".
      delete this.#discovery.suggestions[daten.entity];
      // Gleich weiter in den Editor: eine uebernommene Entity ohne Regel
      // meldet nichts. Frueher blieb man in der Liste stehen, die Zeile
      // sprang um, und dass noch ein zweiter Schritt fehlt, sagte niemand.
      // Wer hier abbricht, findet die Entity auf der Seite ihrer Regeln
      // und in der Uebersicht unter "ohne Regel".
      await this.#ladeRegeln(daten.entity, daten.name);
      if (this.#seite === "rule-editor") {
        this.#entwurfOeffnen(
          leereRegel(daten.entity, istMesswert(this.#hass?.states?.[daten.entity]))
        );
        this.#render();
      }
    },

    "remove-entity": async (daten) => {
      if (!confirm(t("panel.confirmRemoveEntity"))) return;
      await api.removeEntity(this.#hass, daten.entity);
      if (this.#seite === "rules" || this.#seite === "rule-editor") {
        // Von der Seite ihrer Regeln aus entfernt: die Seite gibt es
        // danach nicht mehr, also zurueck zur Uebersicht.
        this.#seite = "rules";
        await this.#ladeRegeluebersicht();
        return;
      }
      await this.#ladeDiscovery();
    },

    "show-suggestions": async (daten) => {
      // Derselbe Knopf klappt wieder ein.
      if (this.#discovery.suggestions[daten.entity]) {
        delete this.#discovery.suggestions[daten.entity];
        this.#render();
        return;
      }
      const antwort = await api.getSuggestions(this.#hass, daten.entity);
      this.#discovery.suggestions[daten.entity] = antwort.suggestions;
      this.#render();
    },

    "accept-suggestion": async (daten) => {
      await this.#uebernehmeVorschlag(daten.entity, daten.suggestion);
    },
  };

  /** Darstellung der Regeluebersicht umstellen und im Browser merken. */
  #regelAnsichtSetzen(feld, wert) {
    this.#regelAnsicht[feld] = wert;
    merkeAnsicht(this.#regelAnsicht);
    this.#render();
  }

  /** Einen Wert des offenen Entwurfs setzen, den eine Schaltflaeche waehlt. */
  /** Oeffnet einen Entwurf im Editor (oder schliesst ihn mit ``null``). */
  #entwurfOeffnen(entwurf, { gespeichert = true } = {}) {
    this.#rules.entwurf = entwurf;
    this.#entwurfStand = entwurf && gespeichert ? JSON.stringify(entwurf) : null;
  }

  /**
   * Ob der Editor verlassen werden darf. Fragt nach, wenn der Entwurf
   * Aenderungen traegt, die sonst verloren gingen.
   */
  #entwurfVerwerfen() {
    const entwurf = this.#rules.entwurf;
    if (!entwurf || JSON.stringify(entwurf) === this.#entwurfStand) return true;
    return window.confirm(t("editor.confirmDiscard"));
  }

  #entwurfSetzen(werte) {
    if (!this.#rules.entwurf) return;
    Object.assign(this.#rules.entwurf, werte);
    this.#render();
  }

  /** Der Assistent erscheint nur einmal (Spezifikation 67). */
  async #einrichtungErledigt() {
    await api.setSettings(this.#hass, { setup_completed: true });
    this.#setupErledigt = true;
  }

  /**
   * Eine Datei wurde gewaehlt -- fuer den Editor oder fuer die Uebersicht.
   *
   * Im Editor wird eine Regel in den Entwurf geladen und nichts gespeichert.
   * In der Uebersicht entsteht zuerst der Plan des Backends; angelegt wird
   * erst auf "importieren".
   */
  async #dateiGewaehlt(ziel, feld) {
    const datei = feld.files?.[0];
    // Leeren, damit dieselbe Datei ein zweites Mal gewaehlt werden kann.
    feld.value = "";
    if (!datei) return;

    let dokument;
    try {
      dokument = liesDatei(await datei.text());
    } catch (fehler) {
      this.#fehler = transferText(fehler);
      this.#render();
      return;
    }
    this.#fehler = null;

    if (ziel === "editor") {
      const kandidaten = editorKandidaten(dokument);
      if (!kandidaten.length) {
        this.#fehler = t("transfer.error.empty");
      } else if (kandidaten.length === 1) {
        await this.#ladeInEditor(kandidaten[0]);
        return;
      } else {
        this.#rules.importAuswahl = kandidaten;
      }
      this.#render();
      return;
    }

    this.#import = { datei: datei.name, dokument, plan: null, loading: true };
    this.#seite = "rule-import";
    this.#render();
    try {
      this.#import.plan = await api.importRules(this.#hass, dokument, true);
      this.#import.loading = false;
    } catch (fehler) {
      this.#import = null;
      this.#seite = "rules";
      this.#fehler = transferText(fehler);
    }
    this.#render();
  }

  /** Laedt eine Regel aus einer Datei in den offenen Editor. */
  async #ladeInEditor(roh) {
    const entityId = this.#rules.entityId;
    const offen = this.#rules.entwurf || {};
    const regel = fuerEntity(roh, entityId, offen.rule_id);
    this.#entwurfOeffnen(
      {
        ...leereRegel(entityId),
        ...regel,
      // Eine Stufe bleibt in ihrer Gruppe; ersetzt wird nur ihr Inhalt.
        group_id: offen.group_id ?? null,
        level: offen.level ?? null,
        extra_conditions: regel.extra_conditions.map(ohneVerneinung),
      },
      { gespeichert: false }
    );
    this.#rules.importAuswahl = null;
    this.#rules.importHinweis = true;
    this.#render();
    await this.#ladeAlleBedingungsOptionen(this.#rules.entwurf);
    this.#render();
  }

  /** Bietet ein Dokument als Datei zum Herunterladen an. */
  #herunterladen(dokument, name) {
    const blob = new Blob([`${JSON.stringify(dokument, null, 2)}\n`], { type: "application/json" });
    const adresse = URL.createObjectURL(blob);
    const verweis = document.createElement("a");
    verweis.href = adresse;
    verweis.download = name;
    verweis.style.display = "none";
    // Ausserhalb des Shadow DOM: nicht jeder Browser laedt sonst herunter.
    document.body.appendChild(verweis);
    verweis.click();
    verweis.remove();
    setTimeout(() => URL.revokeObjectURL(adresse), 1000);
  }

  async #uebernehmeVorschlag(entityId, key) {
    const vorschlaege = this.#discovery.suggestions[entityId] || [];
    const vorschlag = vorschlaege.find((eintrag) => eintrag.key === key);
    if (!vorschlag) return;

    await api.addEntities(this.#hass, [entityId]);
    await api.saveRule(this.#hass, {
      entity_id: entityId,
      kind: vorschlag.kind,
      type: vorschlag.type,
      states: vorschlag.states,
      operator: vorschlag.operator,
      threshold: vorschlag.threshold,
      release_threshold: vorschlag.release_threshold,
      duration_seconds: vorschlag.duration_seconds,
      message_template: vorschlag.message_template,
    });

    delete this.#discovery.suggestions[entityId];
    await this.#ladeDiscovery();
  }

  #zeigeEntity(entityId) {
    // Klick oeffnet die Home-Assistant-Detailansicht (Spezifikation 71).
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        detail: { entityId },
        bubbles: true,
        composed: true,
      })
    );
  }

  #wechsle(seite) {
    if (this.#seite === seite) return;
    this.#seite = seite;
    this.#fehler = null;
    this.#einblenden = "page";
    // Ein Import in der Vorschau verfaellt, wer die Seite verlaesst.
    this.#import = null;

    if (seite === "rule-editor") return;
    if (seite === "rules") this.#ladeRegeluebersicht();
    else if (seite === "history") this.#ladeHistorie();
    else if (seite === "discovery") this.#ladeDiscovery();
    else this.#render();
  }

  // -- Darstellung -------------------------------------------------------

  #render() {
    const locale = this.#hass?.locale?.language || navigator.language;
    // Die Sprache vor jedem Zeichnen setzen: sie kann sich im laufenden
    // Betrieb aendern, wenn der Anwender sie in Home Assistant umstellt.
    waehleSprache(this.#hass);
    // Zustaende und Attribute nennt das Panel so, wie Home Assistant sie nennt.
    setzeHass(this.#hass);
    const fokus = this.#merkeFokus();
    const neuerFehler = Boolean(this.#fehler) && this.#fehler !== this.#fehlerGezeigt;

    this.shadowRoot.innerHTML = `
      <header>
        <div class="brand">
          <span class="brand-mark">${icon("bell", 22)}</span>
          <h1>${t("app.title")}</h1>
        </div>
        <nav ${this.#seite === "welcome" ? 'hidden=""' : ""}>
          ${SEITEN.map(
            (seite) =>
              `<button data-page="${seite}" ${
                this.#aktiveSeite() === seite ? 'aria-current="page"' : ""
              }${this.#reiterName(seite)}>${t(`nav.${seite}`)}${this.#zaehler(seite)}</button>`
          ).join("")}
        </nav>
      </header>
      <main${this.#einblenden ? ` class="enter-${this.#einblenden}"` : ""}>
        ${this.#versionshinweis()}
        ${
          this.#fehler
            ? // Maskiert: der Text kommt aus dem Backend und gibt dabei die
              // Eingabe wieder -- etwa die Kennung aus dem Dialog zum
              // Ersetzen einer Entity (Issue 15).
              `<div class="error" data-fehler${neuerFehler ? ' role="alert"' : ""}>${escapeHtml(
                this.#fehler
              )}</div>`
            : ""
        }
        ${this.#inhalt(locale)}
      </main>
    `;

    this.#stelleFokusHer(fokus);

    // Ein neuer Fehler steht oben, die Aktion war vielleicht weit unten:
    // ins Bild holen, sonst bleibt das Scheitern unbemerkt.
    if (neuerFehler) {
      this.shadowRoot.querySelector("[data-fehler]")?.scrollIntoView?.({ block: "nearest" });
    }
    this.#fehlerGezeigt = this.#fehler;

    // Eingeblendet wird, was fertig geladen ist. Waehrend eine Seite noch
    // laedt, bleibt der Wunsch stehen -- sonst blendete nur der Hinweis
    // "Wird geladen" ein, und die eigentliche Liste spraenge danach doch.
    if (!this.shadowRoot.querySelector("main .loading")) this.#einblenden = null;
  }

  /**
   * Merkt sich das aktive Eingabefeld samt Schreibmarke.
   *
   * Das Panel zeichnet sich vollstaendig neu. Ohne diese Rettung verliert ein
   * Suchfeld bei jedem Tastendruck den Fokus, und man kann kein Wort tippen.
   */
  #merkeFokus() {
    const element = this.shadowRoot.activeElement;
    if (!(element instanceof HTMLElement)) return null;

    const kennung = element.dataset.filter
      ? `[data-filter="${element.dataset.filter}"]`
      : element.dataset.discovery
        ? `[data-discovery="${element.dataset.discovery}"]`
        : element.dataset.ruleField
          ? `[data-rule-field="${element.dataset.ruleField}"]`
          : element.dataset.condField
            ? `[data-cond-field="${element.dataset.condField}"]` +
              `[data-cond-index="${element.dataset.condIndex}"]`
            : null;

    const gefunden =
      kennung || (element.dataset.ruleSearch !== undefined ? "[data-rule-search]" : null);
    if (!gefunden) return null;
    return { kennung: gefunden, position: element.selectionStart ?? null };
  }

  #stelleFokusHer(fokus) {
    if (!fokus) return;

    const element = this.shadowRoot.querySelector(fokus.kennung);
    if (!(element instanceof HTMLElement)) return;

    element.focus();
    if (fokus.position !== null && typeof element.setSelectionRange === "function") {
      try {
        element.setSelectionRange(fokus.position, fokus.position);
      } catch {
        // Nicht jedes Eingabefeld erlaubt eine Schreibmarke.
      }
    }
  }

  #versionshinweis() {
    if (this.#backendZuAlt) {
      return `<div class="error">
        ${t("panel.backendOutdated", { version: MODULE_VERSION })}
      </div>`;
    }
    if (versionsKonflikt.erkannt) {
      return `<div class="error">
        ${t("panel.versionMismatch", {
          frontend: versionsKonflikt.frontend,
          backend: versionsKonflikt.backend,
        })}
      </div>`;
    }
    return "";
  }

  #inhalt(locale) {
    if (this.#seite === "welcome") return this.#willkommen();
    if (this.#seite === "rules") {
      return renderRuleOverview({
        ...this.#ruleOverview,
        ...this.#regelAnsicht,
        active: this.#dashboard.active,
      });
    }
    if (this.#seite === "rule-import" && this.#import) {
      return renderImport({ ...this.#import, names: this.#namen() });
    }
    if (this.#seite === "rule-editor") {
      return renderRules({
        ...this.#rules,
        active: this.#dashboard.active,
        ...this.#editorUmfeld(),
      });
    }
    if (this.#seite === "history") return renderHistory(this.#history, locale);
    if (this.#seite === "discovery") return renderDiscovery(this.#discovery);
    return renderDashboard(
      {
        ...this.#dashboard,
        filter: this.#dashboardFilter,
        areas: Object.fromEntries(this.#bereiche().map((b) => [b.area_id, b.name])),
        version: MODULE_VERSION,
      },
      locale
    );
  }

  /** Die Bedingung, die eine Schaltflaeche des Editors meint. */
  #editorZiel(index) {
    const entwurf = this.#rules.entwurf;
    if (!entwurf) return null;
    if (index === undefined || index === "") return entwurf;
    return entwurf.extra_conditions?.[Number(index)] || null;
  }

  /**
   * Was der Editor ueber die beteiligten Entities wissen muss: ihren Wert in
   * diesem Augenblick, und wie Home Assistant ihre Zustaende nennt.
   *
   * Die Namen kommen von Home Assistant selbst -- "offen" statt ``on`` haengt
   * von Geraeteklasse und Sprache ab, und beides kennt nur das Frontend.
   */
  #editorUmfeld() {
    const entwurf = this.#rules.entwurf;
    if (!entwurf) return {};

    const eigene = this.#rules.entityId;
    const beteiligte = new Map([[eigene, this.#rules.states]]);
    for (const bedingung of entwurf.extra_conditions || []) {
      if (bedingung.entity_id) {
        beteiligte.set(
          bedingung.entity_id,
          this.#rules.conditionOptions[bedingung.entity_id]?.states || []
        );
      }
    }

    const current = {};
    const labels = {};
    for (const [entityId, zustaende] of beteiligte) {
      const stand = this.#hass?.states?.[entityId];
      if (!stand) continue;
      current[entityId] = { state: stand.state, attributes: stand.attributes || {} };
      labels[entityId] = {};
      for (const zustand of new Set([...(zustaende || []), stand.state])) {
        try {
          labels[entityId][zustand] = this.#hass.formatEntityState?.(stand, zustand) || zustand;
        } catch {
          labels[entityId][zustand] = zustand;
        }
      }
    }
    return { current, labels };
  }

  /** Der Reiter, der als gewaehlt gilt; der Editor gehoert zu den Regeln. */
  #aktiveSeite() {
    return this.#seite === "rule-editor" || this.#seite === "rule-import" ? "rules" : this.#seite;
  }

  /** Die Zahl am Reiter: laufende Meldungen und Regelbestand. */
  #zaehler(seite) {
    const anzahl = this.#anzahlAmReiter(seite);
    return anzahl ? `<span class="count">${anzahl}</span>` : "";
  }

  #anzahlAmReiter(seite) {
    if (seite === "dashboard") return this.#dashboard.active.length;
    if (seite === "rules") return this.#regelAnzahl;
    return 0;
  }

  /**
   * Der Name des Reiters fuer Screenreader. Ohne ihn lasen sie Name und Zahl
   * als ein Wort -- "Regeln12".
   */
  #reiterName(seite) {
    const anzahl = this.#anzahlAmReiter(seite);
    if (!anzahl) return "";
    return ` aria-label="${escapeHtml(t("nav.countLabel", { page: t(`nav.${seite}`), count: anzahl }))}"`;
  }

  #willkommen() {
    return `
      <div class="empty">
        <strong>${t("panel.welcomeTitle")}</strong>
        <span>${t("panel.welcomeText")}</span>
        <div style="margin-top: 24px; display: flex; gap: 8px; justify-content: center">
          <button class="action" data-action="start-setup">${t("panel.startSetup")}</button>
          <button class="action secondary" data-action="skip-setup">${t("panel.skipSetup")}</button>
        </div>
      </div>
    `;
  }
}

// Home Assistant kann das Modul mehr als einmal laden -- als Panel und noch
// einmal ueber einen zweiten Pfad nach einer Aktualisierung. Ein zweites
// ``define`` wirft dann einen Fehler ins Protokoll; im Systemtest von
// 1.5.0-rc1 stand genau der dort. Die Card schuetzt sich laengst ebenso.
if (!customElements.get("notification-center-panel")) {
  customElements.define("notification-center-panel", NotificationCenterPanel);
}
