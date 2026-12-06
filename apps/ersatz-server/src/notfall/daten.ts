// Beispieldaten für den Notfall. Alles ist erfunden: Namen, Adressen, Nummern und Gesundheitsangaben.
// Die Felder folgen den Entwürfen 20 und 21; wie das Gesundheitsblatt in Cevi OS aussieht, ist noch offen.

export const NOTFALL = {
  adresse: {
    zeilen: ["Lagerhaus Waldegg", "Waldeggstrasse 12", "8000 Beispielort"],
    zufahrt: "Zufahrt über Waldweg, Tor ist offen",
    // Der Lagerplatz aus karten/daten.ts in LV95 (Test in apps/ui/test/karten.test.js)
    koordinaten: "2'693'148 / 1'201'284",
  },
  kontakte: [
    { funktion: "Lagerleitung", name: "Fuchs", telefon: "079 000 00 00" },
    { funktion: "Sicherheit", name: "Luchs", telefon: "079 000 00 01" },
  ],
};

export const REZEPTFREI_ERLAUBT = "Ohne Rücksprache erlaubt";

const ALLERGIEN = ["Insektenstiche", "Asthma", "Heuschnupfen", "Lebensmittel", "Sonstige"] as const;

type Angaben = {
  allergien?: Partial<Record<(typeof ALLERGIEN)[number], string>>;
  medikamente?: { name: string; dosis: string; aufbewahrung: string }[];
  rezeptfrei?: string;
  vorgeschichte?: string;
  arzt?: string;
  schwimmen?: string;
  bemerkungen?: string;
};

function blatt(nr: number, name: string, rufname: string | null, gruppe: string, geburtsdatum: string, alter: number, a: Angaben = {}) {
  const familie = name.split(" ").at(-1);
  const telefon = (n: number) => `079 000 0${nr - 1} ${String(n).padStart(2, "0")}`;
  return {
    id: `t${nr}`,
    name,
    rufname,
    gruppe,
    geburtsdatum,
    alter,
    allergien: ALLERGIEN.map((art) => ({ art, angabe: a.allergien?.[art] ?? null })),
    medikamente: a.medikamente ?? [],
    rezeptfrei: a.rezeptfrei ?? REZEPTFREI_ERLAUBT,
    kontakte: [
      { name: `Sandra ${familie}`, telefon: telefon(10) },
      { name: `Reto ${familie}`, telefon: telefon(11) },
    ],
    gesundheit: { vorgeschichte: a.vorgeschichte ?? null, arzt: a.arzt ?? null },
    hausarzt: { name: "Praxis am Bach", telefon: "044 000 00 00", adresse: "Bachweg 3, 8000 Beispielort" },
    schwimmen: a.schwimmen ?? "Kann schwimmen",
    adresse: "Seestrasse 4, 8000 Beispielort",
    ahv: "756.0000.0000.00",
    versicherung: { unfall: "Beispielversicherung", krankenkasse: "Beispielkasse", haftpflicht: "Beispielversicherung" },
    bemerkungen: a.bemerkungen ?? null,
  };
}

export const BLAETTER = [
  blatt(1, "Mila Keller", "Möwe", "Gruppe Adler", "2016-03-14", 11, {
    allergien: { Insektenstiche: "Wespen: Adrenalin-Pen im Rucksack", Asthma: "Spray bei Bedarf" },
    medikamente: [{ name: "Ventolin Spray", dosis: "1–2 Hübe bei Atemnot", aufbewahrung: "Teilnehmerin selbst" }],
    vorgeschichte: "Asthma seit 2022",
    arzt: "Dr. Beispiel, 044 000 00 01",
    bemerkungen: "Isst kein Schweinefleisch.",
  }),
  blatt(2, "Mia Steiner", "Fink", "Gruppe Wiesel", "2017-01-22", 10, { allergien: { Heuschnupfen: "Im Sommer stark" } }),
  blatt(3, "Emil Widmer", "Otter", "Gruppe Adler", "2015-11-02", 11, {
    allergien: { Lebensmittel: "Haselnüsse" },
    rezeptfrei: "Nur nach Rücksprache mit den Eltern",
  }),
  blatt(4, "Jamila Frei", "Eule", "Leitung", "2006-05-30", 21),
  blatt(5, "Noah Berger", "Marder", "Gruppe Wiesel", "2016-09-09", 10, { schwimmen: "Kann nicht schwimmen" }),
  blatt(6, "Lena Huber", null, "Gruppe Adler", "2015-02-17", 12),
  blatt(7, "Sina Moser", "Iltis", "Gruppe Wiesel", "2017-06-25", 10),
  blatt(8, "Tim Gerber", null, "Gruppe Adler", "2016-12-12", 10),
];
