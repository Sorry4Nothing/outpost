// Bildschirme 39 bis 41: Fingerabdrücke verwalten und erfassen
import { anfrage } from "../../api.js";
import { bildschirmtastatur } from "../../bildschirmtastatur.js";
import { blaettern } from "../../blaettern.js";
import { el, symbol } from "../../dom.js";
import { hinweisband, knopf, suchfeld, zeile } from "../../komponenten.js";
import { abfragen } from "../../zustand.js";
import { laden } from "./teile.js";

const TIPPS = [
  "Den Finger flach und mittig auflegen.",
  "Kurz abheben und wieder auflegen.",
  "Den Finger leicht drehen, damit der Rand mit drauf ist.",
  "Zum Schluss die Fingerspitze auflegen.",
];

// vollbild(elemente) zeigt das Erfassen anstelle der Einstellungen, vollbild(null) führt zurück
export function finger({ status }, vollbild) {
  const lager = status?.lager;
  let erfassen = null;
  let mitTastatur = status?.tastatur ?? true;

  const ueberschrift = el("h3", { class: "einstellungen-kopfzeile" });
  const liste = el("div");
  const treffer = el("div", { class: "einstellungen-treffer", hidden: true });
  const ergebnis = el("div");
  const ergebnisblatt = blaettern(ergebnis);
  const anzahl = el("p", { class: "nur-vorlesen", role: "status" });

  const name = lager ? "Person aus Cevi OS suchen" : "Konto aus Cevi OS suchen";
  const feld = suchfeld(name, { oninput: () => spaeterSuchen() });
  const eingabe = feld.querySelector("input");
  eingabe.placeholder = name;
  eingabe.maxLength = 50;
  const tasten = bildschirmtastatur(eingabe);
  tasten.hidden = true;
  eingabe.addEventListener("focus", () => (tasten.hidden = mitTastatur));

  const personZeile = (p) =>
    el(
      "li",
      { class: "einstellungen-person" },
      el("div", {}, el("div", { class: "zeile-titel" }, p.name), el("div", { class: "zeile-text" }, p.angabe)),
      el("span", { class: p.finger ? "einstellungen-gut" : "einstellungen-offen" }, p.finger ? "vorhanden" : "fehlt"),
      knopf(p.finger ? "Neu erfassen" : "Erfassen", {
        klein: true,
        label: `${p.finger ? "Neu erfassen" : "Erfassen"}: ${p.name}`,
        onclick: () => oeffnen(p),
      }),
    );

  function listeLaden() {
    laden(liste, "/api/finger", ({ personen }) => {
      ueberschrift.textContent = lager
        ? `Im ${lager.name} mit Zugang zum Koffer`
        : `Personen mit Fingerabdruck · ${personen.length}`;
      return el("ul", {}, personen.map(personZeile));
    });
  }

  let warten;
  let nummer = 0;
  function spaeterSuchen() {
    clearTimeout(warten);
    warten = setTimeout(suchen, 250);
  }
  async function suchen() {
    const q = eingabe.value.trim();
    const meine = ++nummer;
    ergebnisblatt.zumAnfang();
    if (q.length < 2) {
      treffer.hidden = true;
      anzahl.textContent = "";
      return;
    }
    let inhalt;
    try {
      const { personen, online } = await anfrage("GET", `/api/finger/konten?q=${encodeURIComponent(q)}`);
      if (meine !== nummer) return;
      anzahl.textContent = personen.length === 1 ? "1 Treffer" : `${personen.length} Treffer`;
      inhalt = [
        personen.length ? el("ul", {}, personen.map(personZeile)) : el("p", {}, "Niemand mit diesem Namen gefunden."),
        !online && el("p", { class: "gedaempft" }, "Kein Netz: Es erscheinen nur Personen vom letzten Lager holen."),
      ];
    } catch {
      if (meine !== nummer) return;
      inhalt = [hinweisband("Die Suche hat nicht geklappt. Versuche es nochmals.", "fehler")];
    }
    treffer.replaceChildren(...inhalt.filter(Boolean));
    treffer.hidden = false;
  }

  function oeffnen(person) {
    erfassen = erfassenAnsicht(person, lager, () => {
      erfassen = null;
      vollbild(null);
      listeLaden();
      suchen();
    });
    vollbild(erfassen.elemente, erfassen.zu);
  }

  ergebnis.append(treffer, ueberschrift, liste);
  listeLaden();

  return {
    elemente: [
      el("h2", { class: "titel" }, "Fingerabdrücke"),
      el(
        "p",
        { class: "gedaempft einstellungen-einleitung" },
        lager
          ? "Ein Fingerabdruck gehört fest zu einer Person und bleibt über alle Lager im Koffer. Was jemand darf, bestimmt die Rolle im Lager."
          : "Kein Lager geladen. Ohne Lager können sich nur Entwickler anmelden, Fingerabdrücke für alle Personen lassen sich trotzdem erfassen.",
      ),
      feld,
      tasten,
      anzahl,
      ergebnisblatt,
      !lager &&
        el(
          "p",
          { class: "gedaempft einstellungen-fussnote" },
          "Suchen braucht Internet. Ohne Netz erscheinen nur Personen vom letzten Lager holen.",
        ),
    ],
    nachfuehren(zustand) {
      if (!zustand.status) return;
      if (zustand.status.tastatur !== mitTastatur) {
        mitTastatur = zustand.status.tastatur;
        if (mitTastatur) tasten.hidden = true;
      }
      if (zustand.status.finger) erfassen?.finger();
    },
  };
}

