/**
 * Darstellung von Zeiten und Dauern.
 *
 * Gespeichert wird in UTC, angezeigt in der Zeitzone des Browsers, die
 * Home Assistant an die Oberflaeche durchreicht (Spezifikation 36).
 */

import { escapeHtml, raw } from "./html.js";
import { t } from "./i18n.js";

// Weiterhin von hier aus verfuegbar: die Ansichten holen sich das Maskieren
// seit immer aus diesem Modul.
export { escapeHtml };

export function typeLabel(type) {
  return TYPE_TYPEN.includes(type) ? t(`type.${type}`) : type;
}

export function categoryLabel(type) {
  return TYPE_TYPEN.includes(type) ? t(`category.${type}`) : type;
}

/** Die bekannten Typen; alles andere wird unveraendert durchgereicht. */
const TYPE_TYPEN = ["info", "warning", "alarm"];

/**
 * Abzeichen der Herkunft, sofern sie der Erklaerung bedarf.
 *
 * Regeln und Automationen sind das Erwartbare und bleiben unbeschriftet --
 * ein Abzeichen an jeder Zeile waere nur Rauschen. Eine Meldung, die Home
 * Assistant selbst erzeugt hat, hat dagegen niemand hier eingerichtet; ohne
 * Hinweis waere sie nicht einzuordnen. Kurz als "HA", der ganze Text liegt
 * im Titel.
 */
export function sourceBadge(event) {
  if (event?.source !== "ha_system") return "";
  return `<span class="badge source" title="${escapeHtml(t("common.haSystem"))}">${escapeHtml(
    t("common.haSystemShort")
  )}</span>`;
}

/** Uhrzeit eines Ereignisses, etwa "14:30". */
export function formatTime(iso, locale) {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Zeitpunkt mit Datum, sobald er nicht von heute ist. */
export function formatDateTime(iso, locale) {
  if (!iso) return "";
  const date = new Date(iso);
  const heute = new Date();
  const gleicherTag =
    date.getFullYear() === heute.getFullYear() &&
    date.getMonth() === heute.getMonth() &&
    date.getDate() === heute.getDate();

  if (gleicherTag) return formatTime(iso, locale);

  return date.toLocaleString(locale, {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Dauer in Sekunden als lesbare Angabe.
 *
 * Aktive Ereignisse tragen keine feste Dauer; sie werden als "aktiv"
 * gekennzeichnet (Spezifikation 33).
 */
export function formatDuration(seconds) {
  const wert = Math.max(0, Math.round(seconds || 0));

  if (wert < 60) return `${wert} s`;
  if (wert < 3600) return `${Math.round(wert / 60)} min`;

  const stunden = Math.floor(wert / 3600);
  const minuten = Math.round((wert % 3600) / 60);
  if (stunden < 24) return minuten ? `${stunden} h ${minuten} min` : `${stunden} h`;

  const tage = Math.floor(stunden / 24);
  const rest = stunden % 24;
  return rest ? `${tage} d ${rest} h` : `${tage} d`;
}

/** Dauer eines Ereignisses, lebendig fuer aktive (Spezifikation 33). */
export function eventDuration(event) {
  if (event.active) {
    const laufend = (Date.now() - new Date(event.start_time).getTime()) / 1000;
    return formatDuration(laufend);
  }
  return formatDuration(event.duration);
}

/** Schuetzt vor HTML-Einschleusung aus Meldungstexten. */

/**
 * Der Name eines Knopfs fuer Screenreader, mit dem, worauf er wirkt.
 *
 * Eine Liste mit acht Mal "Deaktivieren" ist mit Augen klar -- die Zeile
 * steht daneben --, vorgelesen aber nicht. Der sichtbare Text steht vorn,
 * damit Sprachsteuerung ("klicke Deaktivieren") ihn weiter findet.
 * Liefert das ganze Attribut samt fuehrendem Leerzeichen, oder nichts.
 */
export function bezug(aktion, kontext) {
  if (!kontext) return "";
  return ` aria-label="${t("a11y.withContext", { action: raw(aktion), context: kontext })}"`;
}
