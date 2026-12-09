// Bildschirme 19 bis 21: Notfall und Notfallblatt.
// Gesundheitsdaten leben nur im Dokument und in Variablen der Seite, nie auf Modulebene (docs/oberflaeche.md).
import { anfrage } from "../../api.js";
import { entfernenNachBewegung } from "../../bewegung.js";
import { bildschirmtastatur } from "../../bildschirmtastatur.js";
import { blaettern } from "../../blaettern.js";
import { el, symbol } from "../../dom.js";
import { knopf, kopfzeile, suchfeld, zeile } from "../../komponenten.js";
import { darf } from "../../rechte.js";
import { gehe } from "../../router.js";

// Fest in der Oberfläche: Nummern und Ablauf stehen auch, wenn allein /api/lager/notfall scheitert.
// Fällt der Server ganz aus, kommt der Sperrbildschirm.
const ABLAUF = [
  ["Sichern und helfen", "Ruhe bewahren, Unfallstelle sichern, Erste Hilfe leisten."],
  ["Notruf wählen", "Lageradresse und Zufahrt durchgeben."],
  ["Lagerleitung informieren", "Auch wenn der Notruf schon läuft."],
  ["Rettung einweisen", "Jemanden zur Zufahrt schicken."],
];
const NUMMERN = [
  ["144", "Sanität", "Rettungsdienst"],
  ["118", "Feuerwehr"],
  ["117", "Polizei"],
  ["1414", "Rega", "Helikopter-Rettung"],
  ["145", "Tox Info Suisse", "Vergiftungen"],
];

const kontakt = (funktion, name, telefon) =>
  el(
    "li",
    { class: "notfall-kontakt" },
    el("span", {}, el("span", { class: "notfall-klein" }, funktion), el("span", { class: "notfall-name" }, name)),
    el("span", { class: "zahl notfall-telefon" }, telefon),
  );

function seite({ status, person }) {
  const adresse = el("div", { class: "notfall-adresse" }, el("p", { class: "notfall-klein laedt" }, "Wird geladen …"));
  const lagerkontakte = el("div", {});

  const laden = () =>
    anfrage("GET", "/api/lager/notfall").then(
      (n) => {
        adresse.replaceChildren(
          ...(n.adresse
            ? [
                el("p", { class: "titel notfall-ort" }, n.adresse.zeilen.flatMap((z) => [z, el("br")])),
                el("p", { class: "notfall-zufahrt" }, n.adresse.zufahrt, el("br"), `Koordinaten ${n.adresse.koordinaten}`),
              ]
            : [
                el(
                  "p",
                  { class: "notfall-zufahrt" },
                  status?.offen?.includes("notfallblatt") && status.lager
                    ? "Lageradresse und Lagerkontakte holt der Koffer noch nicht. Notfallblätter auch nicht."
                    : "Kein Lager geladen.",
                ),
              ]),
        );
        if (n.kontakte.length) {
          lagerkontakte.replaceChildren(
            el("h2", { class: "notfall-klein notfall-lager" }, "Lager"),
            el("ul", {}, n.kontakte.map((k) => kontakt(k.funktion, k.name, k.telefon))),
          );
        }
      },
      () =>
        adresse.replaceChildren(
          el("p", { class: "notfall-zufahrt", role: "alert" }, "Adresse und Lagerkontakte lassen sich gerade nicht laden."),
          knopf("Erneut laden", { klein: true, onclick: laden }),
        ),
    );
  laden();

  // Ohne das Recht gibt es die Spalte nicht
  const blatt = status?.lager && !status.offen?.includes("notfallblatt") && darf(person, "gesundheit.lesen") ? blattsuche(status) : null;

  return {
    elemente: [
      kopfzeile({ variante: "rot", titel: "Notfall", status, person, zurueck: () => gehe("/") }),
      el(
        "main",
        { class: blatt ? "seite notfall notfall-mit-blatt" : "seite notfall" },
        el(
          "section",
          { class: "notfall-spalte notfall-links" },
          el("h2", { class: "notfall-klein notfall-ortstitel" }, symbol("ort"), "Lageradresse"),
          adresse,
          el(
            "ol",
            { class: "notfall-ablauf", "aria-label": "Ablauf im Notfall" },
            ABLAUF.map(([titel, text], i) =>
              el(
                "li",
                {},
                el("span", { class: "zahl notfall-schritt", "aria-hidden": "true" }, String(i + 1)),
                el("span", {}, el("span", { class: "notfall-schritt-titel" }, titel), el("span", { class: "notfall-zufahrt" }, text)),
              ),
            ),
          ),
        ),
        el(
          "section",
          { class: "notfall-spalte notfall-nummern" },
          el("h2", { class: "notfall-klein" }, "Notrufnummern"),
          el(
            "ul",
            {},
            NUMMERN.map(([nummer, name, text]) =>
              el(
                "li",
                { class: "notfall-ruf" },
                el("span", { class: "zahl notfall-rufnummer" }, nummer),
                el("span", {}, el("span", { class: "notfall-name" }, name), text && el("span", { class: "notfall-klein" }, text)),
              ),
            ),
          ),
          blaettern(lagerkontakte),
        ),
        blatt?.element,
      ),
    ],
    nachfuehren: (z) => blatt?.nachfuehren(z.status),
  };
}

