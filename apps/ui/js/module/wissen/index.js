// Issue #7: Wissen, Bildschirme 22 bis 34. «#/wissen/<was>/…» landet hier.
import { el } from "../../dom.js";
import { chip, knopf } from "../../komponenten.js";
import { gehe } from "../../router.js";
import { nichtAngebunden } from "../../seiten/nicht-angebunden.js";
import { dokument, sicherheit, unterlagen } from "./dokumente.js";
import { ersteHilfe } from "./erste-hilfe.js";
import { abschnitt, rahmen, suche } from "./gemeinsam.js";
import { medikamente } from "./medikamente.js";
import { wiki, wikipedia } from "./nachschlagen.js";

const SEITEN = {
  "erste-hilfe": ersteHilfe,
  medikamente,
  wiki,
  wikipedia,
  js: sicherheit,
  unterlagen,
  dokument,
  suche: suchseite,
};

// Echtbetrieb: Welche Unterseite welchen Schlüssel aus apps/ersatz-server/src/anbindung.ts braucht. Erste Hilfe, Medikamente und Suche haben keinen: Sie antworten selbst
const SCHLUESSEL = { wiki: "wissenKiwix", wikipedia: "wissenKiwix", js: "nachschlagen", unterlagen: "nachschlagen", dokument: "nachschlagen" };

function wissen(zustand, [was, ...teile]) {
  if (!Object.hasOwn(SEITEN, was ?? "")) return uebersicht(zustand);
  const schluessel = SCHLUESSEL[was];
  if (schluessel && zustand.status?.offen?.includes(schluessel)) return nichtAngebunden(zustand, schluessel, "/wissen");
  return SEITEN[was](zustand, teile);
}

const BEREICHE = {
  alle: ["In allem suchen", "/wissen"],
  wiki: ["Im Cevi-Wiki suchen", "/wissen/wiki"],
  wikipedia: ["In Wikipedia suchen", "/wissen/wikipedia"],
};

function suchseite(zustand, [teil]) {
  const bereich = Object.hasOwn(BEREICHE, teil ?? "") ? teil : "alle";
  const [name, zurueck] = BEREICHE[bereich];
  const r = rahmen(zustand, { titel: "Suchen", zurueck, klasse: "wissen" });
  r.main.append(...suche({ bereich, name, status: zustand.status }).filter(Boolean));
  return r;
}

function karte(ziel, titel, text, quelle, klasse = "") {
  return el(
    "button",
    { type: "button", class: `kachel ${klasse}`, onclick: () => gehe(`/wissen/${ziel}`) },
    el("span", { class: "kachel-titel" }, titel),
    el("span", { class: "kachel-text" }, text),
    el("span", { class: "kachel-text kachel-unten wissen-quelle" }, quelle),
  );
}

const THEMEN = [
  ["pflanzen", "Pflanzen"],
  ["pilze", "Pilze"],
  ["tiere", "Tiere und Spuren"],
  ["wetter", "Wetter"],
  ["sterne", "Sterne"],
];

function uebersicht(zustand) {
  const r = rahmen(zustand, { titel: "Wissen", zurueck: "/", klasse: "wissen wissen-start" });
  r.main.append(
    knopf("In allem suchen", { klein: true, symbolName: "suche", onclick: () => gehe("/wissen/suche") }),
    abschnitt(
      "Im Notfall",
      el(
        "div",
        { class: "wissen-karten wissen-zwei" },
        karte("erste-hilfe", "Erste Hilfe", "Blutung, Verbrennung, Bewusstlosigkeit, Allergie", "nach Samariter Schweiz, Schritt für Schritt", "wissen-gefahr"),
        karte("medikamente", "Medikamente", "Wirkstoffe, Dosierung, Nebenwirkungen", "Swissmedic-Arzneimittelinformation, rezeptfreie Mittel"),
      ),
    ),
    abschnitt(
      "Lager und Cevi",
      el(
        "div",
        { class: "wissen-karten wissen-drei" },
        karte("wiki", "Cevi-Wiki", "Knoten, Pioniertechnik, Orientierung, Spiele", "wiki.cevi.ch, als Kopie auf dem Koffer"),
        karte("js", "J+S und Sicherheit", "Lagersport/Trekking, 3×3, Sicherheitsbereiche", "BASPO, Cevi Schweiz"),
        karte("unterlagen", "Unterlagen zum Lager", "Lagerdossier, Sicherheitskonzept, Notfallplan", "aus Cevi OS"),
      ),
    ),
    abschnitt(
      "Nachschlagen",
      el(
        "div",
        { class: "wissen-wikipedia" },
        el(
          "button",
          { type: "button", class: "kachel", onclick: () => gehe("/wissen/wikipedia") },
          el("span", { class: "kachel-titel" }, "Wikipedia"),
          el("span", { class: "kachel-text" }, "Deutsch, ohne Internet"),
        ),
        el(
          "div",
          { class: "wissen-reihe" },
          THEMEN.map(([id, text]) => {
            const c = chip(text, { onclick: () => gehe(`/wissen/wikipedia/thema/${id}`) });
            // Führt zu einer Seite, ist also kein Umschalter
            c.removeAttribute("aria-pressed");
            return c;
          }),
        ),
      ),
    ),
  );
  return r;
}

export default { seiten: { "/wissen": wissen } };
