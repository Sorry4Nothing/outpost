// Erfundene Medikamente und Beispielpersonen. Nichts davon ist echt, es stehen bewusst keine Mengenangaben da.
// Die echten Medikamente liegen in der Datenbank des Imports (medikamente-db.ts); diese hier gelten nur in der Simulation.
import { BLAETTER, REZEPTFREI_ERLAUBT } from "../notfall/daten.ts";
import type { MedAbschnitt, MedQuelle } from "./medikamente-db.ts";

const original = "Beispieltext. Hier steht später der unveränderte Originaltext von Swissmedic.";

// Langer, erfundener Text im Aufbau der echten Dokumente: Absätze, Zwischenüberschriften, Aufzählungen, eine Tabelle.
// Er deckt den Fall ab, dass ein Abschnitt viele Bildschirmseiten füllt (scripts/bildschirme.mjs).
const SAETZE = [
  "Dieser Satz ist erfunden und sagt nichts über ein echtes Medikament.",
  "Er steht hier nur, damit der Abschnitt so lang wird wie in einer echten Packungsbeilage.",
  "Lies den Beispieltext bis zum Ende, bevor du etwas tust.",
  "Die Angabe gilt für Musterstoff A und hat ausserhalb der Simulation keine Bedeutung.",
];
const absatz = (i: number) => [0, 1, 2].map((k) => SAETZE[(i + k) % 4]).join(" ");
const lang = (blocks: number) =>
  Array.from({ length: blocks }, (_, j) =>
    [`Zwischentitel ${j + 1}`, absatz(j), absatz(j + 1), ...[1, 2, 3].map((k) => `• Beispielpunkt ${k}, erfunden`)].join("\n"),
  ).join("\n");
const TABELLE = [
  "Stufe | Beispielwert | Beispielmenge",
  "Stufe A | 10 bis 19 | eine Muster-Menge",
  "Stufe B | 20 bis 29 | zwei Muster-Mengen",
  "Stufe C | ab 30 | drei Muster-Mengen",
].join("\n");

const langeAbschnitte = (name: string, fach: boolean): MedAbschnitt[] =>
  (fach
    ? [
        ["Zusammensetzung", lang(1)],
        ["Indikationen/Anwendungsmöglichkeiten", lang(1)],
        ["Dosierung/Anwendung", ["Übliche Dosierung", absatz(0), TABELLE, lang(3)].join("\n")],
        ["Kontraindikationen", lang(3)],
        ["Warnhinweise und Vorsichtsmassnahmen", lang(24)],
        ["Interaktionen", lang(8)],
        ["Unerwünschte Wirkungen", lang(10)],
        ["Überdosierung", lang(3)],
        ["Eigenschaften/Wirkungen", lang(4)],
        ["Pharmakokinetik", lang(6)],
        ["Packungen", "Packung mit 20 Muster-Tabletten. (D)"],
        ["Zulassungsnummer", "00000 (Muster)"],
        ["Zulassungsinhaberin", "Muster AG, Beispielstadt"],
        ["Stand der Information", "Beispiel"],
      ]
    : [
        [`Was ist ${name} und wann wird es angewendet?`, lang(1)],
        [`Wann darf ${name} nicht angewendet werden?`, `${name} darf in den folgenden Fällen nicht eingenommen werden:\n${lang(3)}`],
        [`Wann ist bei der Einnahme von ${name} Vorsicht geboten?`, lang(22)],
        [`Darf ${name} während einer Schwangerschaft oder in der Stillzeit eingenommen werden?`, lang(3)],
        [`Wie verwenden Sie ${name}?`, ["Dosierung", absatz(0), TABELLE, "Art der Anwendung", absatz(2), "Dauer der Behandlung", absatz(3)].join("\n")],
        [`Welche Nebenwirkungen kann ${name} haben?`, lang(9)],
        ["Was ist ferner zu beachten?", lang(2)],
        [`Was ist in ${name} enthalten?`, "Wirkstoffe\nMusterstoff A, 500 mg\nHilfsstoffe\nMuster-Füllstoff"],
        ["Zulassungsnummer", "00000 (Muster)"],
        [`Wo erhalten Sie ${name}? Welche Packungen sind erhältlich?`, "In Apotheken. Packung mit 20 Muster-Tabletten."],
        ["Zulassungsinhaberin", "Muster AG, Beispielstadt"],
      ]
  ).map(([titel, text]) => ({ titel, text, warnung: !fach && /nicht angewendet/.test(titel) }));

