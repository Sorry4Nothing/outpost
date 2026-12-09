// Seitenweise statt rollen: für alles, was länger werden kann als der Bildschirm.
// Der Inhalt bleibt ganz im Dokument. Tastatur und Screenreader erreichen alles, der Browser blättert dann selbst mit.
import { hereinschieben } from "./bewegung.js";
import { el, symbol } from "./dom.js";

// Platz für den Fokusrahmen oben und unten (basis.css, .blatt)
const RAND = 6;
// Was nicht in der Mitte durchgeschnitten werden soll; dazu kommt jede Textzeile
const GANZ = "button, a[href], img, svg, input, select, li, tr, label, progress, .band, .ganz";

// Wo die Seite endet, die bei «von» beginnt. stuecke: { von, bis } entlang der Blätterrichtung, platz: eine Seite.
// Angeschnittenes kommt ganz auf die nächste Seite; was länger als eine Seite ist, wird geteilt.
function schnitt(stuecke, von, platz) {
  let bis = von + platz;
  for (let s; (s = stuecke.find((t) => t.von > von + 1 && t.von < bis - 1 && t.bis > bis + 1)); ) bis = s.von;
  return bis;
}

// Wo die Seiten beginnen; ende: die Länge von allem
export function seitenstarts(stuecke, platz, ende) {
  const starts = [0];
  let von = 0;
  while (platz > 1 && von + platz < ende - 1) starts.push((von = schnitt(stuecke, von, platz)));
  return starts;
}

