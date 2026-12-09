// Bildschirm 16: Startseite mit Kacheln
import { anfrage } from "../api.js";
import { el, symbol } from "../dom.js";
import { kachel, kopfzeile } from "../komponenten.js";
import { darf } from "../rechte.js";
import { gehe } from "../router.js";

// «2027-07-05» wird «Montag, 5. Juli»; mittags gerechnet, damit keine Zeitzone den Tag verschiebt
const tag = (iso) =>
  new Date(`${iso}T12:00`).toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" });

// Bleibende Seite: Die Vorschau wird einmal geladen. Ein Lagerwechsel meldet ab und baut neu.
export function start({ status, person }) {
  const lager = status?.lager;
  // Echtbetrieb: Kacheln ohne echte Daten sagen das und laden nichts
  const fehlt = (bereich) => status?.offen?.includes(bereich);
  const punkte = el("span", { class: "heute-punkte" });
  const verantwortlich = el("span", { class: "kachel-text heute-fuss" });
  const angaben = el("span", { class: "kachel-text" }, lager ? `${lager.name} · Tag ${lager.tag} von ${lager.tage}` : "Kein Lager geladen");

  if (lager && !fehlt("heute")) {
    anfrage("GET", "/api/lager/vorschau")
      .then((v) => {
        if (v.datum) angaben.append(` · ${tag(v.datum)}`);
        punkte.append(...v.punkte.map(programmpunkt));
        if (v.tagesverantwortlich) verantwortlich.textContent = `Tagesverantwortlich: ${v.tagesverantwortlich}`;
      })
      .catch(() => punkte.append("Das Programm lässt sich gerade nicht laden."));
  }

  const zuletzt = el("span", { class: "kachel-text kachel-unten" });
  if (!fehlt("wissen")) {
    anfrage("GET", "/api/wissen/zuletzt")
      .then(({ eintraege }) => eintraege[0] && (zuletzt.textContent = `Zuletzt: ${eintraege[0].titel}`))
      .catch(() => {});
  }

  const einstellungen = [
    darf(person, "finger.verwalten") && "Fingerabdrücke",
    "Netz",
    !fehlt("handys") && "verbundene Handys",
    lager && (darf(person, "lager.zurueckgeben") && !fehlt("rueckgabe") ? "Lager zurückgeben" : "Lager"),
  ];

  const kacheln = [
    {
      pfad: "/heute",
      recht: "koffer.zugang",
      titel: "Lager heute",
      symbolName: "kalender",
      variante: "heute",
      kinder: [angaben, punkte, verantwortlich],
    },
    {
      pfad: "/notfall",
      recht: "koffer.zugang",
      titel: "Notfall",
      symbolName: "warnung",
      variante: "notfall",
      text: fehlt("notfallblatt") ? "Ablauf, Nummern" : "Adresse, Ablauf, Nummern",
      kinder: [el("span", { class: "zahl notfall-nummer" }, "144")],
    },
    {
      pfad: "/wissen",
      recht: "koffer.zugang",
      titel: "Wissen",
      symbolName: "buch",
      variante: "wissen",
      text: "Erste Hilfe, Medikamente, Cevi-Wiki, J+S, Wikipedia",
      kinder: [zuletzt],
    },
    {
      pfad: "/karten",
      recht: "koffer.zugang",
      titel: "Karten",
      symbolName: "karte",
      variante: "karten",
      kinder: [symbol("hoehenlinien", "hoehenlinien"), el("span", { class: "kachel-text kachel-unten" }, "Lagerplatz und Umgebung")],
    },
    {
      pfad: "/ki",
      recht: "koffer.zugang",
      titel: "KI",
      symbolName: "ki",
      variante: "ki",
      text: "Fragen zum Lager, ohne Internet",
      // Im Echtbetrieb kennt die KI keine Lagerdaten: kein Beispiel, das sie nicht beantworten kann
      kinder: status?.offen?.length ? [] : [el("span", { class: "kachel-text kachel-unten" }, "«Wer hat heute Nachtwache?»")],
    },
    {
      pfad: "/einstellungen",
      recht: "koffer.zugang",
      titel: "Einstellungen",
      symbolName: "einstellungen",
      variante: "rahmen",
      text: einstellungen.filter(Boolean).join(", "),
    },
  ];

  return {
    elemente: [
      kopfzeile({ status, person }),
      el(
        "main",
        { class: "seite start" },
        el("h1", { class: "nur-vorlesen", tabindex: "-1" }, "Startseite"),
        kacheln
          .filter((k) => darf(person, k.recht))
          // Ohne Programm aus eCamp gibt es nichts für heute
          .filter((k) => k.pfad !== "/heute" || lager?.programm !== false)
          .map((k) => (fehlt(k.pfad.slice(1)) ? { ...k, text: "Noch nicht angebunden", kinder: [] } : k))
          .map((k) => kachel({ ...k, onclick: () => gehe(k.pfad) }, ...(k.kinder ?? []))),
      ),
    ],
    nachfuehren() {},
  };
}

function programmpunkt({ zeit, titel, angabe, jetzt }) {
  return el(
    "span",
    { class: jetzt ? "punkt punkt-jetzt" : "punkt" },
    el("span", { class: "zahl punkt-zeit" }, zeit),
    el(
      "span",
      { class: "punkt-inhalt" },
      jetzt && el("span", { class: "punkt-marke" }, "Jetzt"),
      el("span", { class: "punkt-titel" }, titel),
      el("span", { class: "kachel-text" }, angabe),
    ),
  );
}