const medikament = (id: string, name: string, wirkstoff: string, ausfuehrlich = false) => ({
  id,
  name,
  wirkstoff,
  abgabe: "rezeptfrei",
  stand: "Beispieldaten, kein echtes Medikament",
  abschnitte: ausfuehrlich
    ? langeAbschnitte(name, false)
    : ["Wofür", "Dosierung", "Wann nicht", "Wechselwirkungen", "Nebenwirkungen", "Vorsicht"].map((titel) => ({
        titel,
        text: original,
        warnung: titel === "Wann nicht",
      })),
  fachtext: ausfuehrlich
    ? langeAbschnitte(name, true)
    : [
        "Zusammensetzung",
        "Indikationen",
        "Dosierung und Anwendung",
        "Kontraindikationen",
        "Warnhinweise",
        "Interaktionen",
        "Unerwünschte Wirkungen",
        "Überdosierung",
      ].map((titel) => ({ titel, text: original, warnung: false })),
});

export const MEDIKAMENTE = [
  medikament("beispiramol", "Beispiramol 500 mg Tabletten", "Musterstoff A", true),
  medikament("mustergel", "Mustergel", "Musterstoff B"),
  medikament("probesalz", "Probesalz Beutel", "Muster-Elektrolyte"),
  medikament("testasan", "Testasan Nasenspray", "Musterstoff C"),
];

// Nur ohne Cevi OS (Simulation): Wo keine Datenbank liegt, gelten diese Beispiele
export const BEISPIEL: MedQuelle = {
  liste: () => MEDIKAMENTE.map((m) => ({ id: m.id, name: m.name, wirkstoff: m.wirkstoff, such: `${m.name} ${m.wirkstoff}`.toLowerCase() })),
  finden: (id) => MEDIKAMENTE.find((m) => m.id === id) ?? null,
};

// Dieselben Personen wie beim Notfallblatt. Herausgegeben wird nur, was für eine Abgabe nötig ist.
export const TEILNEHMENDE = BLAETTER.map((b) => ({
  id: b.id,
  name: b.name,
  gruppe: b.gruppe,
  rezeptfrei: b.rezeptfrei === REZEPTFREI_ERLAUBT,
  allergien:
    b.allergien
      .filter((a) => a.angabe)
      .map((a) => `${a.art}: ${a.angabe}`)
      .join("; ") || "Keine eingetragen",
}));

export type Abgabe = {
  id: string;
  teilnehmer: string;
  name: string;
  medikament: string;
  medikamentName: string;
  menge: string;
  grund: string;
  zeit: string;
  von: string;
};

export function beispielAbgaben(): Abgabe[] {
  const abgabe = (nr: number, t: number, m: number, menge: string, grund: string, vorStunden: number, von: string) => ({
    id: `a${nr}`,
    teilnehmer: TEILNEHMENDE[t].id,
    name: TEILNEHMENDE[t].name,
    medikament: MEDIKAMENTE[m].id,
    medikamentName: MEDIKAMENTE[m].name,
    menge,
    grund,
    zeit: new Date(Date.now() - vorStunden * 3_600_000).toISOString(),
    von,
  });
  return [
    abgabe(1, 0, 0, "1 Tablette", "Kopfschmerzen", 1, "Specht"),
    abgabe(2, 1, 2, "1 Beutel", "Durchfall", 9, "Specht"),
    abgabe(3, 2, 1, "wenig", "Mückenstiche", 21, "Fuchs"),
    abgabe(4, 0, 0, "1 Tablette", "Fieber", 35, "Specht"),
  ];
}

// «18:14» als Zeitpunkt. Liegt er mehr als 12 Stunden voraus, war gestern gemeint; sonst gibt es keine Zukunft.
export function zeitpunkt(uhrzeit: string, jetzt = new Date()): Date | null {
  const [stunde, minute] = uhrzeit.split(":").map(Number);
  const zeit = new Date(jetzt);
  zeit.setHours(stunde, minute, 0, 0);
  const voraus = zeit.getTime() - jetzt.getTime();
  if (voraus > 12 * 3_600_000) zeit.setDate(zeit.getDate() - 1);
  else if (voraus > 5 * 60_000) return null;
  return zeit;
}