// Gibt ein Element mit dem Inhalt und, falls er nicht passt, zwei Knöpfen zurück.
// folgen: Wer auf der letzten Seite steht, bleibt dort, auch wenn Neues dazukommt (Verlauf der KI).
// waagrecht: eine Reihe, die seitlich geblättert wird (Lagertage).
export function blaettern(inhalt, { folgen = false, waagrecht = false } = {}) {
  const [anfang, kante, mass, rollmass, stelle] = waagrecht
    ? ["left", "right", "width", "clientWidth", "scrollLeft"]
    : ["top", "bottom", "height", "clientHeight", "scrollTop"];
  const leer = (klasse) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", klasse);
    svg.setAttribute("aria-hidden", "true");
    // Als Attribute: In CSS würde die Grösse alles übersteuern, was später gesetzt wird
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    return svg;
  };
  // «rest» lässt auch die letzte Seite oben beginnen; «luecke» kürzt das Blatt, damit unten nichts halb dasteht
  const rest = leer("blatt-rest");
  const luecke = leer("blatt-luecke");
  const laenge = waagrecht ? "width" : "height";
  if (waagrecht) rest.setAttribute("height", "1");
  const blatt = el("div", { class: "blatt" }, inhalt, rest);
  const stand = el("span", { class: "zahl blaettern-stand", role: "status" });
  const taste = (name, klasse, richtung) =>
    el(
      "button",
      { type: "button", class: `knopf blaettern-knopf ${klasse}`, "aria-label": name, onclick: () => weiter(richtung) },
      symbol("zurueck"),
    );
  const zurueck = taste("Zurückblättern", "blaettern-zurueck", -1);
  const vor = taste("Weiterblättern", "blaettern-vor", 1);
  const leiste = el("div", { class: "blaettern-leiste", hidden: true }, zurueck, stand, vor);
  const knoten = el("div", { class: waagrecht ? "blaettern blaettern-quer" : "blaettern" }, blatt, luecke, leiste);
  let warAmEnde = folgen;
  let gekuerzt = 0;

  const platz = () => blatt[rollmass] + gekuerzt - 2 * RAND;
  const kuerzen = (um) => {
    gekuerzt = Math.round(um);
    luecke.setAttribute(laenge, String(gekuerzt));
  };
  const lage = (rechteck) => {
    const null_ = blatt.getBoundingClientRect()[anfang] - blatt[stelle] + RAND;
    return { von: rechteck[anfang] - null_, bis: rechteck[kante] - null_ };
  };
  const ende = () => lage(inhalt.getBoundingClientRect()).bis;

  function stuecke() {
    const rechtecke = [...inhalt.querySelectorAll(GANZ)].map((e) => e.getBoundingClientRect());
    const texte = document.createTreeWalker(inhalt, NodeFilter.SHOW_TEXT);
    const bereich = document.createRange();
    while (texte.nextNode()) {
      bereich.selectNodeContents(texte.currentNode);
      rechtecke.push(...bereich.getClientRects());
    }
    return rechtecke.filter((r) => r[mass] > 1).map(lage);
  }
  const starts = () => seitenstarts(stuecke(), platz(), ende());

  // Die Seite, die gerade zu sehen ist
  const seite = (alle) => Math.max(0, alle.findLastIndex((s) => s <= blatt[stelle] + 2));
  const gehe = (wohin) => {
    blatt[stelle] = wohin;
    zeigen();
  };

  function weiter(richtung) {
    const alle = starts();
    const jetzt = blatt[stelle];
    const ziel = richtung > 0 ? alle.find((s) => s > jetzt + 2) : alle.findLast((s) => s < jetzt - 2);
    if (ziel === undefined) return;
    gehe(ziel);
    // Das Blatt bewegt sich, nicht der Inhalt darin: So stören sich Bewegung und Messen nicht
    hereinschieben(blatt, waagrecht ? richtung * 32 : 0, waagrecht ? 0 : richtung * 32);
  }

  function zeigen() {
    if (!blatt[rollmass]) return;
    const teile = stuecke();
    const alle = seitenstarts(teile, platz(), ende());
    const von = blatt[stelle];
    const weiterGehts = !leiste.hidden && von + platz() < ende() - 1;
    let um = 0;
    if (weiterGehts) {
      const bis = schnitt(teile, von, platz());
      // Auch im Rand für den Fokusrahmen soll vom Nächsten nichts zu sehen sein
      const unten = Math.max(von, ...teile.filter((t) => t.bis <= bis + 1).map((t) => t.bis));
      um = platz() - (Math.max(unten, bis - RAND) - von);
    }
    kuerzen(um);
    const n = seite(alle);
    stand.textContent = `${n + 1} / ${alle.length}`;
    // aria-disabled statt disabled: Der Fokus bleibt auf dem Knopf
    zurueck.setAttribute("aria-disabled", String(n === 0));
    vor.setAttribute("aria-disabled", String(n === alle.length - 1));
    // Ohne Knöpfe ist noch nicht gemessen, wie weit es geht
    if (!leiste.hidden) warAmEnde = folgen && n === alle.length - 1;
  }

  // Nach jeder Änderung der Grösse: Braucht es Knöpfe, und wie weit lässt sich blättern?
  function messen() {
    if (!blatt.isConnected || !blatt[rollmass]) return;
    // Ohne Knöpfe steht der ganze Platz zur Verfügung
    const ganz = knoten[rollmass] - 2 * RAND;
    const noetig = ende() > (leiste.hidden ? platz() : ganz) + 1;
    if (leiste.hidden === noetig) leiste.hidden = !noetig;
    rest.setAttribute(laenge, noetig ? String(Math.max(0, platz())) : "0");
    if (!noetig) blatt[stelle] = 0;
    else if (warAmEnde) blatt[stelle] = starts().at(-1);
    zeigen();
  }

  let geplant = false;
  const beobachter = new ResizeObserver(() => {
    if (geplant) return;
    geplant = true;
    requestAnimationFrame(() => {
      geplant = false;
      messen();
    });
  });
  beobachter.observe(blatt);
  beobachter.observe(inhalt);
  blatt.addEventListener("scroll", zeigen, { passive: true });
  // Mit der Tastatur: Der Browser rollt nur ungefähr hin, wir gehen auf die ganze Seite mit dem Ziel
  blatt.addEventListener("focusin", ({ target }) =>
    requestAnimationFrame(() => {
      if (leiste.hidden || !target.isConnected) return;
      const { von, bis } = lage(target.getBoundingClientRect());
      if (bis - von <= platz()) gehe(starts().findLast((s) => s <= von + 2) ?? 0);
    }),
  );

  knoten.zumAnfang = () => {
    warAmEnde = false;
    gehe(0);
  };
  knoten.zumEnde = () => {
    warAmEnde = folgen;
    messen();
    if (blatt[rollmass]) gehe(starts().at(-1));
  };
  // Auf die Seite, auf der das Element steht
  knoten.zu = (ziel) => {
    warAmEnde = false;
    gehe(starts().findLast((s) => s <= lage(ziel.getBoundingClientRect()).von + 2) ?? 0);
  };
  knoten.amEnde = () => seite(starts()) === starts().length - 1;
  return knoten;
}
