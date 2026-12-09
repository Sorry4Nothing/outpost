// Beispielartikel für Cevi-Wiki und Wikipedia (Simulation) und die gemeinsamen Typen.
// Die echten Artikel holt kiwix-echt.ts aus kiwix-serve und zerlegt sie in dieselbe Form
// (Abschnitte, Absätze aus Textstücken mit optionalem Ziel). Fremdes HTML erreicht die Oberfläche nie.

export type Buch = "wiki" | "wikipedia";

export const slug = (titel: string) =>
  titel
    .toLowerCase()
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const seiten = (...titel: string[]) => titel.map((t) => ({ id: slug(t), titel: t }));

type Kategorie = { id: string; titel: string; bereich: string; eltern?: string; seiten: { id: string; titel: string }[] };

const kategorie = (bereich: string, titel: string, namen: string[], eltern?: string): Kategorie => ({
  id: `${slug(bereich)}-${slug(titel)}`,
  titel,
  bereich,
  eltern: eltern && `${slug(bereich)}-${slug(eltern)}`,
  seiten: seiten(...namen),
});

const BEREICHE = ["Cevi-Wissen", "Ideensammlung", "Jugend+Sport", "Cevi Schweiz"];

const KATEGORIEN = [
  kategorie("Cevi-Wissen", "Pioniertechnik", ["Blache", "Feuern", "Feuerstelle", "Feuertechnik für die ganze Gruppe", "Lap-coiling", "Pflocksack", "Regal", "Sauna", "Seilkunde", "Waschstelle", "Zeltbautechnik"]),
  kategorie("Cevi-Wissen", "Knoten", ["Knotenkunde", "Maurerknoten", "Mastwurf", "Samariterknoten"], "Pioniertechnik"),
  kategorie("Cevi-Wissen", "Blachenzelt", [], "Pioniertechnik"),
  kategorie("Cevi-Wissen", "Orientierung", ["Azimut", "Kartenkunde", "Kompass", "Koordinaten"]),
  kategorie("Cevi-Wissen", "Erste Hilfe", ["Apotheke", "Samariterkurs"]),
  kategorie("Cevi-Wissen", "Kochen", ["Feuerküche", "Mengen planen", "Schlangenbrot"]),
  kategorie("Cevi-Wissen", "Cevi-Kunde", ["Dreieckszeichen", "Geschichte", "Cevi-Lied"]),
  kategorie("Cevi-Wissen", "Übermitteln", ["Funk", "Morsen"]),
  kategorie("Cevi-Wissen", "Didaktik", ["Gruppen leiten", "Spiele erklären"]),
  kategorie("Ideensammlung", "Spiele", ["Geländespiel", "Fahnenklau"]),
  kategorie("Jugend+Sport", "Lagersport", ["Programmplanung"]),
  kategorie("Cevi Schweiz", "Verband", ["Regionen"]),
];

const kurz = ({ id, titel, seiten: s }: Kategorie) => ({ id, titel, anzahl: s.length });
// Leere Kategorien werden ausgeblendet
const voll = (k: Kategorie) => k.seiten.length > 0;

export function wikiUebersicht() {
  return {
    stand: "Beispieldaten statt wiki.cevi.ch",
    lizenz: "Beispieltexte, nicht aus dem Cevi-Wiki.",
    artikel: KATEGORIEN.reduce((n, k) => n + k.seiten.length, 0),
    bereiche: BEREICHE.map((titel) => ({
      id: slug(titel),
      titel,
      kategorien: KATEGORIEN.filter((k) => k.bereich === titel && !k.eltern && voll(k)).map(kurz),
    })),
  };
}

export function wikiKategorie(id: string) {
  const k = KATEGORIEN.find((x) => x.id === id && voll(x));
  if (!k) return null;
  return {
    id: k.id,
    titel: k.titel,
    bereich: { id: slug(k.bereich), titel: k.bereich },
    unter: KATEGORIEN.filter((x) => x.eltern === k.id && voll(x)).map(kurz),
    seiten: k.seiten,
  };
}

export const WIKIPEDIA = {
  stand: "Beispieldaten statt der deutschen Wikipedia",
  lizenz: "Beispieltexte, nicht aus Wikipedia.",
  themen: [
    { id: "pflanzen", titel: "Pflanzen", text: "Bäume, Kräuter, giftig", artikel: seiten("Bärlauch", "Rotbuche", "Brennnessel") },
    { id: "pilze", titel: "Pilze", text: "essbar oder giftig", artikel: seiten("Fliegenpilz", "Steinpilz") },
    { id: "tiere", titel: "Tiere und Spuren", text: "Fährten, Vögel, Insekten", artikel: seiten("Reh", "Rotfuchs", "Fährte") },
    { id: "wetter", titel: "Wetter", text: "Wolken, Gewitter", artikel: seiten("Kumulonimbus", "Gewitter") },
    { id: "sterne", titel: "Sterne", text: "Sternbilder, Planeten", artikel: seiten("Grosser Wagen", "Polarstern") },
  ],
};