// Bildschirm 41; die Animation kommt, wenn der Sensor da ist
function erfassenAnsicht(erste, lager, zu) {
  let ziel = erste;
  let nummer = 1;
  let fertig = false;
  let laeuft = false;
  let personen = [erste];

  const links = el("div", { class: "einstellungen-auswahl" });
  const punkte = el("div", { class: "einstellungen-punkte", "aria-hidden": "true" }, [1, 2, 3, 4].map(() => el("span")));
  const rechts = el("section", { class: "einstellungen-sensor" });
  let anleitung = "";
  const text = el("div", { class: "einstellungen-anleitung", role: "status" });
  const meldung = el("div");
  const schluss = knopf("Abbrechen", { art: "text", onclick: zu });

  function zeigen() {
    links.replaceChildren(
      ...personen.map((p) => {
        const aktiv = p.id === ziel.id;
        const stand = aktiv && !fertig ? "wird erfasst" : p.finger ? "erfasst" : "fehlt";
        return zeile({
          titel: p.name,
          text: p.angabe,
          hinten: el("span", { class: p.finger && !aktiv ? "einstellungen-gut" : "gedaempft" }, stand),
          gewaehlt: aktiv,
          onclick: () => waehlen(p),
        });
      }),
    );
    [...punkte.children].forEach((p, i) => p.classList.toggle("einstellungen-voll", i < nummer));
    rechts.classList.toggle("einstellungen-fertig", fertig);
    schluss.textContent = fertig ? "Fertig" : "Abbrechen";
    const stand = JSON.stringify([ziel.id, nummer, fertig]);
    if (stand === anleitung) return;
    anleitung = stand;
    text.replaceChildren(
      el("h2", { class: "titel" }, fertig ? "Fingerabdruck gespeichert" : nummer === 1 ? "Finger auflegen" : "Finger nochmals auflegen"),
      el("p", {}, fertig ? `${ziel.name} kann sich jetzt mit diesem Finger anmelden, sofern die Rolle es erlaubt.` : `Aufnahme ${nummer} von 4 für ${ziel.name}.`),
      // replaceChildren würde ein «false» als Text schreiben
      ...(fertig ? [] : [el("p", {}, TIPPS[nummer - 1])]),
    );
  }

  function waehlen(p) {
    ziel = p;
    nummer = 1;
    fertig = false;
    meldung.replaceChildren();
    zeigen();
    // Die Liste wurde neu gebaut: Fokus zurück auf die gewählte Zeile
    links.querySelector("[aria-current]")?.focus();
  }

  async function lesen() {
    if (fertig || laeuft) return;
    laeuft = true;
    const person = ziel;
    try {
      const r = await anfrage("POST", "/api/finger/erfassen", { person: person.id, aufnahme: nummer });
      if (person === ziel) {
        meldung.replaceChildren();
        fertig = r.fertig;
        if (fertig) person.finger = true;
        else nummer = r.aufnahme + 1;
        zeigen();
      }
    } catch (f) {
      // KEIN_FINGER: schon wieder abgehoben, einfach weiter warten
      if (f.code !== "KEIN_FINGER" && person === ziel) {
        if (f.code === "REIHENFOLGE") nummer = 1;
        zeigen();
        const rat =
          f.code === "UNBEKANNT"
            ? "Diese Person ist nicht auffindbar. Verbinde den Koffer mit dem Internet und suche sie nochmals."
            : "Das hat nicht geklappt. Lege den Finger nochmals auf.";
        meldung.replaceChildren(hinweisband(rat, "fehler"));
      }
    }
    // Sofort «kein Finger» abholen, sonst sieht das nächste Auflegen wie keine Änderung aus
    await abfragen();
    laeuft = false;
  }

  rechts.append(symbol("finger", "symbol symbol-finger"), punkte, text, meldung, schluss);
  zeigen();
  anfrage("GET", "/api/finger")
    .then((r) => {
      // Wer über die Suche kam, steht vielleicht nicht in der Liste
      personen = r.personen.some((p) => p.id === erste.id) ? r.personen : [erste, ...r.personen];
      ziel = personen.find((p) => p.id === ziel.id) ?? ziel;
      zeigen();
    })
    .catch(() => {});

  return {
    zu,
    finger: lesen,
    elemente: [
      el(
        "section",
        { class: "einstellungen-liste" },
        el("h2", { class: "gedaempft" }, lager ? "Personen mit Zugang zum Koffer" : "Personen mit Fingerabdruck"),
        blaettern(links),
      ),
      rechts,
    ],
  };
}
