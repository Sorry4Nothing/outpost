// Bildschirme 30 bis 32: J+S und Sicherheit, Unterlagen zum Lager, Dokument.
// Die Seiten kommen als Bilder vom Server: Ein eingebettetes PDF sperrt die CSP, so braucht es auch keine Bibliothek.
import { blaettern } from "../../blaettern.js";
import { el, symbol } from "../../dom.js";
import { knopf, zustandsblock } from "../../komponenten.js";
import { gehe } from "../../router.js";
import { abschnitt, laden, linkzeile, pfeil, rahmen } from "./gemeinsam.js";

const zeilen = (gruppe) =>
  abschnitt(
    gruppe.titel,
    ...gruppe.dokumente.map((d) =>
      linkzeile({
        titel: d.titel,
        text: d.text,
        ziel: `/wissen/dokument/${d.id}`,
        vorne: symbol("buch", "symbol gedaempft"),
        hinten: d.nurLeitung
          ? el("span", { class: "wissen-nur gedaempft" }, symbol("schloss"), "Lagerleitung", pfeil())
          : pfeil(),
      }),
    ),
  );

export function sicherheit(zustand) {
  const r = rahmen(zustand, { titel: "J+S und Sicherheit", klasse: "wissen" });
  const inhalt = el("div", { class: "wissen-sicherheit" });
  r.main.append(inhalt, el("p", { class: "wissen-fuss" }, "Beispielseiten · die PDF kommen später beim Lager holen"));
  laden(inhalt, "/api/wissen/sicherheit", (s) => {
    const verweis = (v, klasse) =>
      el(
        "button",
        { type: "button", class: klasse, onclick: () => gehe(`/wissen/dokument/${v.dokument}/${v.seite}`) },
        el("span", { class: "kachel-titel" }, v.titel),
        el("span", { class: "kachel-text" }, v.text),
      );
    inhalt.append(
      el(
        "div",
        { class: "wissen-liste" },
        abschnitt("Sicherheitsbereiche Lagersport/Trekking", ...s.bereiche.map((b) => verweis(b, "kachel"))),
        abschnitt("Gilt für alle drei Bereiche", el("p", {}, s.regel)),
        verweis(s.methode, "kachel kachel-rahmen"),
      ),
      el("div", {}, s.gruppen.map(zeilen)),
    );
  });
  return r;
}

export function unterlagen(zustand) {
  const r = rahmen(zustand, { titel: "Unterlagen zum Lager", klasse: "wissen" });
  laden(r.main, "/api/wissen/unterlagen", ({ lager, stand, gruppen }) => {
    if (!lager) {
      return r.main.append(
        zustandsblock({ titel: "Kein Lager geladen", text: "Die Unterlagen kommen beim Lager holen auf den Koffer." }),
      );
    }
    r.main.append(
      el(
        "div",
        { class: "wissen-titelzeile" },
        el("h2", { class: "titel" }, lager),
        el("p", { class: "wissen-unter" }, `aus Cevi OS, Stand beim Lager holen ${new Date(stand).toLocaleDateString("de-CH")}`),
      ),
      blaettern(el("div", { class: "wissen-register wissen-zwei-spalten" }, gruppen.map(zeilen))),
      el("p", { class: "wissen-fuss" }, "Beispieldaten"),
    );
  });
  return r;
}

export function dokument(zustand, [id, abSeite]) {
  // Zurück führt dorthin, wo das Dokument liegt; das weiss erst die Antwort
  let ziel = "/wissen";
  const r = rahmen(zustand, { titel: "Dokument", zurueck: () => ziel, klasse: "wissen wissen-ganz" });
  const kopf = r.elemente[0];

  laden(r.main, `/api/wissen/dokumente/${encodeURIComponent(id ?? "")}`, (d) => {
    const bereich = d.bereich === "js" ? "J+S und Sicherheit" : "Unterlagen zum Lager";
    ziel = d.bereich === "js" ? "/wissen/js" : "/wissen/unterlagen";
    kopf.querySelector("h1").textContent = bereich;

    let seite = Math.min(Math.max(Math.trunc(Number(abSeite)) || 1, 1), d.seiten);
    const stand = el("span", { class: "zahl", role: "status" });
    const blaetter = el("div", { class: "wissen-blaetter" });
    const vor = knopf(null, { symbolName: "zurueck", label: "Vorherige Seiten", onclick: () => zeigen(seite - 2) });
    const nach = knopf(null, { symbolName: "zurueck", label: "Nächste Seiten", onclick: () => seite + 1 < d.seiten && zeigen(seite + 2) });
    nach.classList.add("wissen-vor");
    const inhalt = d.inhalt.map((k) =>
      el(
        "button",
        {
          type: "button",
          class: k.ebene === 3 ? "wissen-kategorie wissen-unterkapitel" : "wissen-kategorie",
          onclick: () => zeigen(k.seite),
        },
        k.titel,
        el("span", { class: "zahl gedaempft" }, String(k.seite)),
      ),
    );

    function zeigen(neu) {
      seite = Math.min(Math.max(neu, 1), d.seiten);
      stand.textContent = `${seite} / ${d.seiten}`;
      // aria-disabled statt disabled: Der Fokus bleibt auf dem Knopf
      vor.setAttribute("aria-disabled", String(seite <= 1));
      nach.setAttribute("aria-disabled", String(seite + 1 >= d.seiten));
      const letztes = d.inhalt.findLastIndex((k) => k.seite <= seite);
      inhalt.forEach((b, i) => {
        if (i === letztes) b.setAttribute("aria-current", "true");
        else b.removeAttribute("aria-current");
      });
      blaetter.replaceChildren(
        ...[seite, seite + 1]
          .filter((n) => n <= d.seiten)
          .map((n) =>
            el("img", {
              src: `/api/wissen/dokumente/${d.id}/seiten/${n}`,
              alt: `${d.titel}, Seite ${n} von ${d.seiten}`,
              width: 462,
              height: 654,
            }),
          ),
      );
    }

    r.main.append(
      el(
        "div",
        { class: "wissen-titelband" },
        el("div", {}, el("p", { class: "wissen-ueber" }, d.herkunft), el("h2", { class: "titel" }, d.titel)),
        el("div", { class: "wissen-reihe" }, vor, stand, nach),
      ),
      el(
        "div",
        { class: "wissen-dokument" },
        blaettern(el("nav", { class: "wissen-leiste", "aria-label": "Inhalt" }, el("p", { class: "wissen-ueber" }, "Inhalt"), inhalt)),
        blaetter,
      ),
    );
    zeigen(seite);
  });
  return r;
}
