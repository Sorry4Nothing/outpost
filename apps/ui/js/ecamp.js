// Anmeldung bei eCamp, dieselbe für Lager holen und «Aktualisieren». Platzhalter, bis es die eingebettete Seite gibt.
import { el, symbol } from "./dom.js";
import { knopf } from "./komponenten.js";

export const ECAMP_HINWEIS = "Dein Passwort bleibt bei eCamp. Der Koffer speichert keine Anmeldung.";

export const ecampRahmen = (anmelden) =>
  el(
    "section",
    { class: "ecamp-rahmen", "aria-label": "Anmeldung bei eCamp" },
    el("div", { class: "gedaempft" }, symbol("schloss"), "app.ecamp3.ch"),
    el(
      "div",
      {},
      el("p", { class: "gedaempft" }, "Platzhalter: Hier erscheint die echte Anmeldeseite von eCamp, mit Passwort oder «Mit cevi.db anmelden»."),
      knopf("Anmeldung nachstellen", { art: "primaer", onclick: anmelden }),
    ),
  );
