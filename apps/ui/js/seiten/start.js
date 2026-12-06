// Vorläufige Startseite nach der Anmeldung; die Kacheln folgen mit Issue 3
import { el } from "../dom.js";
import { knopf, kopfzeile } from "../komponenten.js";
import { herunterfahrenDialog } from "./herunterfahren.js";

export function start({ status, person }) {
  return [
    kopfzeile({ status, person }),
    el("main", { class: "seite platzhalter" }, el("h1", { class: "titel", tabindex: "-1" }, `Hallo ${person.name}`)),
    el(
      "footer",
      { class: "fuss" },
      knopf("Herunterfahren", { art: "text", symbolName: "strom", onclick: () => herunterfahrenDialog(status?.lager) }),
    ),
  ];
}
