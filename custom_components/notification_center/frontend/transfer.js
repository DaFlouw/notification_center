/**
 * Regeln exportieren und importieren -- fuer den Umzug auf eine andere Anlage
 * oder von einer Entity auf die naechste.
 *
 * Ohne Browser-APIs, damit es sich ohne Browser pruefen laesst. Herunterladen
 * und Datei-Auswahl erledigt das Panel.
 *
 * Exportiert wird hier, weil nur das Frontend auch den ungespeicherten Stand
 * des Editors kennt. Was beim Import einer ganzen Datei geschieht, entscheidet
 * das Backend (``storage/transfer.py``); beide muessen dasselbe Format
 * sprechen, und ``tests/unit/test_architecture.py`` haelt die beiden
 * Kennungen gleich.
 */

/** Kennzeichnet eine Datei als Regel-Export dieser Integration. */
export const TRANSFER_FORMAT = "notification_center.rules";

/** Version des Formats. Eine neuere Datei wird abgelehnt statt halb gelesen. */
export const TRANSFER_VERSION = 1;

/** Ein Fehler beim Lesen der Datei; ``code`` waehlt den Text. */
export class TransferFehler extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

/**
 * Baut die Datei aus Regeln und Gruppen, wie ``get_config`` sie liefert.
 *
 * Eine Regel, deren Gruppe mitkommt, steht nur in der Gruppe. Eine Stufe ohne
 * ihre Gruppe wird zur eigenen Regel -- sonst verwiese sie auf eine Gruppe,
 * die es in der Datei nicht gibt.
 */
export function exportDokument({ rules = [], groups = [] }, { version = null, jetzt = new Date() } = {}) {
  const gruppen = new Set(groups.map((gruppe) => gruppe.group_id));
  const einzeln = rules
    .filter((regel) => !(regel.group_id && gruppen.has(regel.group_id)))
    .map((regel) => (regel.group_id ? { ...regel, group_id: null, level: null } : regel));

  return {
    format: TRANSFER_FORMAT,
    version: TRANSFER_VERSION,
    exported_at: jetzt.toISOString(),
    integration_version: version,
    rules: einzeln,
    groups,
  };
}

/**
 * Liest den Text einer Datei und prueft ihren Kopf.
 *
 * Die Eintraege selbst prueft erst das Backend: ein fehlerhafter soll die
 * uebrigen nicht mitreissen, und welcher es ist, sagt der Importplan.
 */
export function liesDatei(text) {
  let daten;
  try {
    daten = JSON.parse(text);
  } catch {
    throw new TransferFehler("json");
  }

  if (!daten || typeof daten !== "object" || daten.format !== TRANSFER_FORMAT) {
    throw new TransferFehler("format");
  }
  if (!Number.isInteger(daten.version) || daten.version < 1) throw new TransferFehler("format");
  if (daten.version > TRANSFER_VERSION) throw new TransferFehler("version");

  const rules = daten.rules ?? [];
  const groups = daten.groups ?? [];
  if (!Array.isArray(rules) || !Array.isArray(groups)) throw new TransferFehler("format");
  if (!rules.length && !groups.length) throw new TransferFehler("empty");
  return { ...daten, rules, groups };
}

/**
 * Was sich aus einer Datei in den Editor laden laesst.
 *
 * Der Editor bearbeitet eine Regel. Die Stufen einer Eskalationsgruppe
 * erscheinen deshalb einzeln -- als Vorlage fuer eine eigene Regel.
 */
export function editorKandidaten(dokument) {
  const istRegel = (eintrag) => eintrag && typeof eintrag === "object" && typeof eintrag.kind === "string";
  return [
    ...(dokument.rules || []).filter(istRegel),
    ...(dokument.groups || []).flatMap((gruppe) => (gruppe?.rules || []).filter(istRegel)),
  ];
}

/**
 * Eine Regel aus der Datei, umgeschrieben auf die Entity, deren Editor offen ist.
 *
 * Bedingungen, die in der Datei die Entity der Regel selbst meinten, meinen
 * danach die neue -- so wandert "Fenster offen *und* Fenster laenger als ..."
 * als Ganzes mit. Bedingungen auf andere Entities behalten ihre Kennung.
 *
 * ``rule_id`` kommt vom Aufrufer: beim Bearbeiten die der offenen Regel, bei
 * einer neuen keine. Die Kennung aus der Datei bleibt draussen -- auf dieser
 * Anlage meint sie womoeglich eine ganz andere Regel.
 */
export function fuerEntity(roh, entityId, ruleId = null) {
  const quelle = roh.entity_id;
  const { rule_id: _kennung, group_id: _gruppe, level: _stufe, ...rest } = roh;
  const regel = {
    ...rest,
    entity_id: entityId,
    states: [...(roh.states || [])],
    extra_conditions: (roh.extra_conditions || []).map((bedingung) => ({
      ...bedingung,
      entity_id: !bedingung.entity_id || bedingung.entity_id === quelle ? "" : bedingung.entity_id,
      states: [...(bedingung.states || [])],
    })),
  };
  return ruleId ? { ...regel, rule_id: ruleId } : regel;
}

/** Ein Dateiname, der sagt, was drin ist und von wann. */
export function dateiname(entityId = null, jetzt = new Date()) {
  const tag = jetzt.toISOString().slice(0, 10);
  if (!entityId) return `notification-center-regeln-${tag}.json`;
  const teil = String(entityId).split(".").pop().replace(/[^a-z0-9_-]+/gi, "_");
  return `notification-center-regel-${teil}-${tag}.json`;
}
