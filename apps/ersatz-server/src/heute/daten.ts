// Beispieldaten für «Lager heute». Alle Namen sind erfunden.
// Programm im Format der eCamp-API v3 (HAL JSON), Dienste so, wie der Koffer sie aus Cevi OS mitbringt.

export type Hal = {
  _links: Record<string, { href: string } | undefined>;
  _embedded?: { user?: { displayName: string } };
  id: string;
  // Nur die Felder, die der Koffer liest
  [feld: string]: unknown;
};
export type Sammlung = { _links: { self: { href: string } }; totalItems: number; _embedded: { items: Hal[] } };

function hal(typ: string, id: string, felder: Record<string, unknown>, links: Record<string, string> = {}): Hal {
  const _links: Hal["_links"] = { self: { href: `/api/${typ}/${id}` } };
  for (const [name, href] of Object.entries(links)) _links[name] = { href: `/api/${href}` };
  return { _links, id, ...felder };
}
const sammlung = (typ: string, items: Hal[]): Sammlung => ({
  _links: { self: { href: `/api/${typ}` } },
  totalItems: items.length,
  _embedded: { items },
});

// eCamp schreibt die Ortszeit des Lagers als +00:00
const zeitpunkt = (datum: string, zeit: string) => `${datum}T${zeit}:00+00:00`;
const DATEN = Array.from({ length: 10 }, (_, i) => `2027-07-${String(i + 3).padStart(2, "0")}`);

// Die Simulation steht am dritten Lagertag, passend zu LAGER.tag
export const HEUTE = DATEN[2];

const KATEGORIEN = [
  ["es", "ES", "Essen", "#6C8C5A"],
  ["ls", "LS", "Lagersport", "#4F7FB8"],
  ["la", "LA", "Lageraktivität", "#C98A2E"],
  ["lp", "LP", "Lagerprogramm", "#9A7BB5"],
];

type Aktivitaet = {
  titel: string;
  kategorie: string;
  ort: string;
  // [Tag ab 1, von, bis]
  zeiten: [number, string, string][];
  verantwortlich?: string[];
  fortschritt?: "geplant" | "bereit";
  ziele?: string;
  ablauf?: [string, string, string][];
  sicherheit?: string;
  material?: [number | null, string | null, string][];
};

const taeglich = (von: string, bis: string, ohne: number): [number, string, string][] =>
  DATEN.map((_, i): [number, string, string] => [i + 1, von, bis]).filter(([tag]) => tag !== ohne);

const AKTIVITAETEN: Record<string, Aktivitaet> = {
  morgenessen: { titel: "Morgenessen", kategorie: "es", ort: "Lagerhaus", zeiten: taeglich("08:00", "09:00", 1) },
  mittagessen: { titel: "Mittagessen", kategorie: "es", ort: "Lagerhaus", zeiten: taeglich("12:00", "13:00", 10) },
  abendessen: { titel: "Abendessen", kategorie: "es", ort: "Lagerhaus", zeiten: taeglich("18:30", "19:30", 10) },
  ankommen: { titel: "Zelte beziehen", kategorie: "lp", ort: "Lagerplatz", zeiten: [[1, "14:00", "17:00"]] },
  lagerbauten: { titel: "Lagerbauten", kategorie: "la", ort: "Lagerplatz", zeiten: [[2, "09:30", "17:30"]] },
  postenlauf: {
    titel: "Postenlauf Gruppen A–D",
    kategorie: "ls",
    ort: "Wald oberhalb Lagerplatz",
    zeiten: [[3, "09:30", "11:45"]],
    verantwortlich: ["luchs", "fuchs"],
    fortschritt: "geplant",
    ziele: "<p>Die Gruppen finden mit Karte und Kompass sechs Posten.</p><p>Jede Person führt einmal.</p>",
    ablauf: [
      ["09:30", "<p>Einstieg, Gruppen bilden</p>", "Luchs"],
      ["09:45", "<p>Posten 1–6 im Wald</p>", "alle"],
      ["11:15", "<p>Auswertung beim Lagerplatz</p>", "Fuchs"],
    ],
    sicherheit: "<p>Die Gruppen bleiben zusammen. Treffpunkt bei Gewitter ist das Lagerhaus.</p>",
    material: [[6, null, "Postenblätter"], [null, null, "Kompass"], [null, null, "Seil 20 m"], [null, null, "Erste-Hilfe-Tasche"]],
  },
  bachstauen: {
    titel: "Bachstauen",
    kategorie: "ls",
    ort: "Bach beim Lagerplatz",
    zeiten: [[3, "14:00", "17:00"]],
    verantwortlich: ["luchs"],
    fortschritt: "bereit",
    ziele: "<p>Gemeinsam einen Damm bauen, der eine Viertelstunde hält.</p>",
    sicherheit: "<p>Niemand geht allein ins Wasser. Vor dem Abbauen verlassen alle das Bachbett.</p>",
    material: [[4, null, "Schaufeln"], [null, null, "Ersatzkleider"]],
  },
  lagerfeuer: {
    titel: "Lagerfeuer",
    kategorie: "la",
    ort: "Feuerstelle",
    zeiten: [[3, "20:00", "21:30"], [9, "20:00", "22:00"]],
    verantwortlich: ["fuchs"],
  },
  gelaendespiel: { titel: "Geländespiel", kategorie: "ls", ort: "Waldrand", zeiten: [[4, "14:00", "17:00"], [7, "14:00", "17:00"]] },
  wanderung: { titel: "Tageswanderung", kategorie: "ls", ort: "Ab Lagerplatz", zeiten: [[5, "09:15", "16:30"]] },
  abbau: { titel: "Abbau und Heimreise", kategorie: "lp", ort: "Lagerplatz", zeiten: [[10, "09:30", "15:00"]] },
};

