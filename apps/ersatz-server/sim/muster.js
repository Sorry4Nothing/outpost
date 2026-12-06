// Alle Basis-Komponenten auf einer Seite, zum Ansehen und Prüfen
import { el } from "/js/dom.js";
import * as k from "/js/komponenten.js";

const status = { netz: "wlan" };
const person = { name: "Specht", funktion: "Lagersanität" };
const nichts = () => {};
const reihe = (...kinder) => el("div", { class: "dialog-knoepfe" }, kinder);

document.body.append(
  k.kopfzeile({ status }),
  k.kopfzeile({ variante: "unterseite", titel: "Unterseite", status, person, beiAbmelden: nichts, zurueck: nichts }),
  k.kopfzeile({ variante: "rot", titel: "Notfall", status, person, zurueck: nichts }),
  el(
    "main",
    { class: "seite" },
    el(
      "div",
      {},
      reihe(
        k.knopf("Verbinden", { art: "primaer", symbolName: "wlan" }),
        k.knopf("Abbrechen"),
        k.knopf("Lager verwerfen", { art: "gefahr" }),
        k.knopf("Herunterfahren", { art: "text", symbolName: "strom" }),
      ),
      reihe(
        k.kachel({ titel: "Wissen", symbolName: "buch", text: "Erste Hilfe, Medikamente" }),
        k.kachel({ titel: "Notfall", symbolName: "warnung", variante: "notfall", text: "Adresse, Nummern" }),
        k.kachel({ titel: "Einstellungen", symbolName: "einstellungen", variante: "rahmen" }),
      ),
      k.zeile({ titel: "Gruppe Adler", text: "12 Teilnehmende", onclick: nichts }),
      k.zeile({ titel: "Gewählte Zeile", gewaehlt: true, onclick: nichts }),
      reihe(k.chip("Di 4.7."), k.chip("Mi 5.7. · heute", { aktiv: true })),
      k.textfeld("Passwort", { typ: "password", wert: "beispiel" }),
      k.suchfeld("Medikament suchen"),
      k.hinweisband("Die Tour ist nicht öffentlich."),
      k.hinweisband("Keine Verbindung zum Koffer.", "fehler"),
      k.hinweisband("Das Lager ist geladen.", "ok"),
      k.zustandsblock({ titel: "Kein Lager zum Holen", text: "In Cevi OS ist kein Lager für dich offen." }),
      k.zustandsblock({ titel: "Laden hat nicht geklappt", fehler: true, aktion: k.knopf("Nochmals versuchen") }),
      k.fortschrittsliste([
        { titel: "Lagerdaten aus Cevi OS", text: "Dienste, Gruppen, Infos", zustand: "fertig" },
        { titel: "Wikipedia (Deutsch)", zustand: "laeuft", anteil: 0.58 },
        { titel: "Karten Schweiz", zustand: "wartet" },
        { titel: "Programm aus eCamp", zustand: "fehler" },
      ]),
    ),
  ),
);
