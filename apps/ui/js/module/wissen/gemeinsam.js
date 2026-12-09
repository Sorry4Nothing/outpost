// Was die Wissen-Seiten teilen: Rahmen, Laden, Suchen, Zeilen
import { anfrage } from "../../api.js";
import { bildschirmtastatur } from "../../bildschirmtastatur.js";
import { blaettern } from "../../blaettern.js";
import { el, symbol } from "../../dom.js";
import { knopf, kopfzeile, suchfeld, uhrzeit, zeile, zustandsblock } from "../../komponenten.js";
import { gehe } from "../../router.js";

// Jede Seite hier ist bleibend: Sie lädt einmal, danach folgt nur die Bildschirmtastatur dem Zustand
export function rahmen({ status, person }, { titel, zurueck = "/wissen", klasse, kopf }) {
  const main = el("main", { class: `seite ${klasse}` });
  return {
    main,
    elemente: [kopf ?? kopfzeile({ variante: "unterseite", titel, status, person, zurueck: () => gehe(typeof zurueck === "function" ? zurueck() : zurueck) }), main],
    nachfuehren({ status: neu }) {
      if (!neu) return;
      // Auch in offenen Dialogen
      for (const t of document.querySelectorAll(".wissen-tasten")) t.hidden = neu.tastatur;
    },
  };
}

export function tasten(eingabe, status) {
  const t = bildschirmtastatur(eingabe);
  t.classList.add("wissen-tasten");
  t.hidden = status?.tastatur ?? true;
  return t;
}

export function fehlerblock(fehler, nochmals) {
  // Echtbetrieb: Dafür gibt es noch keine echten Daten
  if (fehler.code === "NICHT_ANGEBUNDEN") return zustandsblock({ titel: "Noch nicht angebunden", text: "Dafür gibt es auf dem Koffer noch keine echten Daten." });
  const fehlt = fehler.status === 404;
  // Ein Buch, das auf dem Koffer nicht eingerichtet ist: Nochmals versuchen hilft nicht
  if (fehler.status === 501) {
    return zustandsblock({ titel: "Noch nicht angebunden", text: "Dieses Nachschlagewerk ist auf dem Koffer noch nicht eingerichtet.", fehler: true });
  }
  return zustandsblock({
    titel: fehlt ? "Nicht gefunden" : "Laden fehlgeschlagen",
    text: fehlt ? "Diesen Inhalt gibt es hier nicht." : "Der Koffer konnte den Inhalt nicht laden.",
    fehler: true,
    aktion: !fehlt && knopf("Nochmals versuchen", { onclick: nochmals }),
  });
}

// Lädt in ein Element; fuellen(daten) bekommt es leer
export function laden(ziel, pfad, fuellen) {
  ziel.replaceChildren(el("p", { class: "gedaempft laedt" }, "Lädt …"));
  anfrage("GET", pfad).then(
    (daten) => {
      ziel.replaceChildren();
      fuellen(daten);
    },
    (f) => ziel.replaceChildren(fehlerblock(f, () => laden(ziel, pfad, fuellen))),
  );
}

// «heute», «gestern», sonst Wochentag oder Datum; mit Uhrzeit für Abgaben
export function wann(iso, mitUhr = false) {
  const d = new Date(iso);
  const tage = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000);
  const tag =
    tage === 0
      ? "heute"
      : tage === 1
        ? "gestern"
        : d.toLocaleDateString("de-CH", tage < 7 ? { weekday: "short" } : { day: "numeric", month: "numeric" });
  return mitUhr ? `${tag} ${uhrzeit(d)}` : tag;
}

export const pfeil = () => symbol("zurueck", "symbol wissen-weiter gedaempft");

export const linkzeile = ({ titel, text, ziel, hinten = pfeil(), vorne }) =>
  zeile({ titel, text, vorne, hinten, onclick: () => gehe(ziel) });

export const abschnitt = (titel, ...kinder) =>
  el("section", {}, el("h2", { class: "wissen-ueber" }, titel), ...kinder);

const ARTEN = {
  "erste-hilfe": "Erste Hilfe",
  medikamente: "Medikamente",
  wiki: "Cevi-Wiki",
  wikipedia: "Wikipedia",
  dokumente: "Dokument",
};

// Suchfeld mit Treffern. Solange das Feld leer ist, steht «ruhe» darunter.
export function suche({ bereich, name, status, ruhe, unter }) {
  const feld = suchfeld(name);
  const eingabe = feld.querySelector("input");
  eingabe.placeholder = name;
  eingabe.maxLength = 60;
  const ansage = el("p", { class: "nur-vorlesen", role: "status" });
  const liste = el("div", { class: "wissen-treffer", hidden: true });
  let nummer = 0;
  let warten;
  const ergebnis = blaettern(el("div", {}, liste, ruhe));

  async function suchen() {
    const q = eingabe.value.trim();
    const meine = ++nummer;
    liste.hidden = !q;
    ergebnis.zumAnfang();
    if (ruhe) ruhe.hidden = !!q;
    if (!q) return (ansage.textContent = "");
    try {
      const { treffer } = await anfrage("GET", `/api/wissen/suche?${new URLSearchParams({ q, in: bereich })}`);
      // Eine ältere Antwort darf eine neuere nicht überschreiben
      if (meine !== nummer) return;
      ansage.textContent = `${treffer.length} Treffer`;
      liste.replaceChildren(
        ...(treffer.length
          ? treffer.map((t) =>
              linkzeile({ ...t, text: bereich === "alle" ? `${ARTEN[t.art]} · ${t.text}` : t.text }),
            )
          : [el("p", { class: "gedaempft" }, `Nichts gefunden für «${q}».`)]),
      );
    } catch (f) {
      if (meine === nummer) liste.replaceChildren(fehlerblock(f, suchen));
    }
  }
  eingabe.addEventListener("input", () => {
    clearTimeout(warten);
    warten = setTimeout(suchen, 200);
  });
  // Nach app.js, das beim Seitenwechsel zuerst den Titel fokussiert
  queueMicrotask(() => eingabe.focus());

  return [feld, unter && el("p", { class: "wissen-unter" }, unter), tasten(eingabe, status), ansage, ergebnis];
}
