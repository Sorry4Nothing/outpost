// Erfundene Medikamente und Beispielpersonen. Nichts davon ist echt, es stehen bewusst keine Mengenangaben da.
// Die echten Medikamente liegen in der Datenbank des Imports (medikamente-db.ts); diese hier gelten nur in der Simulation.
import { BLAETTER, REZEPTFREI_ERLAUBT } from "../notfall/daten.ts";
import type { MedQuelle } from "./medikamente-db.ts";

const original = "Beispieltext. Hier steht später der unveränderte Originaltext von Swissmedic.";

const medikament = (id: string, name: string, wirkstoff: string) => ({
  id,
  name,
  wirkstoff,
  abgabe: "rezeptfrei",
  stand: "Beispieldaten, kein echtes Medikament",
  abschnitte: ["Wofür", "Dosierung", "Wann nicht", "Wechselwirkungen", "Nebenwirkungen", "Vorsicht"].map((titel) => ({
    titel,
    text: original,
    warnung: titel === "Wann nicht",
  })),
  fachtext: [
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
  medikament("beispiramol", "Beispiramol 500 mg Tabletten", "Musterstoff A"),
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
