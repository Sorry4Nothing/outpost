// Bildschirme 23 und 24: Erste Hilfe, Karten nach Samariter Schweiz (Quelle und Stand stehen auf jeder Karte)
import { blaettern } from "../../blaettern.js";
import { el, symbol } from "../../dom.js";
import { knopf, zeile } from "../../komponenten.js";
import { gehe } from "../../router.js";
import { abschnitt, laden, pfeil, rahmen } from "./gemeinsam.js";

export function ersteHilfe(zustand, [id]) {
  if (id) return karte(zustand, id);
  const r = rahmen(zustand, { titel: "Erste Hilfe", klasse: "wissen" });
  const spalten = el("div", { class: "wissen-spalten wissen-drei" });
  const quelle = el("p", { class: "wissen-fuss" }, "Im Notfall 144 anrufen.");
  r.main.append(spalten, quelle);
  laden(spalten, "/api/wissen/erste-hilfe", ({ gruppen, quelle: herkunft }) => {
    quelle.textContent = `${herkunft} Im Notfall 144 anrufen.`;
    spalten.append(
      ...gruppen.map((g) => {
        const s = abschnitt(
          g.titel,
          g.karten.map((k) =>
            zeile({ titel: k.titel, text: k.text, hinten: pfeil(), onclick: () => gehe(`/wissen/erste-hilfe/${k.id}`) }),
          ),
        );
        if (g.notfall) s.className = "wissen-gefahr";
        return s;
      }),
    );
  });
  return r;
}

// Eigene rote Kopfzeile: Titel und 144 statt Netz, Person und Uhr
function karte(zustand, id) {
  const ueber = el("p", { class: "wissen-kopf-ueber" }, "Erste Hilfe");
  const titel = el("h1", { class: "kopf-titel", tabindex: "-1" }, "Erste Hilfe");
  const kopf = el(
    "header",
    { class: "kopf kopf-rot" },
    el(
      "div",
      { class: "kopf-seite" },
      knopf(null, { symbolName: "zurueck", label: "Zurück", onclick: () => gehe("/wissen/erste-hilfe") }),
      el("div", {}, ueber, titel),
    ),
    el(
      "div",
      { class: "kopf-seite" },
      knopf("144", {
        art: "gefahr",
        symbolName: "telefon",
        label: "144: Notfall mit Adresse und Nummern öffnen",
        onclick: () => gehe("/notfall"),
      }),
      el("span", { role: "img", "aria-label": "Outpost" }, symbol("outpost", "zeichen")),
    ),
  );
  const r = rahmen(zustand, { klasse: "wissen wissen-karte", kopf });
  laden(r.main, `/api/wissen/erste-hilfe/${encodeURIComponent(id)}`, (k) => {
    ueber.textContent = `Erste Hilfe · ${k.gruppe}`;
    titel.textContent = k.titel;
    const punkte = (texte) => el("ul", { class: "wissen-punkte" }, texte.map((t) => el("li", {}, t)));
    r.main.append(
      blaettern(el(
        "ol",
        { class: "wissen-schritte" },
        k.schritte.map((s, i) =>
          el(
            "li",
            {},
            el("span", { class: "wissen-nummer", "aria-hidden": "true" }, String(i + 1)),
            el("div", {}, el("h2", {}, s.titel), el("p", { class: "gedaempft" }, s.text)),
          ),
        ),
      )),
      blaettern(el(
        "aside",
        { class: "wissen-neben" },
        k.alarm.length > 0 && el("div", { class: "wissen-alarm" }, el("h2", {}, "Sofort 144, wenn"), punkte(k.alarm)),
        k.material.length > 0 && abschnitt("Material", punkte(k.material)),
        k.nicht && abschnitt("Das nicht", el("p", {}, k.nicht)),
        el("p", { class: "wissen-fuss" }, k.quelle),
      )),
    );
  });
  return r;
}
