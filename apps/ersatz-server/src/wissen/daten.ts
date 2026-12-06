// Erste Hilfe (Texte folgen, bis dahin Platzhalter) und die Dokumente. Alles Beispieldaten.

const karte = (id: string, titel: string, text: string) => ({ id, titel, text });

export const ERSTE_HILFE = [
  {
    titel: "Lebensbedrohlich",
    notfall: true,
    karten: [
      karte("reanimation", "Bewusstlos, atmet nicht", "Reanimation, Defibrillator"),
      karte("seitenlage", "Bewusstlos, atmet", "Seitenlage, überwachen"),
      karte("blutung", "Starke Blutung", "Druck, Druckverband, Tourniquet"),
      karte("allergie", "Schwere allergische Reaktion", "Adrenalin-Pen"),
      karte("atemnot", "Atemnot, Asthmaanfall", "Spray, Lagerung"),
      karte("krampfanfall", "Krampfanfall", "Schützen, nicht festhalten"),
      karte("ertrinken", "Ertrinken", "Beatmen zuerst"),
    ],
  },
  {
    titel: "Verletzungen",
    notfall: false,
    karten: [
      karte("wunde", "Wunde", "Reinigen, abdecken"),
      karte("verbrennung", "Verbrennung", "Kühlen, abdecken"),
      karte("knochenbruch", "Knochenbruch, Verstauchung", "Ruhigstellen"),
      karte("kopfverletzung", "Kopfverletzung", "Warnzeichen beobachten"),
      karte("zecke", "Zecke", "Entfernen, Stelle markieren"),
      karte("insektenstich", "Insektenstich", "Im Mund: sofort 144"),
    ],
  },
  {
    titel: "Umwelt und Krankheit",
    notfall: false,
    karten: [
      karte("hitzschlag", "Hitzschlag, Sonnenstich", "Kühlen, Schatten"),
      karte("unterkuehlung", "Unterkühlung", "Wärmen, nicht reiben"),
      karte("blitzschlag", "Blitzschlag", "Alle Betroffenen prüfen"),
      karte("vergiftung", "Vergiftung", "145 anrufen"),
      karte("unterzuckerung", "Unterzuckerung", "Zucker geben"),
      karte("bauchschmerzen", "Bauchschmerzen, Erbrechen", "Wann zum Arzt"),
    ],
  },
];

export function ersteHilfeKarte(id: string) {
  for (const gruppe of ERSTE_HILFE) {
    const k = gruppe.karten.find((x) => x.id === id);
    if (!k) continue;
    return {
      id,
      titel: k.titel,
      gruppe: gruppe.titel,
      schritte: [1, 2, 3, 4, 5].map((n) => ({ titel: `Schritt ${n}`, text: "Platzhalter. Der Text folgt." })),
      alarm: ["Platzhalter: Wann sofort 144 angerufen wird"],
      material: ["Platzhalter: Material aus der Lagerapotheke"],
      nicht: "Platzhalter: Was nicht mehr empfohlen ist.",
    };
  }
  return null;
}

type Kapitel = { titel: string; seite: number; ebene: number };

export type Dokument = {
  id: string;
  titel: string;
  text: string;
  herkunft: string;
  bereich: "js" | "unterlagen";
  gruppe: string;
  seiten: number;
  inhalt: Kapitel[];
  // Nur für Lagerleitung und Entwickler
  nurLeitung: boolean;
};

const kapitel = (titel: string, seite: number, ebene = 2): Kapitel => ({ titel, seite, ebene });

// Anschlussstelle für echte PDF: Seitenzahl und Inhaltsverzeichnis aus der Datei lesen
const dok = (
  bereich: Dokument["bereich"],
  gruppe: string,
  id: string,
  titel: string,
  text: string,
  seiten = 4,
  weiteres: Partial<Dokument> = {},
): Dokument => ({
  id,
  titel,
  text,
  herkunft: bereich === "js" ? gruppe : "Unterlagen zum Lager",
  bereich,
  gruppe,
  seiten,
  inhalt: [kapitel("Anfang", 1)],
  nurLeitung: false,
  ...weiteres,
});

const BASPO = "Jugend+Sport (BASPO)";
const CEVI = "Cevi Schweiz";
const LEITUNG = { nurLeitung: true };

