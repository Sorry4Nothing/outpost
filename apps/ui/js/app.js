import { el } from "./dom.js";
import { hinweisband } from "./komponenten.js";
import { gehe, router } from "./router.js";
import { sensorTexte, sperre } from "./seiten/sperre.js";
import { start } from "./seiten/start.js";
import { wlan } from "./seiten/wlan.js";
import { beobachten, zustand } from "./zustand.js";

const SEITEN = { "/": start, "/wlan": wlan };
// Ohne Anmeldung erreichbar; alles andere zeigt den Sperrbildschirm
const OFFEN = new Set([wlan]);

// Bleibt beim Neuaufbau stehen, sonst liest der Screenreader nichts vor
const ansage = document.querySelector("#ansage");
let wer = null;
let angesagt = 0;

function zeigen(seite, gewechselt) {
  const { status, person, anmeldung, verbunden } = zustand;
  if (status && !status.eingeschaltet) {
    document.body.replaceChildren(el("main", { class: "aus" }, el("p", {}, "Der Koffer ist ausgeschaltet.")), ansage);
    return;
  }
  const personGewechselt = (person?.id ?? null) !== wer;
  wer = person?.id ?? null;
  // Nach An- oder Abmeldung bleibt nichts von vorher stehen, weder Dialog noch Unterseite
  if (personGewechselt) {
    for (const d of document.querySelectorAll("dialog")) {
      d.close();
      d.remove();
    }
    gehe("/");
  }
  if (!person && !OFFEN.has(seite)) seite = sperre;
  // Der Seitenwechsel von gehe() kommt erst als hashchange; bis dahin zählt schon die Startseite
  else if (personGewechselt) seite = SEITEN["/"];
  // shortcut: Jede Statusänderung baut die Seite neu; Seiten mit Eingaben (ab Issue 3) dürfen nur Teile nachführen
  // Offene Dialoge bleiben stehen, nur die Seite darunter wird neu aufgebaut
  const dialoge = [...document.querySelectorAll("dialog")];
  const warFokus = document.activeElement?.textContent;
  for (const kind of [...document.body.children]) if (kind !== ansage && !dialoge.includes(kind)) kind.remove();
  document.body.prepend(
    ...[
      !verbunden && el("div", { class: "band-leiste" }, hinweisband("Keine Verbindung zum Koffer.", "fehler")),
      ...seite(zustand),
    ].filter(Boolean),
  );
  if (anmeldung && anmeldung.nr !== angesagt) {
    angesagt = anmeldung.nr;
    const { titel, text } = sensorTexte(anmeldung, status?.lager);
    // Erst leeren: Auch derselbe Fehler zweimal hintereinander wird vorgelesen
    ansage.textContent = "";
    setTimeout(() => (ansage.textContent = `${titel}. ${text}`), 100);
  } else if (!anmeldung) ansage.textContent = "";
  if (dialoge.length) return;
  // Nach dem Seitenwechsel auf den Titel, nach einem Neuaufbau zurück auf denselben Knopf oder Titel
  if (gewechselt || personGewechselt) document.querySelector("h1")?.focus();
  else if (warFokus) [...document.querySelectorAll("button, h1")].find((b) => b.textContent === warFokus)?.focus();
}

beobachten(router(SEITEN, zeigen));
