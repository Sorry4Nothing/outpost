// Bildschirm 18: ein Programmpunkt mit den Inhalten aus eCamp
import { anfrage } from "../../api.js";
import { el } from "../../dom.js";
import { knopf, zustandsblock } from "../../komponenten.js";
import { gehe } from "../../router.js";
import { balken, kurzdatum, ladeFehler, seite, stand } from "./teile.js";

export function punkt(zustand, id = "") {
  let datum = "";
  const zurueck = () => gehe(datum ? `/heute/${datum}` : "/heute");
  const rahmen = el("div", { class: "heute-detail" }, el("p", { class: "gedaempft heute-inhalt" }, "Lade Programmpunkt …"));

  async function laden() {
    try {
      zeigen(await anfrage("GET", `/api/lager/programm/${encodeURIComponent(id)}`));
    } catch (f) {
      const block =
        f.status === 404
          ? zustandsblock({
              titel: "Programmpunkt nicht gefunden",
              text: "Vielleicht wurde er in eCamp gelöscht.",
              aktion: knopf("Zum Programm", { onclick: zurueck }),
            })
          : ladeFehler(laden);
      rahmen.replaceChildren(el("div", { class: "heute-inhalt" }, block));
    }
  }

  function zeigen(p) {
    datum = p.datum;
    const angaben = [
      ["Ort", p.ort],
      ["Verantwortlich", p.verantwortlich.join(", ")],
      ["Material", p.material.join(", ")],
      ["Fortschritt", p.fortschritt],
    ].filter(([, wert]) => wert);
    rahmen.replaceChildren(
      el(
        "div",
        { class: "heute-leiste" },
        el(
          "div",
          {},
          el(
            "p",
            { class: "heute-wann gedaempft" },
            balken(p.kategorie.farbe),
            `${p.kategorie.name} · ${kurzdatum(p.datum)}, ${p.von}–${p.bis}`,
          ),
          el("h2", { class: "titel heute-titel" }, p.titel),
        ),
        el("p", { class: "heute-stand gedaempft" }, `aus eCamp · Stand ${stand(p.stand)}`),
      ),
      // Fokussierbar, damit lange Texte auch mit der Tastatur scrollen
      el(
        "div",
        { class: "heute-inhalt", tabindex: "0", role: "region", "aria-label": "Inhalt des Programmpunkts" },
        el(
          "div",
          { class: "heute-abschnitte" },
          p.abschnitte.length
            ? p.abschnitte.map(abschnitt)
            : el("p", { class: "gedaempft" }, "In eCamp sind noch keine Inhalte erfasst."),
        ),
        el(
          "dl",
          { class: "heute-angaben" },
          angaben.map(([name, wert]) => el("div", {}, el("dt", {}, name), el("dd", {}, wert))),
        ),
      ),
    );
  }

  const abschnitt = ({ titel, text, zeilen }) =>
    el(
      "section",
      {},
      el("h3", { class: "titel" }, titel),
      text && el("p", { class: "heute-text" }, text),
      zeilen.length > 0 &&
        el(
          "ol",
          {},
          zeilen.map((z) =>
            el(
              "li",
              { class: "heute-ablauf" },
              el("span", { class: "zahl gedaempft" }, z.zeit),
              el("span", { class: "heute-text" }, z.text),
              el("span", { class: "gedaempft" }, z.wer),
            ),
          ),
        ),
    );

  laden();
  return seite(zustand, zurueck, rahmen);
}