function blattsuche(status) {
  let ohneTastatur = status.tastatur === false;
  // Antworten auf ältere Eingaben verwerfen
  let frage = 0;
  let oeffnet = false;

  const liste = el("ul", { class: "notfall-treffer" });
  const meldung = el("p", { class: "nur-vorlesen", role: "status" });
  const melden = (text, sichtbar = true) => {
    meldung.className = sichtbar ? "notfall-klein" : "nur-vorlesen";
    meldung.textContent = text;
  };
  const treffer = blaettern(liste);
  const feld = suchfeld("Name suchen", { oninput: suchen });
  const eingabe = feld.querySelector("input");
  eingabe.maxLength = 60;

  // Ohne angeschlossene Tastatur: Die Suche bekommt zum Tippen den Platz der Nummern dazu
  const tasten = el(
    "div",
    { class: "notfall-tasten", hidden: true },
    bildschirmtastatur(eingabe),
    knopf("Tastatur schliessen", { klein: true, onclick: () => tippen(false) }),
  );
  const tippen = (an) => {
    tasten.hidden = !an;
    element.closest("main")?.classList.toggle("notfall-tippen", an);
  };
  for (const art of ["focus", "click"]) eingabe.addEventListener(art, () => ohneTastatur && tippen(true));

  const element = el(
    "section",
    { class: "notfall-spalte notfall-blattsuche" },
    el("h2", { class: "titel" }, "Notfallblatt"),
    el("p", { class: "notfall-klein notfall-erklaerung" }, "Name suchen, antippen zum Öffnen. Jedes Öffnen wird protokolliert."),
    feld,
    meldung,
    treffer,
    tasten,
  );

  async function suchen() {
    const q = eingabe.value.trim();
    const nr = ++frage;
    treffer.zumAnfang();
    if (q.length < 2) {
      liste.replaceChildren();
      return melden(q ? "Tippe mindestens zwei Buchstaben." : "");
    }
    try {
      const { treffer, mehr } = await anfrage("GET", `/api/lager/notfallblatt?q=${encodeURIComponent(q)}`);
      if (nr !== frage) return;
      liste.replaceChildren(
        ...treffer.map((t) => {
          const z = zeile({
            titel: t.name,
            hinten: el("span", { class: "zeile-text" }, t.gruppe),
            onclick: () => oeffnen(t.id, z),
          });
          return el("li", {}, z);
        }),
      );
      if (!treffer.length) melden("Niemand gefunden.");
      else if (mehr) melden("Es gibt weitere Treffer. Tippe mehr vom Namen.");
      else melden(`${treffer.length} Treffer`, false);
    } catch {
      if (nr !== frage) return;
      liste.replaceChildren();
      melden("Die Suche klappt gerade nicht. Versuch es nochmals.");
    }
  }

  async function oeffnen(id, gewaehlt) {
    // Doppeltes Antippen gäbe zwei Einträge im Protokoll und zwei Fenster
    if (oeffnet) return;
    oeffnet = true;
    try {
      const daten = await anfrage("GET", `/api/lager/notfallblatt/${encodeURIComponent(id)}`);
      // Während des Ladens abgemeldet oder weggegangen: nichts mehr zeigen
      if (!element.isConnected) return;
      for (const z of liste.querySelectorAll("[aria-current]")) z.removeAttribute("aria-current");
      gewaehlt.setAttribute("aria-current", "true");
      zeigeBlatt(daten);
    } catch {
      melden("Das Notfallblatt lässt sich gerade nicht öffnen. Versuch es nochmals.");
    } finally {
      oeffnet = false;
    }
  }

  return {
    element,
    nachfuehren(s) {
      if (!s) return;
      ohneTastatur = s.tastatur === false;
      if (!ohneTastatur) tippen(false);
    },
  };
}