export type Stueck = { text: string; ziel?: string };
export type Abschnitt = { titel: string | null; ebene: number; absaetze: Stueck[][] };

const abschnitt = (titel: string | null, ebene: number, ...absaetze: Stueck[][]): Abschnitt => ({ titel, ebene, absaetze });
const text = (t: string): Stueck[] => [{ text: t }];

export type Artikel = {
  id: string;
  titel: string;
  pfad: string[];
  // Woher man kommt: Kategorie oder Thema
  zurueck: string;
  abschnitte: Abschnitt[];
  schritte: string[];
  bild: boolean;
  fakten: { name: string; wert: string }[];
  verwandt: { titel: string; ziel: string }[];
  // Herkunft und Lizenz, für die Fusszeile
  quelle: string;
};

function wikiArtikel(id: string): Artikel | null {
  const k = KATEGORIEN.find((x) => x.seiten.some((s) => s.id === id));
  if (!k) return null;
  const { titel } = k.seiten.find((s) => s.id === id)!;
  const eltern = KATEGORIEN.find((x) => x.id === k.eltern);
  const knoten = id === "maurerknoten";
  const beispiel = text("Beispielartikel. Hier steht später der Originaltext aus dem Cevi-Wiki.");
  return {
    id,
    titel,
    pfad: [k.bereich, ...(eltern ? [eltern.titel] : []), k.titel],
    zurueck: `/wissen/wiki/kategorie/${k.id}`,
    abschnitte: knoten
      ? [abschnitt(null, 2, beispiel), abschnitt("Anwendungsbeispiele", 2, text("Beispieltext."))]
      : [abschnitt(null, 2, beispiel)],
    schritte: knoten ? ["Beispielschritt eins", "Beispielschritt zwei", "Beispielschritt drei", "Beispielschritt vier"] : [],
    bild: knoten,
    fakten: knoten ? ["Anwendung", "Material", "Vorteile", "Nachteile"].map((name) => ({ name, wert: "Beispielangabe" })) : [],
    verwandt: k.seiten
      .filter((s) => s.id !== id)
      .slice(0, 2)
      .map((s) => ({ titel: s.titel, ziel: `/wissen/wiki/artikel/${s.id}` })),
    quelle: "Beispielartikel, nicht aus dem Cevi-Wiki",
  };
}

function wikipediaArtikel(id: string): Artikel | null {
  const thema = WIKIPEDIA.themen.find((t) => t.artikel.some((a) => a.id === id));
  if (!thema) return null;
  const { titel } = thema.artikel.find((a) => a.id === id)!;
  const andere = thema.artikel.find((a) => a.id !== id)!;
  const verlinkt: Stueck[] = [
    { text: "Beispieltext. Verlinkte Begriffe wie " },
    { text: andere.titel, ziel: `/wissen/wikipedia/artikel/${andere.id}` },
    { text: " öffnen den nächsten Artikel, ebenfalls ohne Internet." },
  ];
  const beispiel = text("Beispieltext. Hier steht später der Abschnitt aus Wikipedia.");
  return {
    id,
    titel,
    pfad: ["Wikipedia", thema.titel],
    zurueck: "/wissen/wikipedia",
    abschnitte: [
      abschnitt(null, 2, text("Beispielartikel. Text, Links und Bilder kommen später unverändert aus dem Offline-Paket.")),
      abschnitt("Merkmale", 2, verlinkt),
      abschnitt("Verwechslung", 3, beispiel),
      abschnitt("Vorkommen", 2, beispiel),
      abschnitt("Wissenswertes", 2, beispiel),
      abschnitt("Literatur", 2, beispiel),
    ],
    schritte: [],
    bild: true,
    fakten: ["Klasse", "Ordnung", "Familie", "Gattung"].map((name) => ({ name, wert: "Beispielangabe" })),
    verwandt: [],
    quelle: "Beispielartikel · später Text aus Wikipedia, Lizenz CC BY-SA 4.0, Autorinnen und Autoren in der Versionsgeschichte",
  };
}

export const artikel = (buch: Buch, id: string) => (buch === "wiki" ? wikiArtikel(id) : wikipediaArtikel(id));

// Alles, was die Suche durchgeht
export const wikiSeiten = () => KATEGORIEN.flatMap((k) => k.seiten.map((s) => ({ ...s, text: k.titel })));
export const wikipediaSeiten = () => WIKIPEDIA.themen.flatMap((t) => t.artikel.map((a) => ({ ...a, text: t.titel })));
