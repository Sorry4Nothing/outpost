// Bausteine, die mehrere Abschnitte der Einstellungen brauchen
import { anfrage } from "../../api.js";
import { el } from "../../dom.js";
import { knopf, zustandsblock } from "../../komponenten.js";

// Eine Zeile «Name, Wert, Knopf» in einer Beschreibungsliste (<dl>)
export const reihe = (name, wert, aktion) =>
  el(
    "div",
    { class: "einstellungen-reihe" },
    el("dt", {}, name),
    el("dd", { class: "einstellungen-wert" }, wert),
    aktion && el("dd", {}, aktion),
  );

// Lädt in einen Behälter und bietet nach einem Fehler einen neuen Versuch an
export function laden(ziel, pfad, fuellen) {
  ziel.replaceChildren(el("p", { class: "gedaempft laedt" }, "Wird geladen …"));
  anfrage("GET", pfad)
    .then((daten) => ziel.replaceChildren(...[fuellen(daten)].flat().filter(Boolean)))
    .catch(() =>
      ziel.replaceChildren(
        zustandsblock({
          titel: "Laden fehlgeschlagen",
          text: "Der Koffer hat nicht richtig geantwortet.",
          fehler: true,
          aktion: knopf("Nochmals laden", { onclick: () => laden(ziel, pfad, fuellen) }),
        }),
      ),
    );
}