const abschnitt = (titel, ...kinder) => [el("h3", { class: "notfall-abschnitt" }, titel), ...kinder.flat()];
const felder = (...paare) =>
  el(
    "dl",
    {},
    paare.map(([name, wert]) => el("div", { class: "notfall-feld" }, el("dt", {}, name), el("dd", {}, wert || "–"))),
  );

const allergie = ({ art, angabe }) =>
  el(
    "li",
    { class: angabe ? "notfall-allergie notfall-trifft-zu" : "notfall-allergie" },
    // Nicht nur über die Farbe: Haken für das Auge, Wort für den Screenreader
    angabe ? symbol("haken") : el("span"),
    el("span", {}, art, el("span", { class: "nur-vorlesen" }, angabe ? ": ja," : ": nein")),
    el("span", { "aria-hidden": !angabe && "true" }, angabe ?? "–"),
  );

// Eigenes <dialog>: Fokusfalle und Escape kommen vom Browser. Abmelden und Ruhe schliessen alle Dialoge (app.js).
function zeigeBlatt(b) {
  const titel = [b.name, b.rufname && ` «${b.rufname}»`, `, ${b.alter} Jahre`].filter(Boolean).join("");
  const knoten = el(
    "dialog",
    { class: "notfall-blatt", "aria-labelledby": "notfall-blatt-titel" },
    el(
      "header",
      {},
      el(
        "div",
        {},
        el("p", { class: "notfall-klein" }, `Gesundheitsblatt · ${b.gruppe}`),
        el("h2", { class: "titel", id: "notfall-blatt-titel" }, titel),
      ),
      knopf("Schliessen", { klein: true, symbolName: "zurueck", onclick: () => knoten.close() }),
    ),
    blaettern(el(
      "div",
      { class: "notfall-inhalt", role: "region", "aria-label": "Angaben" },
      el(
        "div",
        {},
        abschnitt("Allergien", el("ul", {}, b.allergien.map(allergie))),
        abschnitt(
          "Medikamente",
          b.medikamente.length
            ? b.medikamente.map((m) => felder(["Medikament", m.name], ["Dosis", m.dosis], ["Aufbewahrung", m.aufbewahrung]))
            : el("p", {}, "Keine"),
        ),
        abschnitt("Rezeptfreie Medikamente", el("p", {}, b.rezeptfrei)),
      ),
      el(
        "div",
        {},
        abschnitt("Notfallkontakte", el("ul", {}, b.kontakte.map((k, i) => kontakt(`Kontakt ${i + 1}`, k.name, k.telefon)))),
        abschnitt(
          "Gesundheitszustand",
          felder(["Unfälle, Krankheiten", b.gesundheit.vorgeschichte], ["Behandelnder Arzt", b.gesundheit.arzt]),
        ),
        abschnitt(
          "Hausarzt",
          felder(["Name", b.hausarzt.name], ["Telefon", b.hausarzt.telefon], ["Adresse", b.hausarzt.adresse]),
        ),
        abschnitt("Schwimmen", el("p", {}, b.schwimmen)),
      ),
      el(
        "div",
        {},
        abschnitt(
          "Personalien",
          felder(["Geburtsdatum", b.geburtsdatum.split("-").reverse().join(".")], ["Adresse", b.adresse], ["AHV-Nummer", b.ahv]),
        ),
        abschnitt(
          "Versicherung",
          felder(["Unfall", b.versicherung.unfall], ["Krankenkasse", b.versicherung.krankenkasse], ["Haftpflicht", b.versicherung.haftpflicht]),
        ),
        abschnitt("Bemerkungen", el("p", {}, b.bemerkungen ?? "–")),
      ),
    )),
  );
  // Zurück im Browser darf das Blatt nicht über der nächsten Seite stehen lassen.
  // Der Hörer geht mit dem Fenster, sonst hielte er die Angaben im Speicher.
  const offen = new AbortController();
  window.addEventListener("hashchange", () => knoten.close(), { signal: offen.signal });
  knoten.addEventListener("close", () => {
    offen.abort();
    entfernenNachBewegung(knoten);
  });
  document.body.append(knoten);
  knoten.showModal();
}

export default { seiten: { "/notfall": seite } };
