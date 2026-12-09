// Bildschirme 28, 29, 33 und 34: Cevi-Wiki und Wikipedia. Artikel kommen als Text vom Server, nie als HTML.
import { blaettern } from "../../blaettern.js";
import { el, symbol } from "../../dom.js";
import { knopf, zeile } from "../../komponenten.js";
import { gehe } from "../../router.js";
import { abschnitt, laden, linkzeile, rahmen, suche, wann } from "./gemeinsam.js";

export function wiki(zustand, [art, id]) {
  return art === "artikel" ? artikel(zustand, "wiki", entschluesseln(id)) : kategorien(zustand, art === "kategorie" ? id : null);
}

export function wikipedia(zustand, [art, id]) {
  if (art === "artikel") return artikel(zustand, "wikipedia", entschluesseln(id));
  return art === "thema" ? thema(zustand, id) : start(zustand);
}

// Die Adresse trägt Sonderzeichen der Titel (Ä, Klammern, %) in Prozentschreibweise
const entschluesseln = (id = "") => {
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
};
const artikelZiel = (buch, id) => `/wissen/${buch}/artikel/${encodeURIComponent(id)}`;

const suchknopf = (text, bereich) =>
  knopf(text, { klein: true, symbolName: "suche", onclick: () => gehe(`/wissen/suche/${bereich}`) });

function kategorien(zustand, gewaehlt) {
  const r = rahmen(zustand, { titel: "Cevi-Wiki", klasse: "wissen wissen-ganz" });
  const leiste = el("nav", { class: "wissen-leiste", "aria-label": "Kategorien" });
  const inhalt = el("div", { class: "wissen-inhalt" });
  const fuss = el("p", { class: "wissen-fuss" });
  r.main.append(el("div", { class: "wissen-wiki" }, blaettern(leiste), blaettern(inhalt)), fuss);

  laden(leiste, "/api/wissen/wiki", ({ stand, lizenz, artikel: anzahl, bereiche }) => {
    fuss.textContent = `${stand} · ${anzahl} Artikel · ${lizenz}`;
    const erste = gewaehlt ?? bereiche[0].kategorien[0].id;
    // Bei einer Unterkategorie bleibt der Bereich offen, ihr Name beginnt mit seinem
    for (const b of bereiche) {
      const liste = el(
        "div",
        {},
        b.kategorien.map((k) =>
          el(
            "button",
            {
              type: "button",
              class: "wissen-kategorie",
              "aria-current": k.id === erste && "true",
              onclick: () => gehe(`/wissen/wiki/kategorie/${k.id}`),
            },
            k.titel,
            el("span", { class: "zahl gedaempft" }, String(k.anzahl)),
          ),
        ),
      );
      const kopf = el(
        "button",
        {
          type: "button",
          class: "wissen-bereich",
          "aria-expanded": String(erste.startsWith(`${b.id}-`)),
          onclick: () => {
            liste.hidden = !liste.hidden;
            kopf.setAttribute("aria-expanded", String(!liste.hidden));
          },
        },
        b.titel,
        symbol("zurueck", "symbol wissen-klappe gedaempft"),
      );
      liste.hidden = !erste.startsWith(`${b.id}-`);
      leiste.append(kopf, liste);
    }
    kategorie(erste);
  });

  function kategorie(id) {
    laden(inhalt, `/api/wissen/wiki/kategorien/${encodeURIComponent(id)}`, (k) => {
      // Nach Anfangsbuchstaben, in Spalten
      const buchstaben = Map.groupBy(k.seiten, (s) => s.titel[0].toUpperCase());
      inhalt.append(
        el(
          "div",
          { class: "wissen-titelzeile" },
          el("div", {}, el("p", { class: "wissen-ueber" }, k.bereich.titel), el("h2", { class: "titel" }, k.titel)),
          suchknopf("Im Cevi-Wiki suchen", "wiki"),
        ),
      );
      if (k.unter.length) {
        inhalt.append(
          abschnitt(
            "Unterkategorien",
            el(
              "div",
              { class: "wissen-reihe" },
              k.unter.map((u) => knopf(`${u.titel} (${u.anzahl})`, { klein: true, onclick: () => gehe(`/wissen/wiki/kategorie/${u.id}`) })),
            ),
          ),
        );
      }
      inhalt.append(
        abschnitt(
          "Seiten",
          el(
            "div",
            { class: "wissen-register" },
            [...buchstaben].map(([b, seiten]) =>
              el(
                "div",
                {},
                el("h3", { class: "gedaempft" }, b),
                seiten.map((s) => zeile({ titel: s.titel, onclick: () => gehe(artikelZiel("wiki", s.id)) })),
              ),
            ),
          ),
        ),
      );
    });
  }
  return r;
}

function start(zustand) {
  const r = rahmen(zustand, { titel: "Wikipedia", klasse: "wissen" });
  const themen = el("div", { class: "wissen-themen" });
  const gelesen = el("div");
  const lizenz = el("p", { class: "gedaempft" });
  const ruhe = el(
    "div",
    { class: "wissen-spalten wissen-breit-links" },
    abschnitt("Themen für draussen", themen),
    abschnitt("Zuletzt gelesen", gelesen),
    abschnitt("Lizenz", lizenz),
  );
  r.main.append(...suche({ bereich: "wikipedia", name: "In Wikipedia suchen", status: zustand.status, ruhe }).filter(Boolean));

  laden(themen, "/api/wissen/wikipedia", (w) => {
    lizenz.textContent = `${w.stand} · ohne Internet. ${w.lizenz}`;
    themen.append(
      ...w.themen.map((t) =>
        el(
          "button",
          { type: "button", class: "kachel", onclick: () => gehe(`/wissen/wikipedia/thema/${t.id}`) },
          el("span", { class: "kachel-titel" }, t.titel),
          el("span", { class: "kachel-text" }, t.text),
        ),
      ),
    );
  });
  laden(gelesen, "/api/wissen/zuletzt", ({ eintraege }) => {
    const liste = eintraege.filter((e) => e.art === "wikipedia").slice(0, 5);
    gelesen.append(
      ...(liste.length
        ? liste.map((e) => linkzeile({ ...e, hinten: el("span", { class: "gedaempft" }, wann(e.zeit)) }))
        : [el("p", { class: "gedaempft" }, "Noch nichts gelesen.")]),
    );
  });
  return r;
}

