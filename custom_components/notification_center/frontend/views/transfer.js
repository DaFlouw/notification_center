/**
 * Export und Import in der Regeluebersicht.
 *
 * Der Import zeigt zuerst, was geschehen wuerde -- neu, schon vorhanden,
 * Entity fehlt, ungueltig --, und legt erst auf Klick an. Den Plan erstellt
 * das Backend; hier steht nur seine Darstellung.
 */

import { escapeHtml, typeLabel } from "../format.js";
import { t } from "../i18n.js";
import { beschreibung } from "./rules.js";

/** In dieser Reihenfolge stehen die Ausgaenge im Plan. */
const AUSGAENGE = ["new", "duplicate", "missing_entity", "invalid"];

/** Pille je Ausgang; Farben aus dem Konzept, keine neuen. */
const PILLE = {
  new: "pill ok",
  duplicate: "pill",
  missing_entity: "badge uncertain",
  invalid: "pill alarm",
};

/** Die unscheinbare Zeile unter der Regeluebersicht. */
export function transferFuss({ mitExport = true } = {}) {
  return `
    <div class="footer-link end">
      ${
        mitExport
          ? `<button class="btn quiet" data-action="export-rules">${t("transfer.exportAll")}</button>`
          : ""
      }
      <button class="btn quiet" data-action="pick-import" data-target="overview">${t("transfer.import")}</button>
      ${dateiFeld("overview")}
    </div>
  `;
}

/** Das unsichtbare Dateifeld; der Knopf davor oeffnet es. */
export function dateiFeld(ziel) {
  return `<input type="file" accept="application/json,.json" data-import="${ziel}" hidden>`;
}

/** Die Vorschau eines Imports. */
export function renderImport(state) {
  const { datei = "", plan = null, loading = false, names = {} } = state;

  if (loading || !plan) return `<div class="loading">${t("common.loading")}</div>`;

  const anzahl = plan.rule_count || 0;
  const eintraege = [...(plan.items || [])].sort(
    (a, b) => AUSGAENGE.indexOf(a.status) - AUSGAENGE.indexOf(b.status) || a.index - b.index
  );

  return `
    <div class="editor-head">
      <div>
        <button class="link" data-action="cancel-import">${t("rules.backToAll")}</button>
        <h2>${t("transfer.title")}</h2>
        <div class="mono">${escapeHtml(datei)}</div>
      </div>
      <div class="footer-link">
        <button class="action secondary" data-action="cancel-import">${t("common.cancel")}</button>
        <button class="action" data-action="apply-import" ${anzahl ? "" : "disabled"}>${
          anzahl ? t("transfer.apply", { count: anzahl }) : t("transfer.nothing")
        }</button>
      </div>
    </div>

    <section class="card pad">
      <div class="chips">
        ${AUSGAENGE.filter((status) => plan.counts?.[status])
          .map(
            (status) =>
              `<span class="${PILLE[status]}">${t(`transfer.count.${status}`, {
                count: plan.counts[status],
              })}</span>`
          )
          .join("")}
      </div>
      <p class="why">${t("transfer.explain")}</p>
      ${
        plan.adopt?.length
          ? `<div class="row-sub">${t("transfer.adopt", {
              entities: plan.adopt.map((kennung) => names[kennung] || kennung).join(", "),
            })}</div>`
          : ""
      }
    </section>

    <ul class="card rows">
      ${eintraege.map((eintrag) => zeile(eintrag, names)).join("")}
    </ul>
  `;
}

function zeile(eintrag, names) {
  const kennung = eintrag.entity_id || "";
  const titel = names[kennung] || kennung || t("transfer.unnamed");
  return `
    <li class="row" data-status="${escapeHtml(eintrag.status)}">
      <span class="${PILLE[eintrag.status] || "pill"}">${t(`transfer.status.${eintrag.status}`)}</span>
      <span class="row-body">
        <span class="entity-name">${escapeHtml(titel)}</span>
        <span class="row-sub">${detail(eintrag, names)}</span>
      </span>
      ${typPille(eintrag)}
    </li>
  `;
}

function detail(eintrag, names) {
  if (eintrag.status === "invalid") return escapeHtml(eintrag.error || "");
  if (eintrag.status === "missing_entity") {
    return escapeHtml(t("transfer.missing", { entities: (eintrag.missing || []).join(", ") }));
  }
  if (eintrag.group) {
    return escapeHtml(
      t("transfer.group", { name: eintrag.group.name, count: (eintrag.group.rules || []).length })
    );
  }
  return eintrag.rule ? escapeHtml(beschreibung(eintrag.rule, names)) : "";
}

function typPille(eintrag) {
  const typ = eintrag.rule?.type;
  return typ ? `<span class="pill ${escapeHtml(typ)}">${escapeHtml(typeLabel(typ))}</span>` : "";
}
