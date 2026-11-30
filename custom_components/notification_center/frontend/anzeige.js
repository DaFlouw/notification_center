/**
 * Werte aus Home Assistant so, wie Home Assistant sie dem Anwender zeigt.
 *
 * Eine Regel speichert Rohwerte: ``on``, ``home``, ``hvac_action``. Gezeigt
 * werden soll "Offen", "Zuhause", "Aktion" -- und das haengt von Sprache,
 * Geraeteklasse und Integration ab. Beides kennt nur Home Assistant selbst;
 * es bietet dafuer ``formatEntityState`` und Verwandte an.
 *
 * Das Panel setzt ``hass`` vor jedem Zeichnen (wie die Sprache in
 * ``i18n.js``). Ohne ``hass`` -- in den Node-Tests, oder fuer eine Entity,
 * die es nicht mehr gibt -- bleibt der Rohwert stehen. Das ist ehrlicher als
 * eine geratene Uebersetzung.
 */

let hass = null;

export function setzeHass(neu) {
  hass = neu || null;
}

function stand(entityId) {
  return entityId ? hass?.states?.[entityId] : undefined;
}

/** Ruft eine Formatierung von Home Assistant auf; scheitert sie, ``null``. */
function frage(name, ...argumente) {
  const funktion = hass?.[name];
  if (typeof funktion !== "function") return null;
  try {
    const ergebnis = funktion.apply(hass, argumente);
    return ergebnis === undefined || ergebnis === null || ergebnis === "" ? null : String(ergebnis);
  } catch {
    return null;
  }
}

/** Ein Zustand der Entity: ``on`` wird bei einem Fensterkontakt "Offen". */
export function zustandsName(entityId, wert) {
  const s = stand(entityId);
  if (!s || wert === null || wert === undefined) return wert;
  return frage("formatEntityState", s, String(wert)) ?? String(wert);
}

/** Der Name eines Attributs: ``hvac_action`` wird "Aktion". */
export function attributName(entityId, attribut) {
  const s = stand(entityId);
  if (!s || !attribut) return attribut;
  return frage("formatEntityAttributeName", s, attribut) ?? attribut;
}

/** Ein Wert eines Attributs: ``heating`` wird "Heizt". */
export function attributWert(entityId, attribut, wert) {
  const s = stand(entityId);
  if (!s || wert === null || wert === undefined) return wert;
  return frage("formatEntityAttributeValue", s, attribut, wert) ?? String(wert);
}

/** Der aktuelle Wert samt Einheit, wie Home Assistant ihn zeigt; sonst ``null``. */
export function aktuellerZustand(entityId) {
  const s = stand(entityId);
  return s ? frage("formatEntityState", s) : null;
}

/** Der Name einer Geraeteklasse: ``window`` wird "Fenster". */
export function geraeteklasse(entityId, klasse) {
  if (!klasse) return klasse;
  const domaene = String(entityId || "").split(".")[0];
  if (!domaene) return klasse;
  return frage("localize", `component.${domaene}.entity_component.${klasse}.name`) ?? klasse;
}
