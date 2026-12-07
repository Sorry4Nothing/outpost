// Bewegung aus JavaScript. Dauer und Kurve stehen in css/tokens.css, alles Übrige in css/bewegung.css.
// Nur transform und opacity: Das läuft auch ohne Grafikkarte. Nie wartet Bedienung oder Fokus darauf.
const ruhig = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const takt = (dauer) => ({ duration: ruhig() ? 0 : parseFloat(token(dauer)), easing: token("--kurve") });

// Neuer Inhalt kommt aus der Richtung, in die geblättert oder gewählt wurde (x, y in Pixeln)
export function hereinschieben(element, x, y) {
  if (ruhig()) return;
  element.animate([{ opacity: 0, transform: `translate(${x}px, ${y}px)` }, { opacity: 1, transform: "none" }], takt("--dauer"));
}

// Von der jetzigen Lage in die neue; sie bleibt, auch ohne Bewegung
export function gleiten(element, transform) {
  element.animate({ transform }, { ...takt("--dauer-lang"), fill: "forwards" });
}

// Aus dem Dokument, sobald das Ausblenden fertig ist
export const entfernenNachBewegung = (knoten) =>
  Promise.allSettled(knoten.getAnimations().map((a) => a.finished)).then(() => knoten.remove());

// Wie tief eine Adresse liegt. Notfall zählt immer als «hinein», die Rückgabe liegt hinter den Einstellungen.
const FEST = { einstellungen: 1, rueckgabe: 3, notfall: 9 };
function tiefe(adresse) {
  const [erster, ...rest] = adresse.replace(/^#/, "").split("/").filter(Boolean);
  if (!erster) return 0;
  return FEST[erster] ?? 1 + rest.length;
}

export function richtung(von, nach) {
  const unterschied = tiefe(nach) - tiefe(von);
  return unterschied > 0 ? "vor" : unterschied < 0 ? "zurueck" : "wechsel";
}
