// Beispieldaten zum Lager holen. Alle Namen sind erfunden.

// Lager, die in Cevi OS für den Koffer freigegeben sind
export const ANGEBOT = [
  { id: "sommer-2027", name: "Sommerlager 2027", von: "2027-07-03", bis: "2027-07-12", teilnehmende: 34, leitende: 9 },
  { id: "pfingsten-2027", name: "Pfingstlager 2027", von: "2027-05-15", bis: "2027-05-17", teilnehmende: 21, leitende: 6 },
  // Noch in Planung: Teilnehmende sind keine angemeldet
  { id: "herbst-2027", name: "Herbstlager 2027", von: "2027-10-09", bis: "2027-10-15", teilnehmende: null, leitende: 4 },
];

export type Angebot = (typeof ANGEBOT)[number];

// In dieser Reihenfolge. «inhalt» sind Zugaben: Ohne sie ist das Lager trotzdem vollständig.
export const SCHRITTE = {
  daten: { titel: "Lagerdaten aus Cevi OS", kurz: "Lagerdaten", text: "Dienste, Gruppen, Infos", inhalt: false },
  programm: { titel: "Programm aus eCamp", kurz: "Programm", text: "48 Programmpunkte · eCamp-Anmeldung beendet", inhalt: false },
  mitglieder: { titel: "Mitglieder und Rollen", kurz: "Mitglieder", text: "", inhalt: false },
  wikipedia: { titel: "Wikipedia (Deutsch)", kurz: "Wikipedia", text: "Neue Ausgabe vom November 2026", inhalt: true },
  karten: { titel: "Karten Schweiz", kurz: "Karten", text: "swisstopo, nur Änderungen", inhalt: true },
};

export type SchrittId = keyof typeof SCHRITTE;

export const TOUR = {
  titel: "Tour «Postenlauf Gruppen A–D»",
  text: "In SchweizMobil nicht öffentlich geteilt. In SchweizMobil teilen und Lager erneut holen, oder in Cevi OS eine GPX-Datei hochladen.",
};
