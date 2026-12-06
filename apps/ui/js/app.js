import { el } from "./dom.js";
import { hinweisband } from "./komponenten.js";
import { router } from "./router.js";
import { start } from "./seiten/start.js";
import { beobachten, zustand } from "./zustand.js";

const SEITEN = { "/": start };

function zeigen(seite, gewechselt) {
  const { status, verbunden } = zustand;
  if (status && !status.eingeschaltet) {
    document.body.replaceChildren(el("main", { class: "aus" }, el("p", {}, "Der Koffer ist ausgeschaltet.")));
    return;
  }
  // shortcut: Jede Statusänderung baut die Seite neu; Seiten mit Eingaben (ab Issue 3) dürfen nur Teile nachführen
  // Offene Dialoge bleiben stehen, nur die Seite darunter wird neu aufgebaut
  const dialoge = [...document.querySelectorAll("dialog")];
  const warFokus = document.activeElement?.textContent;
  for (const kind of [...document.body.children]) if (!dialoge.includes(kind)) kind.remove();
  document.body.prepend(
    ...[
      !verbunden && el("div", { class: "band-leiste" }, hinweisband("Keine Verbindung zum Koffer.", "fehler")),
      ...seite(zustand),
    ].filter(Boolean),
  );
  if (dialoge.length) return;
  // Nach dem Seitenwechsel auf den Titel, nach einem Neuaufbau zurück auf denselben Knopf
  if (gewechselt) document.querySelector("h1")?.focus();
  else if (warFokus) [...document.querySelectorAll("button")].find((b) => b.textContent === warFokus)?.focus();
}

beobachten(router(SEITEN, zeigen));
