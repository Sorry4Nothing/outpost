import { richtung } from "./bewegung.js";
import { el, symbol } from "./dom.js";
import { hinweisband, netzanzeige } from "./komponenten.js";
import { MODULE } from "./module.js";
import { gehe, personWechsel, router, seitenwahl } from "./router.js";
import { ruheWaechter } from "./ruhe.js";
import { nichtAngebunden } from "./seiten/nicht-angebunden.js";
import { sensorTexte, sperre } from "./seiten/sperre.js";
import { start } from "./seiten/start.js";
import { wlan } from "./seiten/wlan.js";
import { beobachten, zustand } from "./zustand.js";

// Eine Seite ist eine Funktion seite(zustand, teile). Gibt sie eine Liste von Elementen zurück, wird sie bei jeder
// Zustandsänderung neu gebaut. Gibt sie { elemente, nachfuehren } zurück, wird sie einmal gebaut und bekommt
// danach nur nachfuehren(zustand): für Eingaben, Scrollpositionen und geladene Daten (docs/oberflaeche.md).
const SEITEN = Object.assign({ "/": start, "/wlan": wlan }, ...MODULE.map((m) => m.seiten));
// Ohne Anmeldung erreichbar; alles andere zeigt den Sperrbildschirm
const OFFEN = new Set([wlan, ...MODULE.flatMap((m) => m.offen ?? [])]);

// Bleibt beim Neuaufbau stehen, sonst liest der Screenreader nichts vor
const ansage = document.querySelector("#ansage");
const leiste = el("div", { class: "band-leiste" }, hinweisband("Keine Verbindung zum Koffer.", "fehler"));
let wer = null;
let angesagt = 0;
// Nummer des zuletzt gesehenen Drucks auf die Sync-Taste
let sync = null;
// Die Seite, die gerade steht
let steht = null;
// Adresse der zuletzt gebauten Seite, für die Richtung des Wechsels
let adresse = null;

function zeigen({ seite, teile }, gewechselt) {
  const { status, person, anmeldung, verbunden } = zustand;
  if (status && !status.eingeschaltet) {
    steht = null;
    document.body.replaceChildren(el("main", { class: "aus" }, el("p", {}, "Der Koffer ist ausgeschaltet.")), ansage);
    return;
  }
  const nr = status ? (status.ereignis?.nr ?? 0) : sync;
  const gedrueckt = sync !== null && nr > sync;
  sync = nr;
  const jetzt = person?.id ?? null;
  const personGewechselt = personWechsel(wer, jetzt, !gedrueckt && zustand.seiteBleibt && OFFEN.has(steht?.seite));
  wer = jetzt;
  // Nach An- oder Abmeldung bleibt nichts von vorher stehen, weder Dialog noch Unterseite; die Sync-Taste ebenso
  if (personGewechselt || gedrueckt) {
    for (const d of document.querySelectorAll("dialog")) {
      d.close();
      d.remove();
    }
    gehe(gedrueckt ? "/lager-holen" : "/");
  }
  seite = seitenwahl(seite, { angemeldet: !!person, personGewechselt, start: SEITEN["/"], sperre, offen: OFFEN });
  // «wissen» entscheidet je Unterseite selbst (module/wissen/index.js): Nachschlagen ist angebunden, der Rest nicht
  const bereich = location.hash.split("/")[1];
  if (seite !== sperre && bereich !== "wissen" && status?.offen?.includes(bereich)) seite = nichtAngebunden;
  if (verbunden) leiste.remove();
  else if (!leiste.isConnected) document.body.prepend(leiste);

  if (!gewechselt && !personGewechselt && steht?.seite === seite && steht.nachfuehren) {
    document.querySelector(".kopf-netz")?.replaceWith(netzanzeige(status?.netz));
    steht.nachfuehren(zustand);
  } else bauen(seite, teile, gewechselt || personGewechselt);

  if (anmeldung && anmeldung.nr !== angesagt) {
    angesagt = anmeldung.nr;
    const { titel, text } = sensorTexte(anmeldung, status?.lager);
    // Erst leeren: Auch derselbe Fehler zweimal hintereinander wird vorgelesen
    ansage.textContent = "";
    setTimeout(() => (ansage.textContent = `${titel}. ${text}`), 100);
  } else if (status?.sensor === "zu_kurz") {
    const { titel, text } = sensorTexte(null, status.lager, status.sensor);
    ansage.textContent = `${titel}. ${text}`;
  } else if (!anmeldung) ansage.textContent = "";
}

function bauen(seite, teile, neueSeite) {
  // Offene Dialoge bleiben stehen, nur die Seite darunter wird neu aufgebaut
  const dialoge = [...document.querySelectorAll("dialog")];
  // Ein Fenster, das gerade ausblendet, zählt nicht mehr: Der Fokus wartet nicht darauf
  const offen = dialoge.some((d) => d.open);
  const warFokus = document.activeElement?.textContent;
  for (const kind of [...document.body.children]) {
    if (kind !== ansage && kind !== leiste && !dialoge.includes(kind)) kind.remove();
  }
  zustand.sensorBelegt = zustand.seiteBleibt = false;
  const ansicht = seite(zustand, teile);
  const bleibend = !Array.isArray(ansicht);
  const elemente = (bleibend ? ansicht.elemente : ansicht).filter(Boolean);
  if (neueSeite) bewegen(seite, elemente);
  steht = { seite, nachfuehren: bleibend ? ansicht.nachfuehren : null };
  adresse = location.hash;
  ansage.before(...elemente);
  if (offen) return;
  // Nach dem Seitenwechsel auf den Titel, nach einem Neuaufbau zurück auf denselben Knopf oder Titel
  if (neueSeite) document.querySelector("h1")?.focus();
  else if (warFokus) [...document.querySelectorAll("button, h1")].find((b) => b.textContent === warFokus)?.focus();
}

// Setzt am Inhalt, woher er kommt; die Kopfzeile bleibt stehen (css/bewegung.css)
function bewegen(seite, elemente) {
  if (!steht) return;
  const auf = steht.seite === sperre && seite !== sperre && zustand.person;
  for (const e of elemente) if (e.matches("main")) e.dataset.weg = auf ? "auf" : richtung(adresse, location.hash);
  if (!auf) return;
  // Kurz und gross über der Startseite: erkannt, du bist drin
  const zeichen = el(
    "div",
    { class: "erkannt", "aria-hidden": "true" },
    symbol("haken", "symbol erkannt-haken"),
    el("p", { class: "titel" }, "Erkannt"),
    el("p", {}, `Hallo ${zustand.person.name}`),
  );
  setTimeout(() => zeichen.remove(), 1000);
  ansage.before(zeichen);
}

// Sonst ändert die erste Anmeldung die Adresse und baut die Startseite gleich zweimal
if (!location.hash) history.replaceState(null, "", "#/");
ruheWaechter();
beobachten(router(SEITEN, zeigen));
