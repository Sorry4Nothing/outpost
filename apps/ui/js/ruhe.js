// Schonung des OLED: schwarzer Bildschirm ohne Eingabe, davor wandert der Sperrbildschirm um wenige Pixel.
// Die Zeiten kommen vom Server.
// Die Abmeldung selbst macht der Server, die Oberfläche meldet ihm nur die Eingaben (zustand.js).
import { entfernenNachBewegung } from "./bewegung.js";
import { el } from "./dom.js";
import { gehe } from "./router.js";
import { abmelden, eingabe, ruhtSeit, zustand } from "./zustand.js";

// Im Kreis um höchstens 3 Pixel: zu wenig, um es zu sehen
const VERSATZ = ["0px 0px", "3px 0px", "3px 3px", "0px 3px", "-3px 3px", "-3px 0px", "-3px -3px", "0px -3px", "3px -3px"];

export function ruheWaechter() {
  for (const art of ["pointerdown", "pointermove", "keydown", "wheel"]) {
    window.addEventListener(art, eingabe, { capture: true, passive: true });
  }
  let decke = null;
  setInterval(() => {
    const { status } = zustand;
    if (!status) return;
    // Schutz, keine Animation: gilt darum auch bei «weniger Bewegung»
    document.body.style.setProperty("--versatz", VERSATZ[Math.floor(Date.now() / (status.verschiebenNach * 1000)) % VERSATZ.length]);
    if (ruhtSeit() < status.schwarzNach * 1000) return decke?.close();
    if (decke?.open) return;
    // Nie schwarz über einer laufenden Sitzung: erst abmelden, in der nächsten Runde abdunkeln
    if (zustand.person) return void abmelden();
    for (const d of document.querySelectorAll("dialog")) d.close();
    // Ein laufendes Lager holen steht beim Wecken noch da
    if (!zustand.seiteBleibt) gehe("/");
    decke = dunkel();
  }, 1000);
}

// Als <dialog>: liegt über allem und fängt das erste Antippen ab, damit darunter nichts auslöst
function dunkel() {
  const knoten = el(
    "dialog",
    {
      class: "schwarz",
      "aria-label": "Bildschirm aus",
      onclick: () => knoten.close(),
      onkeydown: (e) => {
        e.preventDefault();
        knoten.close();
      },
    },
    el("button", { type: "button", autofocus: true, "aria-label": "Bildschirm einschalten" }),
  );
  knoten.addEventListener("close", () => entfernenNachBewegung(knoten));
  document.body.append(knoten);
  knoten.showModal();
  return knoten;
}
