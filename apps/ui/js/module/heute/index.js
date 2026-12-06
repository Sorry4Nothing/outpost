// Lager heute: #/heute, #/heute/<datum> und #/heute/punkt/<id>
import { el } from "../../dom.js";
import { zustandsblock } from "../../komponenten.js";
import { gehe } from "../../router.js";
import { liste } from "./liste.js";
import { punkt } from "./punkt.js";
import { seite } from "./teile.js";

function heute(zustand, teile) {
  const lager = zustand.status?.lager;
  // Ohne Programm fehlt die Kachel; die Adressen lassen sich trotzdem aufrufen
  if (!lager || lager.programm === false) {
    const leer = zustandsblock(
      lager
        ? { titel: "Kein Programm", text: "Das Lager wurde ohne Programm aus eCamp geholt." }
        : { titel: "Kein Lager geladen", text: "Hole zuerst ein Lager mit der Sync-Taste am Koffer." },
    );
    return seite(zustand, () => gehe("/"), el("div", { class: "heute-inhalt" }, leer));
  }
  return teile[0] === "punkt" ? punkt(zustand, teile[1]) : liste(zustand, teile[0]);
}

export default { seiten: { "/heute": heute } };
