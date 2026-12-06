// Erfundene Medikamente und Beispielpersonen. Nichts davon ist echt, es stehen bewusst keine Mengenangaben da.
// Anschlussstelle für Swissmedic AIPS: MEDIKAMENTE durch den Import mit denselben Feldern ersetzen.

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

// Der Auszug aus dem Gesundheitsblatt: nur, was für eine Abgabe nötig ist
export const TEILNEHMENDE = [
  { id: "t1", name: "Mila Muster", gruppe: "Gruppe Adler", rezeptfrei: true, allergien: "Insektenstiche, Asthma" },
  { id: "t2", name: "Noah Beispiel", gruppe: "Gruppe Fuchs", rezeptfrei: true, allergien: "Keine eingetragen" },
  { id: "t3", name: "Emil Probe", gruppe: "Gruppe Adler", rezeptfrei: false, allergien: "Haselnüsse" },
  { id: "t4", name: "Lina Vorlage", gruppe: "Gruppe Dachs", rezeptfrei: true, allergien: "Keine eingetragen" },
];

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
