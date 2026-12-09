// Echtbetrieb: Für diese Seite gibt es noch keine echten Daten (apps/ersatz-server/src/anbindung.ts)
import { el } from "../dom.js";
import { kopfzeile, zustandsblock } from "../komponenten.js";
import { gehe } from "../router.js";

const FEHLT = {
  heute: ["Lager heute", "Das Programm kommt aus eCamp. Der Koffer holt es noch nicht."],
  wissen: ["Wissen", "Erste Hilfe, Medikamente, J+S und die Unterlagen zum Lager sind noch nicht auf dem Koffer."],
  wissenKiwix: ["Wissen", "Cevi-Wiki und Wikipedia sind noch nicht auf dem Koffer."],
  karten: ["Karten", "Die Karte des Lagergebiets ist noch nicht auf dem Koffer."],
  ki: ["KI", "Das Sprachmodell läuft noch nicht auf dem Koffer."],
  rueckgabe: ["Lager zurückgeben", "Cevi OS nimmt vom Koffer noch nichts zurück."],
};

export const fehltText = (text) => zustandsblock({ titel: "Noch nicht angebunden", text });

// «schluessel»: Schlüssel aus anbindung.ts des Servers; ohne ihn gilt der Bereich der Adresse
export function nichtAngebunden({ status, person }, schluessel = location.hash.split("/")[1], zurueck = "/") {
  const [titel, text] = FEHLT[schluessel] ?? ["Seite", "Dafür gibt es noch keine Daten."];
  return {
    elemente: [
      kopfzeile({ variante: "unterseite", titel, status, person, zurueck: () => gehe(zurueck) }),
      el("main", { class: "seite platzhalter" }, fehltText(text)),
    ],
    nachfuehren() {},
  };
}
