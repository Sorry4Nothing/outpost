// Platzhalter für Seiten, die noch fehlen
import { el } from "../dom.js";
import { kopfzeile, zustandsblock } from "../komponenten.js";
import { gehe } from "../router.js";

export const folgt =
  (titel, variante = "unterseite") =>
  ({ status, person }) => [
    kopfzeile({ variante, titel, status, person, zurueck: () => gehe("/") }),
    el("main", { class: "seite platzhalter" }, zustandsblock({ titel: "Noch nicht verfügbar", text: "Diese Seite folgt." })),
  ];
