// Beispieldaten der Einstellungen. Alles ist erfunden.

export const AP = { ssid: "Outpost", passwort: "lager-waldegg-27", geraete: 7 };

// Konten aus Cevi OS, die nicht im Lager sind: nur mit Internet auffindbar, ohne Rechte am Koffer
export const KONTEN = [
  { id: "kondor", name: "Konrad Muster «Kondor»", angabe: "Cevi Beispieldorf", rolle: "mitglied" as const },
  { id: "otter", name: "Olivia Muster «Otter»", angabe: "Cevi Beispieldorf", rolle: "mitglied" as const },
];

// Wer am Anfang schon einen Fingerabdruck hat
export const MIT_FINGER = ["dachs", "fuchs", "luchs"];

// Abgleich relativ zu heute, damit «gestern» auch gestern bleibt
const vor = (tage: number, stunde: number, minute: number) => {
  const d = new Date();
  d.setDate(d.getDate() - tage);
  d.setHours(stunde, minute, 0, 0);
  return d.toISOString();
};

export const handys = () => [
  { person: "Fuchs", system: "Android", abgleich: new Date(Date.now() - 12 * 60_000).toISOString(), offen: false },
  { person: "Luchs", system: "iPhone", abgleich: new Date(Date.now() - 34 * 60_000).toISOString(), offen: false },
  { person: "Specht", system: "Android", abgleich: vor(1, 22, 15), offen: true },
  { person: "Biber", system: "iPhone", abgleich: vor(4, 8, 30), offen: true },
];

// Was neben dem Namen aus dem Status zum geladenen Lager bekannt ist
export const UEBERGABE = {
  von: "2027-07-03",
  bis: "2027-07-12",
  geholt: "2027-07-01T19:40:00+02:00",
  geholtVon: "Fuchs",
  aenderungen: 1284,
};

export const SYSTEM = {
  version: "Outpost 0.1 · Debian 13",
  speicherFreiGb: 412,
  speicherGb: 1000,
  inhalte: [
    { name: "Wikipedia", stand: "November 2026" },
    { name: "Karten", stand: "Oktober 2026" },
    { name: "Medikamente", stand: "Juni 2027" },
  ],
};