export const DOKUMENTE: Dokument[] = [
  dok("js", BASPO, "grundlagen", "Lagersport/Trekking – Grundlagen", "Broschüre", 32, {
    inhalt: [
      kapitel("Ziele", 6),
      kapitel("Aktivitäten", 7),
      kapitel("Berg, Winter, Wasser", 10, 3),
      kapitel("Verantwortung", 11),
      kapitel("Rechtliche Verantwortung", 12, 3),
      kapitel("Sicherheit", 14),
      kapitel("3 × 3", 16, 3),
      kapitel("Sicherheitskonzepte", 18, 3),
      kapitel("Aktivitäten organisieren", 20),
      kapitel("Glossar", 32),
    ],
  }),
  dok("js", BASPO, "leitfaden", "Leitfaden zur Durchführung von J+S-Angeboten", "Lagersport/Trekking", 12),
  dok("js", BASPO, "unfallpraevention", "Merkblatt Unfallprävention Berg, Winter, Wasser", "Lagersport/Trekking · 2025", 6, {
    inhalt: [kapitel("Berg", 1), kapitel("Wasser", 3), kapitel("Winter", 5)],
  }),
  dok("js", BASPO, "unfallpraevention-allgemein", "Merkblatt Unfallprävention allgemein", "alle Sportarten", 2),
  dok("js", BASPO, "sicherheit-kurz", "Sicherheit bei J+S – Das Wichtigste in Kürze", "Übersicht", 2),
  dok("js", CEVI, "sicherheitskonzept-abteilungen", "Sicherheitskonzept für Abteilungen", "Hilfsmittel", 8),
  dok("js", CEVI, "wassersicherheit", "Merkblatt Wassersicherheit für Leitende", "Februar 2024", 2),
  dok("js", CEVI, "erhoehtes-risiko", "Weisungen für Angebote mit erhöhtem Risiko", "Seil- und Pioniertechnik", 6),

  dok("unterlagen", "Programm und Organisation", "lagerprogramm", "Lagerprogramm", "PDF aus eCamp · 10 Tage", 10),
  dok("unterlagen", "Programm und Organisation", "aemtliplan", "Ämtliplan", "Gruppen und Dienste", 2),
  dok("unterlagen", "Programm und Organisation", "menueplan", "Menüplan und Einkaufsliste", "Küchenteam", 6),
  dok("unterlagen", "Programm und Organisation", "packliste", "Packliste", "wie an die Eltern verschickt", 1),
  dok("unterlagen", "Sicherheit", "sicherheitskonzept-lager", "Sicherheitskonzept des Lagers", "inklusive Berg und Wasser", 8),
  dok("unterlagen", "Sicherheit", "notfallplan", "Notfallplan", "Abläufe, Kontakte, Krisenkommunikation", 4),
  dok("unterlagen", "Lagerhaus und Platz", "lagerplatzplan", "Lagerplatzplan", "Bild · Zelte, Feuerstelle, Wasser", 1),
  dok("unterlagen", "Lagerhaus und Platz", "hausordnung", "Hausordnung Lagerhaus", "vom Vermieter", 2),
  dok("unterlagen", "Lagerhaus und Platz", "uebergabeprotokoll", "Übergabeprotokoll", "bei Ankunft und Abreise ausfüllen", 2),
  dok("unterlagen", "Eltern", "elternbrief", "Elternbrief", "Infos zum Lager", 2),
  dok("unterlagen", "Lagerleitung", "budget", "Budget", "Einnahmen und Ausgaben", 2, LEITUNG),
  dok("unterlagen", "Lagerleitung", "mietvertrag", "Mietvertrag Lagerhaus", "", 4, LEITUNG),
];

export const SICHERHEIT = {
  bereiche: [
    { titel: "Berg", text: "Wanderungen, Gelände, Rekognoszieren", dokument: "unfallpraevention", seite: 1 },
    { titel: "Wasser", text: "Baden, Flüsse, Seen, Boote", dokument: "unfallpraevention", seite: 3 },
    { titel: "Winter", text: "Schnee, Hänge, Lawinengefahr", dokument: "unfallpraevention", seite: 5 },
  ],
  regel:
    "Keine Kinder, nur Jugendliche · mindestens eine Leitung mit Zusatz für den Bereich · vorher von einer J+S-Expertin oder einem Experten bewilligt",
  methode: { titel: "Methode 3×3", text: "Verhältnisse, Gelände/Umgebung, Mensch", dokument: "grundlagen", seite: 16 },
};

const xml = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

// Die PDF-Ansicht zeigt Seitenbilder: Das läuft unter der strengen CSP ohne PDF-Bibliothek.
// Anschlussstelle für echte PDF: hier die Seite rendern (z. B. mit pdftoppm) und als Bild liefern.
export const seitenbild = (d: Dokument, nr: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 462 654" font-family="sans-serif" text-anchor="middle">
<rect width="462" height="654" fill="#e9e7e2"/>
<g fill="#4a4c48"><text x="231" y="300" font-size="26">Seite ${nr}</text>
<text x="231" y="340" font-size="16">Beispielseite</text>
<text x="231" y="366" font-size="14">${xml(d.titel)}</text></g></svg>`;
