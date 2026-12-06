// Platzhalter, bis Issue 3 die WLAN-Auswahl baut; auch ohne Anmeldung erreichbar
import { el } from "../dom.js";
import { kopfzeile, zustandsblock } from "../komponenten.js";
import { gehe } from "../router.js";

export function wlan({ status, person }) {
  return [
    kopfzeile({ variante: "unterseite", titel: "WLAN verbinden", status, person, zurueck: () => gehe("/") }),
    el(
      "main",
      { class: "seite platzhalter" },
      zustandsblock({ titel: "Noch nicht verfügbar", text: "Die Auswahl der WLAN-Netze folgt." }),
    ),
  ];
}
