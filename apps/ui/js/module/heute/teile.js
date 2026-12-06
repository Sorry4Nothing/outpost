// Was Liste und Programmpunkt gemeinsam haben
import { el } from "../../dom.js";
import { knopf, kopfzeile, zustandsblock } from "../../komponenten.js";

const SVG = "http://www.w3.org/2000/svg";

// «2027-07-05» wird «Mo 5.7.»; mittags gerechnet, damit keine Zeitzone den Tag verschiebt
export function kurzdatum(iso) {
  const d = new Date(`${iso}T12:00`);
  return `${d.toLocaleDateString("de-CH", { weekday: "short" })} ${d.getDate()}.${d.getMonth() + 1}.`;
}

export const stand = (iso) =>
  new Date(iso).toLocaleString("de-CH", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Farbe der Kategorie aus eCamp: als SVG-Attribut, die CSP verbietet style-Attribute
export function balken(farbe) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "heute-farbe");
  svg.setAttribute("aria-hidden", "true");
  const rect = document.createElementNS(SVG, "rect");
  for (const [name, wert] of Object.entries({ width: "100%", height: "100%", rx: "3", fill: farbe })) {
    rect.setAttribute(name, wert);
  }
  svg.append(rect);
  return svg;
}

export const ladeFehler = (nochmals) =>
  zustandsblock({
    titel: "Programm nicht geladen",
    text: "Der Koffer konnte das Programm nicht laden.",
    fehler: true,
    aktion: knopf("Nochmals versuchen", { onclick: nochmals }),
  });

export function seite({ status, person }, zurueck, inhalt) {
  return {
    elemente: [
      kopfzeile({ variante: "unterseite", titel: "Lager heute", status, person, zurueck }),
      el("main", { class: "seite heute" }, inhalt),
    ],
    nachfuehren() {},
  };
}
