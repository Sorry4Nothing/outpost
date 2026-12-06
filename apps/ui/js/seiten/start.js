// Vorläufige Startseite des Gerüsts: Uhr, geladenes Lager, «Herunterfahren».
// Der vollständige Sperrbildschirm folgt mit Issue 2.
import { el } from "../dom.js";
import { datum, knopf, kopfzeile, uhr } from "../komponenten.js";
import { herunterfahrenDialog } from "./herunterfahren.js";

export function start({ status, person }) {
  const lager = status?.lager;
  return [
    kopfzeile({ status, person }),
    el(
      "main",
      { class: "seite" },
      el(
        "div",
        { class: "sperre" },
        el("h1", { class: "nur-vorlesen", tabindex: "-1" }, "Outpost"),
        el("div", {}, el("div", {}, uhr("titel sperre-uhr")), el("div", {}, uhr("gedaempft sperre-datum", datum))),
        lager &&
          el(
            "div",
            { class: "sperre-lager" },
            el("span", { class: "gedaempft" }, "Geladenes Lager"),
            el("span", { class: "titel" }, lager.name),
            el("span", { class: "gedaempft" }, `Tag ${lager.tag} von ${lager.tage} · ${lager.teilnehmende} Teilnehmende`),
          ),
      ),
    ),
    el(
      "footer",
      { class: "fuss" },
      knopf("Herunterfahren", { art: "text", symbolName: "strom", onclick: () => herunterfahrenDialog(lager) }),
    ),
  ];
}