const LEUTE = { dachs: "Dachs", fuchs: "Fuchs", specht: "Specht", luchs: "Luchs", biber: "Biber" };
const TAGESVERANTWORTLICH = ["fuchs", "specht", "luchs", "dachs", "biber", "fuchs", "specht", "luchs", "dachs", "fuchs"];

function programm() {
  const eintraege: Hal[] = [];
  const aktivitaeten: Hal[] = [];
  const zustaendig: Hal[] = [];
  const bausteine: Hal[] = [];
  const material: Hal[] = [];
  for (const [id, a] of Object.entries(AKTIVITAETEN)) {
    const root = `cn-${id}`;
    const links: Record<string, string> = { category: `categories/${a.kategorie}`, rootContentNode: `content_nodes/${root}` };
    if (a.fortschritt) links.progressLabel = `activity_progress_labels/${a.fortschritt}`;
    aktivitaeten.push(hal("activities", id, { title: a.titel, location: a.ort }, links));
    for (const [tag, von, bis] of a.zeiten) {
      eintraege.push(
        hal(
          "schedule_entries",
          `se-${tag}-${id}-${von.replace(":", "")}`,
          { start: zeitpunkt(DATEN[tag - 1], von), end: zeitpunkt(DATEN[tag - 1], bis) },
          { activity: `activities/${id}`, day: `days/d${tag}`, period: "periods/p1" },
        ),
      );
    }
    for (const wer of a.verantwortlich ?? []) {
      const links = { activity: `activities/${id}`, campCollaboration: `camp_collaborations/${wer}` };
      zustaendig.push(hal("activity_responsibles", `${id}-${wer}`, {}, links));
    }
    bausteine.push(hal("content_nodes", root, { contentTypeName: "ColumnLayout", position: 0 }));
    const baustein = (art: string, position: number, data: unknown) => {
      const links = { root: `content_nodes/${root}`, parent: `content_nodes/${root}` };
      bausteine.push(hal("content_nodes", `${root}-${art}`, { contentTypeName: art, position, data }, links));
    };
    if (a.ziele) baustein("LearningObjectives", 0, { html: a.ziele });
    if (a.ablauf) {
      const sections = a.ablauf.map(([column1, column2Html, column3], position) => [
        `s${position}`,
        { column1, column2Html, column3, position },
      ]);
      baustein("Storyboard", 1, { sections: Object.fromEntries(sections) });
    }
    if (a.sicherheit) baustein("SafetyConsiderations", 2, { html: a.sicherheit });
    if (a.material) {
      baustein("Material", 3, null);
      a.material.forEach(([quantity, unit, article], i) => {
        const links = { materialNode: `content_nodes/${root}-Material` };
        material.push(hal("material_items", `${id}-${i}`, { quantity, unit, article }, links));
      });
    }
  }
  return {
    periods: sammlung("periods", [hal("periods", "p1", { description: "Lager", start: DATEN[0], end: DATEN.at(-1) })]),
    days: sammlung(
      "days",
      DATEN.map((d, i) =>
        hal("days", `d${i + 1}`, { number: i + 1, dayOffset: i, start: zeitpunkt(d, "00:00") }, { period: "periods/p1" }),
      ),
    ),
    day_responsibles: sammlung(
      "day_responsibles",
      TAGESVERANTWORTLICH.map((wer, i) =>
        hal("day_responsibles", `dr${i + 1}`, {}, { day: `days/d${i + 1}`, campCollaboration: `camp_collaborations/${wer}` }),
      ),
    ),
    schedule_entries: sammlung("schedule_entries", eintraege),
    activities: sammlung("activities", aktivitaeten),
    categories: sammlung(
      "categories",
      KATEGORIEN.map(([id, short, name, color]) => hal("categories", id, { short, name, color })),
    ),
    camp_collaborations: sammlung(
      "camp_collaborations",
      Object.entries(LEUTE).map(([id, displayName]) => ({
        ...hal("camp_collaborations", id, {}),
        _embedded: { user: { displayName } },
      })),
    ),
    activity_responsibles: sammlung("activity_responsibles", zustaendig),
    activity_progress_labels: sammlung(
      "activity_progress_labels",
      ["geplant", "bereit"].map((title) => hal("activity_progress_labels", title, { title })),
    ),
    content_nodes: sammlung("content_nodes", bausteine),
    material_items: sammlung("material_items", material),
  };
}

export const ECAMP = programm();
export type Ecamp = typeof ECAMP;

// Cevi OS: Dienste je Lagertag. «Aktualisieren» fasst sie nicht an.
export const DIENSTE = Object.fromEntries(
  DATEN.map((datum) => [
    datum,
    [
      { name: "Küche Mittag", personen: "Fuchs, Biber" },
      { name: "Abwasch Abend", personen: "Gruppe C" },
      { name: "Nachtwache", personen: "Luchs, Specht" },
      { name: "Sanität", personen: "Specht" },
    ],
  ]),
);