function thema(zustand, id) {
  const r = rahmen(zustand, { titel: "Wikipedia", zurueck: "/wissen/wikipedia", klasse: "wissen" });
  const inhalt = el("div");
  r.main.append(blaettern(inhalt));
  laden(inhalt, "/api/wissen/wikipedia", ({ themen }) => {
    const t = themen.find((x) => x.id === id);
    if (!t) return gehe("/wissen/wikipedia");
    inhalt.append(
      abschnitt(t.titel, ...t.artikel.map((a) => linkzeile({ titel: a.titel, ziel: artikelZiel("wikipedia", a.id) }))),
    );
  });
  return r;
}

// Schriftgrösse für Wikipedia-Artikel; bleibt beim Weiterlesen, keine Personendaten
let stufe = 1;

function artikel(zustand, buch, id) {
  const titel = buch === "wiki" ? "Cevi-Wiki" : "Wikipedia";
  // Zurück führt zur Kategorie oder Startseite, die erst der Artikel nennt
  let ziel = `/wissen/${buch}`;
  const r = rahmen(zustand, { titel, zurueck: () => ziel, klasse: "wissen wissen-ganz" });

  laden(r.main, `/api/wissen/artikel/${buch}/${encodeURIComponent(id ?? "")}`, (a) => {
    ziel = a.zurueck;
    const text = el("article", { class: `wissen-artikel wissen-stufe-${stufe}` });
    const kapitel = [];
    for (const teil of a.abschnitte) {
      if (teil.titel) {
        const h = el(teil.ebene === 3 ? "h4" : "h3", { tabindex: "-1" }, teil.titel);
        kapitel.push({ ...teil, h });
        text.append(h);
      }
      text.append(
        ...teil.absaetze.map((stuecke) =>
          el("p", {}, stuecke.map((s) => (s.ziel ? el("a", { href: `#${s.ziel}` }, s.text) : s.text))),
        ),
      );
    }
    if (a.schritte.length) {
      text.append(
        el("h3", {}, "Anleitung"),
        el(
          "ol",
          { class: "wissen-bilder" },
          a.schritte.map((s, i) =>
            el("li", {}, el("div", { class: "wissen-bild" }, `Bild ${i + 1} aus dem Wiki`), el("p", {}, `${i + 1}. ${s}`)),
          ),
        ),
      );
    }

    const schrift = (um) => {
      stufe = Math.min(3, Math.max(0, stufe + um));
      text.className = `wissen-artikel wissen-stufe-${stufe}`;
    };
    // Im Wiki-Artikel gibt es nach dem Entwurf kein Inhaltsverzeichnis
    const inhalt =
      buch === "wikipedia" &&
      el(
        "nav",
        { class: "wissen-leiste", "aria-label": "Inhalt" },
        el("p", { class: "wissen-ueber" }, "Inhalt"),
        kapitel.map((k) =>
          el(
            "button",
            {
              type: "button",
              class: k.ebene === 3 ? "wissen-kategorie wissen-unterkapitel" : "wissen-kategorie",
              onclick: (e) => {
                for (const b of e.currentTarget.parentNode.querySelectorAll("button")) b.removeAttribute("aria-current");
                e.currentTarget.setAttribute("aria-current", "true");
                k.h.scrollIntoView();
                k.h.focus({ preventScroll: true });
              },
            },
            k.titel,
          ),
        ),
      );

    r.main.append(
      el(
        "div",
        { class: "wissen-titelband" },
        el(
          "div",
          {},
          el("p", { class: "wissen-ueber" }, a.pfad.join(buch === "wiki" ? " › " : " · ")),
          el("h2", { class: "titel" }, a.titel),
        ),
        buch === "wikipedia" &&
          el(
            "div",
            { class: "wissen-reihe" },
            suchknopf("Suchen", "wikipedia"),
            knopf("A−", { klein: true, label: "A− Schrift kleiner", onclick: () => schrift(-1) }),
            knopf("A+", { klein: true, label: "A+ Schrift grösser", onclick: () => schrift(1) }),
          ),
      ),
      el(
        "div",
        { class: buch === "wikipedia" ? "wissen-lesen wissen-mit-inhalt" : "wissen-lesen" },
        inhalt && blaettern(inhalt),
        blaettern(text),
        blaettern(el(
          "aside",
          { class: "wissen-neben" },
          a.bild && el("div", { class: "wissen-bild wissen-gross" }, "Bild aus dem Artikel"),
          el(
            "dl",
            { class: "wissen-fakten" },
            a.fakten.map((f) => el("div", {}, el("dt", {}, f.name), el("dd", {}, f.wert))),
          ),
          a.verwandt.length > 0 && abschnitt("Verwandt", ...a.verwandt.map((v) => linkzeile(v))),
        )),
      ),
      el("p", { class: "wissen-fuss" }, a.quelle),
    );
  });
  return r;
}
