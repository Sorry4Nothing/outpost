// Basis-Komponenten. Jede Funktion gibt ein fertiges Element zurück; die Gestaltung steht in css/basis.css.
import { entfernenNachBewegung, gleiten } from "./bewegung.js";
import { el, symbol } from "./dom.js";
import { abmelden } from "./zustand.js";

const NETZ = {
  kabel: ["kabel", "Kabel"],
  wlan: ["wlan", "WLAN"],
  keins: ["wlan-aus", "Kein Netz"],
};

export const uhrzeit = (d) => d.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
export const datum = (d) =>
  d.toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

// Uhr, die sich selbst nachführt, solange sie im Dokument hängt
export function uhr(klasse, format = uhrzeit) {
  const knoten = el("span", { class: `zahl ${klasse}` }, format(new Date()));
  const takt = setInterval(() => {
    if (!knoten.isConnected) return clearInterval(takt);
    // Nur bei neuer Minute schreiben: Jedes Schreiben zeichnet die grosse Uhr neu
    const jetzt = format(new Date());
    if (knoten.textContent !== jetzt) knoten.textContent = jetzt;
  }, 1000);
  return knoten;
}

export function knopf(text, { art = "sekundaer", symbolName, klein, onclick, label, ...rest } = {}) {
  const klassen = ["knopf", art !== "sekundaer" && `knopf-${art}`, klein && "knopf-klein", !text && "knopf-symbol"];
  return el(
    "button",
    { type: "button", class: klassen.filter(Boolean).join(" "), onclick, "aria-label": label, ...rest },
    symbolName && symbol(symbolName),
    text,
  );
}

// Eigene Funktion: Bleibende Seiten tauschen nur diese Angabe aus (app.js)
// Kommt das Internet über das Kabel am Router, braucht es kein WLAN: dann null, also kein Knopf
export const wlanKnopfText = (netz) => (netz === "kabel" ? null : netz === "wlan" ? "WLAN wechseln" : "WLAN verbinden");

export function netzanzeige(netz) {
  const [name, text] = NETZ[netz] ?? NETZ.keins;
  return el("span", { class: "kopf-angabe kopf-netz" }, symbol(name), text);
}

// Kopfzeile in drei Varianten: «start» (Start und Sperre), «unterseite» und «rot» (Notfall, Erste Hilfe)
export function kopfzeile({ variante = "start", titel, zurueck, person, status }) {
  const start = variante === "start";
  return el(
    "header",
    { class: variante === "rot" ? "kopf kopf-rot" : "kopf" },
    start
      ? el("div", { class: "kopf-seite" }, symbol("outpost", "zeichen"), el("span", { class: "kopf-marke" }, "OUTPOST"))
      : el(
          "div",
          { class: "kopf-seite" },
          knopf(null, { symbolName: "zurueck", label: "Zurück", onclick: zurueck }),
          variante === "rot" && symbol("warnung", "symbol kopf-warnung"),
          el("h1", { class: "kopf-titel", tabindex: "-1" }, titel),
        ),
    el(
      "div",
      { class: "kopf-seite kopf-rechts" },
      netzanzeige(status?.netz),
      person &&
        el(
          "span",
          { class: "kopf-angabe kopf-person" },
          symbol("finger"),
          [person.name, person.funktion].filter(Boolean).join(" · "),
        ),
      person && knopf("Abmelden", { symbolName: "abmelden", klein: true, onclick: abmelden }),
      uhr("kopf-uhr"),
      !start && el("span", { role: "img", "aria-label": "Outpost" }, symbol("outpost", "zeichen")),
    ),
  );
}

export function kachel({ titel, symbolName, text, variante, onclick }, ...kinder) {
  return el(
    "button",
    { type: "button", class: variante ? `kachel kachel-${variante}` : "kachel", onclick },
    el("span", { class: "kachel-titel" }, symbolName && symbol(symbolName), titel),
    text && el("span", { class: "kachel-text" }, text),
    kinder,
  );
}

// Mit onclick ein Knopf, ohne eine reine Anzeige
export function zeile({ titel, text, vorne, hinten, gewaehlt, onclick }) {
  return el(
    onclick ? "button" : "div",
    { type: onclick && "button", class: "zeile", "aria-current": gewaehlt && "true", onclick },
    vorne,
    el(
      "span",
      { class: "zeile-inhalt" },
      el("span", { class: "zeile-titel" }, titel),
      text && el("span", { class: "zeile-text" }, text),
    ),
    hinten,
  );
}

