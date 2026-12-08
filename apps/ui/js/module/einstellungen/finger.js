// Bildschirme 39 bis 41: Fingerabdrücke verwalten und erfassen
import { anfrage } from "../../api.js";
import { bildschirmtastatur } from "../../bildschirmtastatur.js";
import { blaettern } from "../../blaettern.js";
import { el, symbol } from "../../dom.js";
import { dialog, hinweisband, knopf, suchfeld, zeile } from "../../komponenten.js";
import { laden } from "./teile.js";

const TIPPS = [
  "Den Finger flach und mittig auflegen.",
  "Kurz abheben und wieder auflegen.",
  "Gleich nochmals, flach und an derselben Stelle.",
];
const AUFNAHMEN = TIPPS.length;

// Was nach einer misslungenen Aufnahme zu tun ist
const RAT = {
  REIHENFOLGE: "Das Erfassen beginnt von vorne. Lege den Finger nochmals auf.",
  NOCHMALS: "Die Aufnahmen passen nicht zusammen. Lege den Finger flach und jedes Mal gleich auf.",
  BELEGT: "Dieser Finger ist schon erfasst. Nimm einen anderen.",
  UNBEKANNT: "Diese Person ist nicht mehr auf dem Koffer. Brich ab und suche sie nochmals.",
};

// vollbild(elemente) zeigt das Erfassen anstelle der Einstellungen, vollbild(null) führt zurück
export function finger({ status, person: ich }, vollbild) {
  const lager = status?.lager;
  let erfassen = null;
  let mitTastatur = status?.tastatur ?? true;

  const ueberschrift = el("h3", { class: "einstellungen-kopfzeile" });
  const liste = el("div");
  const treffer = el("div", { class: "einstellungen-treffer", hidden: true });
  const ergebnis = el("div");
  const meldung = el("div");
  const ergebnisblatt = blaettern(ergebnis);
  const anzahl = el("p", { class: "nur-vorlesen", role: "status" });

  const name = "Person suchen";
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
      el(
        "div",
        { class: "einstellungen-knoepfe" },
        knopf(p.finger ? "Neu erfassen" : "Erfassen", {
          klein: true,
          label: `${p.finger ? "Neu erfassen" : "Erfassen"}: ${p.name}`,
          onclick: () => oeffnen(p),
        }),
        p.finger &&
          p.id !== ich?.id &&
          knopf("Löschen", { art: "text", klein: true, label: `Löschen: ${p.name}`, onclick: () => loeschen(p) }),
      ),
    );

  function loeschen(p) {
    const fenster = dialog({
      titel: "Fingerabdruck löschen?",
      symbolName: "warnung",
      text: `${p.name} kann sich danach nicht mehr mit diesem Finger anmelden.`,
      knoepfe: [
        knopf("Abbrechen", { onclick: () => fenster.close() }),
        knopf("Löschen", {
          art: "gefahr",
          onclick: async () => {
            let fehler = false;
            await anfrage("DELETE", `/api/finger/${encodeURIComponent(p.id)}`).catch(() => (fehler = true));
            fenster.close();
            meldung.replaceChildren(...(fehler ? [hinweisband("Das Löschen hat nicht geklappt.", "fehler")] : []));
            listeLaden();
            suchen();
          },
        }),
      ],
    });
  }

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
      const { personen } = await anfrage("GET", `/api/finger/konten?q=${encodeURIComponent(q)}`);
      if (meine !== nummer) return;
      anzahl.textContent = personen.length === 1 ? "1 Treffer" : `${personen.length} Treffer`;
      inhalt = [
        personen.length
          ? el("ul", {}, personen.map(personZeile))
          : el("p", {}, "Niemand mit diesem Namen gefunden. Neue Personen kommen mit dem nächsten Abgleich aus Cevi OS."),
      ];
    } catch {
      if (meine !== nummer) return;
      inhalt = [hinweisband("Die Suche hat nicht geklappt. Versuche es nochmals.", "fehler")];
    }
    treffer.replaceChildren(...inhalt);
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

  ergebnis.append(meldung, treffer, ueberschrift, liste);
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
    ],
    nachfuehren(zustand) {
      if (!zustand.status) return;
      if (zustand.status.tastatur !== mitTastatur) {
        mitTastatur = zustand.status.tastatur;
        if (mitTastatur) tasten.hidden = true;
      }
    },
  };
}

// Bildschirm 41
function erfassenAnsicht(erste, lager, schliessen) {
  let ziel = erste;
  let nummer = 1;
  let fertig = false;
  let offen = true;
  // Erwartet den Abbruch, ein laufendes Warten auf den Finger endet damit
  const abbrechen = () => anfrage("DELETE", "/api/finger/erfassen").catch(() => {});
  const zu = () => {
    offen = false;
    if (!fertig) abbrechen();
    schliessen();
  };
  let personen = [erste];

  const links = el("div", { class: "einstellungen-auswahl" });
  const punkte = el("div", { class: "einstellungen-punkte", "aria-hidden": "true" }, TIPPS.map(() => el("span")));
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
      el("h2", { class: "titel" }, fertig ? "Fingerabdruck gespeichert" : nummer === 1 ? "Finger auflegen" : "Abheben und nochmals auflegen"),
      el("p", {}, fertig ? `${ziel.name} kann sich jetzt mit diesem Finger anmelden, sofern die Rolle es erlaubt.` : `Aufnahme ${nummer} von ${AUFNAHMEN} für ${ziel.name}.`),
      // replaceChildren würde ein «false» als Text schreiben
      ...(fertig ? [] : [el("p", {}, TIPPS[nummer - 1])]),
    );
  }

  function waehlen(p) {
    if (!fertig) abbrechen();
    ziel = p;
    nummer = 1;
    fertig = false;
    meldung.replaceChildren();
    zeigen();
    // Die Liste wurde neu gebaut: Fokus zurück auf die gewählte Zeile
    links.querySelector("[aria-current]")?.focus();
  }

  async function lesen() {
    const person = ziel;
    try {
      // Der Sensor antwortet erst, wenn der Finger aufliegt; die Simulation antwortet sofort
      const r = await anfrage("POST", "/api/finger/erfassen", { person: person.id, aufnahme: nummer }, 40_000);
      if (person !== ziel || !offen) return;
      meldung.replaceChildren();
      fertig = r.fertig;
      if (fertig) person.finger = true;
      else nummer = r.aufnahme + 1;
      zeigen();
    } catch (f) {
      // KEIN_FINGER: die Simulation wartet nicht, einfach nochmals fragen
      if (f.code === "KEIN_FINGER" || person !== ziel || !offen) return;
      nummer = 1;
      zeigen();
      meldung.replaceChildren(hinweisband(RAT[f.code] ?? "Das hat nicht geklappt. Lege den Finger nochmals auf.", "fehler"));
    }
  }

  // Fragt, solange die Ansicht offen ist
  (async () => {
    do {
      await new Promise((weiter) => setTimeout(weiter, 700));
      if (offen && !fertig && rechts.isConnected) await lesen();
    } while (offen && rechts.isConnected);
  })();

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
