// Bildschirme 48 und 49: System, für Entwickler auch Update, WLAN-Passwort und Entwicklermodus
import { anfrage } from "../../api.js";
import { bildschirmtastatur } from "../../bildschirmtastatur.js";
import { el, symbol } from "../../dom.js";
import { dialog, hinweisband, knopf, textfeld } from "../../komponenten.js";
import { darf } from "../../rechte.js";
import { abfragen } from "../../zustand.js";
import { laden, reihe } from "./teile.js";

const speicher = (gb) => (gb >= 1000 ? `${gb / 1000} TB` : `${gb} GB`);

export function system({ status, person }) {
  let mitTastatur = status?.tastatur ?? true;
  // Offene Bestätigung des Entwicklermodus: { dialog, finger() }
  let bestaetigung = null;
  const angaben = el("div");
  const meldung = el("div", { role: "status" });
  const melden = (text, art) => meldung.replaceChildren(hinweisband(text, art));

  const neustart = knopf("Neu starten", { klein: true, onclick: neustartFragen });

  function neustartFragen() {
    const fehler = el("div");
    const d = dialog({
      titel: "Koffer neu starten?",
      symbolName: "strom",
      text: "Du wirst abgemeldet. Das Lager bleibt erhalten.",
      knoepfe: [
        knopf("Neu starten", {
          art: "primaer",
          onclick: async () => {
            try {
              await anfrage("POST", "/api/system/neustart");
              await abfragen();
            } catch {
              fehler.replaceChildren(hinweisband("Der Neustart hat nicht geklappt.", "fehler"));
            }
          },
        }),
        knopf("Abbrechen", { autofocus: true, onclick: () => d.close() }),
      ],
    });
    d.append(fehler);
  }

  async function updates() {
    try {
      melden((await anfrage("POST", "/api/system/update")).meldung, "ok");
    } catch (f) {
      melden(f.code === "LAGER_GELADEN" ? f.message : "Die Suche nach Updates hat nicht geklappt.", "fehler");
    }
  }

  function passwortFragen() {
    const feld = textfeld("Neues Passwort");
    const eingabe = feld.querySelector("input");
    eingabe.maxLength = 63;
    const fehler = el("div");
    const speichern = async () => {
      if (!/^[\x20-\x7e]{8,63}$/.test(eingabe.value)) {
        fehler.replaceChildren(hinweisband("8 bis 63 Zeichen, ohne Umlaute und Akzente.", "fehler"));
        return eingabe.focus();
      }
      try {
        await anfrage("PUT", "/api/netz/ap", { passwort: eingabe.value });
        d.close();
        melden("Passwort geändert. Alle Geräte müssen sich neu verbinden.", "ok");
      } catch {
        fehler.replaceChildren(hinweisband("Das Ändern hat nicht geklappt. Versuche es nochmals.", "fehler"));
      }
    };
    eingabe.addEventListener("keydown", (e) => e.key === "Enter" && speichern());
    const d = dialog({
      titel: "WLAN-Passwort ändern",
      text: "Alle verbundenen Geräte werden getrennt. 8 bis 63 Zeichen, ohne Umlaute und Akzente.",
      knoepfe: [
        knopf("Passwort ändern", { art: "primaer", onclick: speichern }),
        knopf("Abbrechen", { onclick: () => d.close() }),
      ],
    });
    d.classList.add("einstellungen-dialog");
    d.querySelector(".dialog-knoepfe").before(...[feld, fehler, !mitTastatur && bildschirmtastatur(eingabe)].filter(Boolean));
    eingabe.focus();
  }

  function entwicklermodusFragen() {
    const fehler = el("div");
    let laeuft = false;
    const d = dialog({
      titel: "Entwicklermodus starten?",
      symbolName: "code",
      knoepfe: [
        el("span", { class: "einstellungen-finger" }, symbol("finger"), "Finger auflegen"),
        knopf("Abbrechen", { onclick: () => d.close() }),
      ],
    });
    d.classList.add("einstellungen-dialog");
    d.querySelector(".dialog-knoepfe").before(
      el(
        "ul",
        { class: "einstellungen-folgen" },
        el("li", {}, "Die Outpost-Oberfläche wird beendet, ein normaler Desktop startet."),
        el("li", {}, "Andere Personen sind abgemeldet, bis der Koffer neu startet."),
        el("li", {}, "Ein Neustart führt zurück zur Outpost-Oberfläche."),
      ),
      el("p", {}, "Zur Bestätigung den Finger nochmals auflegen."),
      fehler,
    );
    bestaetigung = {
      dialog: d,
      async finger() {
        if (laeuft) return;
        laeuft = true;
        try {
          await anfrage("POST", "/api/system/entwicklermodus");
        } catch (f) {
          if (f.code !== "KEIN_FINGER") {
            const text =
              f.code === "FALSCHER_FINGER"
                ? "Das war nicht dein Finger. Lege deinen eigenen auf."
                : "Der Start hat nicht geklappt.";
            fehler.replaceChildren(hinweisband(text, "fehler"));
          }
        }
        // Nach Erfolg zum Sperrbildschirm; sonst «kein Finger» abholen, damit der nächste Versuch auffällt
        await abfragen();
        laeuft = false;
      },
    };
    d.addEventListener("close", () => (bestaetigung = null));
  }

  function nurEntwickler() {
    const gesperrt = !!status?.lager;
    const grund = el(
      "span",
      { id: "einstellungen-grund", class: "einstellungen-grund" },
      gesperrt && symbol("schloss"),
      gesperrt ? "Nicht möglich, solange ein Lager geladen ist" : "Sucht im Internet nach einer neuen Version",
    );
    return [
      el("h3", { class: "einstellungen-kopfzeile" }, "Nur für Entwickler"),
      el(
        "dl",
        {},
        reihe(
          "Systemupdate",
          grund,
          knopf("Updates suchen", { klein: true, disabled: gesperrt, "aria-describedby": grund.id, onclick: updates }),
        ),
        reihe(
          "WLAN-Passwort",
          "Ändern trennt alle verbundenen Geräte",
          knopf("Passwort ändern", { klein: true, onclick: passwortFragen }),
        ),
        reihe(
          "Entwicklermodus",
          "Öffnet einen normalen Desktop. Neustart führt zurück.",
          knopf("Entwicklermodus", { klein: true, onclick: entwicklermodusFragen }),
        ),
      ),
    ];
  }

  laden(angaben, "/api/system", (s) =>
    el(
      "dl",
      {},
      reihe("Version", s.version),
      reihe("Speicher", `${speicher(s.speicherFreiGb)} von ${speicher(s.speicherGb)} frei`),
      reihe("Inhalte", s.inhalte.map((i) => `${i.name} ${i.stand}`).join(" · ")),
      reihe("Neu starten", "Startet den Koffer neu, das Lager bleibt erhalten", neustart),
    ),
  );

  return {
    elemente: [
      el("h2", { class: "titel" }, "System"),
      angaben,
      ...(darf(person, "entwickler") ? nurEntwickler() : []),
      meldung,
    ],
    nachfuehren(zustand) {
      if (!zustand.status) return;
      mitTastatur = zustand.status.tastatur;
      if (zustand.status.finger) bestaetigung?.finger();
    },
  };
}