export function chip(text, { aktiv = false, onclick } = {}) {
  return el("button", { type: "button", class: "chip", "aria-pressed": String(aktiv), onclick }, text);
}

let laufnummer = 0;

export function textfeld(name, { typ = "text", wert = "", symbolName, namenVerstecken, oninput } = {}) {
  const id = `feld-${++laufnummer}`;
  const eingabe = el("input", { id, type: typ, value: wert, autocomplete: "off", spellcheck: "false", oninput });
  return el(
    "div",
    { class: "feld" },
    el("label", { class: namenVerstecken ? "nur-vorlesen" : "feld-name", for: id }, name),
    el("div", { class: "feld-rahmen" }, symbolName && symbol(symbolName), eingabe),
  );
}

export const suchfeld = (name, optionen = {}) =>
  textfeld(name, { typ: "search", symbolName: "suche", namenVerstecken: true, ...optionen });

// Natives <dialog>: Fokusfalle und Escape kommen vom Browser. Escape wirkt wie «Abbrechen».
export function dialog({ titel, symbolName, text, knoepfe = [] }) {
  const id = `dialog-${++laufnummer}`;
  const knoten = el(
    "dialog",
    { class: "dialog", "aria-labelledby": id },
    symbolName && symbol(symbolName, "symbol symbol-gross gedaempft"),
    el("h2", { id, class: "titel" }, titel),
    text && el("p", {}, text),
    el("div", { class: "dialog-knoepfe" }, knoepfe),
  );
  knoten.addEventListener("close", () => entfernenNachBewegung(knoten));
  document.body.append(knoten);
  knoten.showModal();
  return knoten;
}

const BAND = { hinweis: "warnung", fehler: "warnung", ok: "haken" };

export function hinweisband(text, art = "hinweis") {
  return el(
    "div",
    { class: `band band-${art}`, role: art === "fehler" ? "alert" : "status" },
    symbol(BAND[art]),
    el("span", {}, text),
  );
}

// Leer- und Fehlerzustand: was ist los, und was kann man tun
export function zustandsblock({ titel, text, fehler = false, aktion }) {
  return el(
    "div",
    { class: fehler ? "zustand zustand-fehler" : "zustand", role: fehler ? "alert" : undefined },
    symbol(fehler ? "warnung" : "kalender", "symbol symbol-gross"),
    el("h2", { class: "titel" }, titel),
    text && el("p", {}, text),
    aktion,
  );
}

const SCHRITT = {
  fertig: ["haken", "Fertig"],
  laeuft: ["aktualisieren", "Läuft"],
  wartet: ["uhr", "Wartet"],
  fehler: ["warnung", "Fehlgeschlagen"],
  uebersprungen: ["schliessen", "Übersprungen"],
};

function schritt({ titel, text, zustand, anteil }) {
  const [name, stand] = SCHRITT[zustand];
  return el(
    "li",
    { class: `schritt schritt-${zustand}` },
    symbol(name),
    el(
      "div",
      {},
      el("div", { class: "schritt-titel" }, titel),
      text && el("div", { class: "schritt-text" }, text),
      // Für den Screenreader das echte Element, für das Auge ein Balken, der sich verschieben lässt
      anteil !== undefined && el("progress", { class: "nur-vorlesen", value: anteil, max: 1, "aria-label": titel }),
      anteil !== undefined && el("div", { class: "balken", "aria-hidden": "true" }, el("span")),
    ),
    el("span", { class: "schritt-stand" }, stand),
  );
}

// schritte: { titel, text?, zustand: fertig|laeuft|wartet|fehler|uebersprungen, anteil? von 0 bis 1 }
// Mit einer vorhandenen Liste wird nur ersetzt, was sich geändert hat; der Balken gleitet weiter.
export function fortschrittsliste(schritte, liste = el("ol")) {
  while (liste.childElementCount > schritte.length) liste.lastElementChild.remove();
  schritte.forEach((s, i) => {
    let li = liste.children[i];
    const gleich = JSON.stringify([s.titel, s.text, s.zustand, s.anteil !== undefined]);
    if (li?.dataset.gleich !== gleich) {
      const neu = schritt(s);
      neu.dataset.gleich = gleich;
      if (li) li.replaceWith(neu);
      else liste.append(neu);
      li = neu;
    }
    if (s.anteil === undefined) return;
    li.querySelector("progress").value = s.anteil;
    gleiten(li.querySelector(".balken span"), `scaleX(${s.anteil})`);
  });
  return liste;
}
