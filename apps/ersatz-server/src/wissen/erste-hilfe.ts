// Erste-Hilfe-Karten nach Samariter Schweiz (samariter.ch), in eigenen Worten und gekürzt.
// Was in den Quellen nicht steht, steht auch hier nicht. Quellenliste, Abrufdatum und Prüfpunkte: docs/erste-hilfe-pruefung.md.
// Vor dem Einsatz im Lager muss eine fachkundige Person die Karten prüfen.

const STAND = "09.12.2026";
const SEITE = "samariter.ch/de/";

export const ERSTE_HILFE_QUELLE = `Nach Samariter Schweiz, frei neu formuliert, Stand ${STAND} (${SEITE}erste-hilfe-tipps). Noch nicht von einer Fachperson geprüft.`;

type Schritt = [titel: string, text: string];
type Karte = {
  id: string;
  titel: string;
  text: string;
  // Seiten der Quelle, ohne «samariter.ch/de/»
  quellen: string[];
  schritte: Schritt[];
  alarm?: string[];
  material?: string[];
  nicht?: string;
};

const NOTRUF = "Ruf die 144 an oder lass anrufen.";
const IMMER = ["Immer"];

const GRUPPEN: { titel: string; notfall: boolean; karten: Karte[] }[] = [
  {
    titel: "Zuerst und lebensbedrohlich",
    notfall: true,
    karten: [
      {
        id: "ablauf",
        titel: "So gehst du vor",
        text: "Schauen, Denken, Handeln",
        quellen: ["erste-hilfe-grundlagen", "dokument/ampelschema"],
        schritte: [
          ["Schauen (Ampel rot)", "Atme durch und bleib ruhig. Verschaffe dir einen Überblick: Was ist passiert, wer ist beteiligt, wer ist betroffen?"],
          [
            "Denken (Ampel orange)",
            "Erkenne Gefahren für dich, für andere und für die verletzte Person, zum Beispiel nachfolgenden Verkehr oder Brandgefahr. Geh erst zur Person, wenn du die Gefahren entschärft hast.",
          ],
          [
            "Handeln (Ampel grün)",
            "Schütze dich selbst, sichere und signalisiere die Unfallstelle (Pannendreieck, Warnblinker) und schalte Maschinen ab. Leiste Erste Hilfe und alarmiere bei Bedarf die 144.",
          ],
          [
            "Zustand einschätzen",
            "Du musst nicht herausfinden, was genau fehlt. Schätze nur den Zustand grob ein: Ist die Person ansprechbar, bewusstlos mit Atmung oder bewusstlos ohne Atmung? Mach dann mit der passenden Karte weiter. Bei einer ansprechbaren Person frag nach Wünschen, Blutungen und Schmerzen.",
          ],
        ],
        alarm: ["Es gibt Verletzte (die 144 gilt für alle medizinischen Notfälle)", "Die Person ist bewusstlos"],
      },
      {
        id: "notruf",
        titel: "Notruf absetzen",
        text: "144, Meldeschema, weitere Nummern",
        quellen: ["erste-hilfe-grundlagen", "dokument/notrufnummern", "dokument/ampelschema"],
        schritte: [
          ["Nummer wählen", "Die 144 ist für alle medizinischen Notfälle richtig. Bei einer Vergiftung kannst du auch direkt Tox Info Suisse anrufen: 145."],
          [
            "Meldung durchgeben",
            "Wo ist der Unfallort? Wer ruft an? Wie lautet die Rückrufnummer? Was ist genau passiert? Wann ist es passiert? Wie viele Personen sind betroffen? Gibt es besondere Gefahren?",
          ],
          ["Anruf beenden", "Leg erst auf, wenn man dir bestätigt hat, dass man dich verstanden hat."],
          [
            "Weitere Nummern",
            "Polizei 117 (Verkehrsunfall, Verbrechen). Feuerwehr 118 (Eingeklemmte, Brand, Explosionsgefahr, Vergiftungsgefahr in der Umgebung). Rega 1414 (Schwerverletzte, Gebirgsunfälle, schwer zugängliche Unfallstellen). Europäischer Notruf 112 (in ganz Europa, auch ohne SIM-Karte).",
          ],
        ],
      },
      {
        id: "reanimation",
        titel: "Bewusstlos, atmet nicht",
        text: "Wiederbelebung, Defibrillator",
        quellen: ["erste-hilfe-grundlagen", "bewusstlosigkeit", "dokument/bls-aed-src-algorithmus-2021"],
        schritte: [
          ["Alarmieren", "Ruf sofort die 144 an oder lass anrufen. Lass einen Defibrillator (AED) holen."],
          [
            "Brustkorb drücken",
            "Drück 30 Mal in die Mitte des Brustkorbs: fest und schnell, 5 bis 6 cm tief, 100 bis 120 Mal pro Minute. Lass den Brustkorb nach jedem Druck ganz zurückkommen. Wenn möglich, liegt die Person auf einer harten Unterlage.",
          ],
          ["Beatmen", "Gib danach 2 Beatmungen. Der Brustkorb muss sich sichtbar bewegen. Du darfst auch nur drücken, ohne zu beatmen."],
          ["Defibrillator", "Sobald ein AED da ist, schalte ihn ein und folge den Anweisungen."],
          ["Weitermachen", "Unterbrich die Wiederbelebung so wenig wie möglich und mach weiter, bis Hilfe eintrifft."],
          [
            "Bei Kindern",
            "Hast du kein Mobiltelefon zur Hand, mach zuerst 1 Minute Wiederbelebung und alarmiere danach. Beginne mit 5 Beatmungen, dann 15 Mal drücken und 2 Mal beatmen. Drück ein Drittel des Brustkorbdurchmessers tief.",
          ],
        ],
        alarm: ["Die Person ist bewusstlos und atmet nicht oder nicht normal"],
        material: ["Defibrillator (AED), falls einer da ist"],
      },
      {
        id: "seitenlage",
        titel: "Bewusstlos, atmet",
        text: "Seitenlage, Atmung prüfen",
        quellen: ["erste-hilfe-grundlagen", "bewusstlosigkeit"],
        schritte: [
          ["Seitenlage", "Bring die Person in die stabile Seitenlage, den Kopf nach hinten überstreckt."],
          ["Alarmieren", `${NOTRUF} Tu es so rasch wie möglich.`],
          ["Beobachten", "Beobachte die Person und prüfe ihre Atmung ständig, bis Hilfe eintrifft."],
        ],
        alarm: IMMER,
      },
      {
        id: "blutung",
        titel: "Starke Blutung",
        text: "Druck auf die Wunde",
        quellen: ["blutungen"],
        schritte: [
          ["Druck ausüben", "Drück mit allem, was du zur Hand hast, auf die Wunde, um die Blutung zu stoppen oder zu bremsen."],
          ["Alarmieren", `Bei einer schweren Blutung: ${NOTRUF} Tu es möglichst sofort.`],
          ["Druck halten", "Halte den Druck gleichmässig aufrecht, bis Hilfe eintrifft."],
        ],
        alarm: ["Die Blutung ist schwer"],
      },
      {
        id: "allergie",
        titel: "Schwere allergische Reaktion",
        text: "144, Adrenalin-Fertigspritze",
        quellen: ["allergien-anaphylaxie"],
        schritte: [
          [
            "Erkennen",
            "Ausschlag, Juckreiz oder Schwellungen an Händen und Füssen oder im Bereich von Gesicht, Mund und Hals. Die Atmung kann verlangsamt oder erschwert sein.",
          ],
          ["Alarmieren", "Liegen diese Zeichen vor, ruf die 144 an."],
          ["Adrenalin-Fertigspritze", "Leidet die Person an einer Allergie und hat eine Adrenalin-Fertigspritze dabei, hilf ihr bei der Anwendung."],
          ["Beruhigen", "Sprich ruhig und ohne Pause mit der Person, bis der Rettungswagen da ist."],
        ],
        alarm: ["Ausschlag, Juckreiz, Schwellungen oder erschwerte, verlangsamte Atmung"],
        material: ["Adrenalin-Fertigspritze der Person, falls vorhanden"],
      },
      {
        id: "asthma",
        titel: "Asthmaanfall",
        text: "Bequem sitzen, Medikamente",
        quellen: ["asthmaanfall"],
        schritte: [
          ["Hinsetzen", "Sorg dafür, dass die Person bequem sitzt."],
          ["Medikamente", "Hilf ihr bei der Anwendung ihrer Medikamente."],
          ["Beruhigen", "Beruhige die Person."],
          ["Alarmieren", `Wird der Anfall schlimmer, hat die Person keine Medikamente dabei oder helfen sie nicht: ${NOTRUF}`],
        ],
        alarm: ["Der Anfall wird schlimmer", "Die Person hat keine Medikamente dabei", "Die Medikamente helfen nicht"],
        material: ["Medikamente der Person"],
      },
      {
        id: "ersticken",
        titel: "Erstickungsgefahr",
        text: "Rückenschläge, Oberbauchkompressionen",
        quellen: ["erstickungsgefahr"],
        schritte: [
          [
            "Erwachsene und Kinder über 1 Jahr",
            "Schlag 5 Mal fest zwischen die Schulterblätter auf den Rücken, um den Fremdkörper zu lösen. Mach danach 5 Oberbauchkompressionen.",
          ],
          [
            "Kinder unter 1 Jahr",
            "Halte das Kind schräg, den Kopf tiefer als den Brustkorb, und stütze Kopf und Nacken. Gib 5 Schläge zwischen die Schulterblätter, dann drück 5 Mal in die Brustmitte, knapp unterhalb der Brustwarzenlinie. Wiederhole das, bis der Fremdkörper draussen ist oder das Kind hörbar weint.",
          ],
        ],
        alarm: [
          "Das Bewusstsein verändert sich",
          "Die Stimme verändert sich",
          "Es braucht grössere Eingriffe, um die Atemwege freizumachen",
          "Du hast sonstige Bedenken",
        ],
      },
    ],
  },
  {
    titel: "Weitere Notfälle",
    notfall: false,
    karten: [
      {
        id: "herzinfarkt",
        titel: "Herzinfarkt",
        text: "144, bequem lagern",
        quellen: ["herzinfarkt"],
        schritte: [
          [
            "Erkennen",
            "Möglich sind anhaltende, schraubstockartige Schmerzen im Brustkorb oder unerklärliche Beschwerden in Armen, Nacken, Kiefer, Rücken oder Bauch.",
          ],
          ["Alarmieren", "Ruf sofort die 144 an oder lass anrufen."],
          [
            "Bequem lagern",
            "Sorg dafür, dass die Person es bequem hat, zum Beispiel am Boden sitzend, den Rücken an eine Wand oder einen Stuhl gelehnt.",
          ],
          ["Aspirin", "Gib Aspirin nur, wenn die Sanitätsnotrufzentrale es dir sagt, du es hast und die Person nicht allergisch ist."],
          ["Beruhigen", "Sprich ruhig und ohne Pause mit der Person, bis der Rettungswagen da ist."],
        ],
        alarm: IMMER,
        material: ["Aspirin, nur auf Anweisung der Sanitätsnotrufzentrale"],
      },
      {
        id: "hirnschlag",
        titel: "Hirnschlag",
        text: "FAST-Check",
        quellen: ["hirnschlag"],
        schritte: [
          [
            "FAST-Check",
            "Face (Gesicht): Ist das Gesicht auf einer Seite gelähmt? Arms (Arme): Lassen sich beide Arme heben? Speech (Sprache): Spricht die Person verständlich? Time (Zeit): Ruf so schnell wie möglich die 144 an.",
          ],
          ["Alarmieren", "Ruf sofort die 144 an oder lass anrufen."],
          ["Beruhigen", "Sprich beruhigend mit der Person, bis der Rettungswagen da ist."],
        ],
        alarm: IMMER,
      },
      {
        id: "meningitis",
        titel: "Hirnhautentzündung",
        text: "Nackensteife, 144",
        quellen: ["hirnhautentzuendung-meningitis"],
        schritte: [
          [
            "Erkennen",
            "Die Person klagt über Nackensteife. Möglich sind auch grippeartige Beschwerden, Muskel- und Gelenkschmerzen, Kopfschmerzen, erhöhte Temperatur, Lichtempfindlichkeit, kalte Hände und Füsse, Benommenheit und Erbrechen. Es müssen nicht alle Zeichen da sein, manche entwickeln sich erst langsam.",
          ],
          ["Alarmieren", "Liegen solche Zeichen vor, ruf die 144 an. Der Zustand kann sich rasch verschlechtern."],
          ["Beruhigen", "Sprich ruhig und ohne Pause mit der Person, bis der Rettungswagen da ist."],
        ],
        alarm: ["Eines oder mehrere dieser Zeichen liegen vor"],
      },
      {
        id: "krampfanfall",
        titel: "Epileptischer Anfall",
        text: "Nicht festhalten, Kopf schützen",
        quellen: ["epileptischer-anfall"],
        schritte: [
          ["Nicht festhalten", "Halte die Person nicht fest."],
          ["Kopf schützen", "Leg eine Decke oder zusammengerollte Kleidung neben den Kopf, nicht darunter, damit sie sich nicht verletzt."],
          ["Nach dem Anfall", "Hilf der Person in die Seitenlage, den Kopf nach hinten überstreckt."],
          ["Alarmieren", `Wenn nötig: ${NOTRUF}`],
        ],
        material: ["Decke oder zusammengerollte Kleidungsstücke"],
        nicht: "Die Person nicht festhalten. Nichts unter den Kopf legen: Das könnte die Atemwege beeinträchtigen.",
      },
      {
        id: "diabetes",
        titel: "Diabetischer Notfall",
        text: "Zucker geben",
        quellen: ["diabetischer-notfall"],
        schritte: [
          [
            "Zucker geben",
            "Gib der Person etwas Zuckerhaltiges zu essen oder zu trinken. Bei einem diabetischen Notfall kann der Blutzucker zu tief gefallen sein und zum Kollaps führen. Zucker hebt ihn an.",
          ],
          ["Beruhigen", "Beruhige die Person."],
          ["Beobachten", "Meistens geht es allmählich besser."],
          ["Alarmieren", `Hast du Bedenken, atmet die Person schnell, ist sie blass, schwitzt sie stark oder wird sie bewusstlos: ${NOTRUF}`],
        ],
        alarm: ["Du hast Bedenken", "Die Person atmet beschleunigt", "Die Person ist blass", "Die Person schwitzt stark", "Die Person wird bewusstlos"],
        material: ["Zuckerhaltige Lebensmittel, zum Beispiel Kaudragées", "Zuckerhaltiges Getränk"],
        nicht: "Kein Diätgetränk: Es enthält keinen Zucker und bleibt wirkungslos.",
      },
      {
        id: "vergiftung",
        titel: "Vergiftung",
        text: "Tox Info Suisse: 145",
        quellen: ["vergiftungen-gesundheitsgefaehrdende-stoffe", "erste-hilfe-grundlagen", "dokument/notrufnummern"],
        schritte: [
          ["Herausfinden", "Stell fest, was eingenommen wurde, wann und wie viel."],
          ["Tox Info Suisse anrufen", "Ruf so schnell wie möglich Tox Info Suisse an (145) oder lass anrufen."],
          ["Alarmieren", "Ruf die 144 an, wenn sich die Person auffällig verhält, bewusstlos wird oder Atemnot hat."],
        ],
        alarm: ["Die Person verhält sich auffällig", "Die Person wird bewusstlos", "Die Person hat Atemnot"],
        nicht: "Kein Erbrechen auslösen und nichts zu trinken geben, ausser Tox Info Suisse sagt dir etwas anderes.",
      },
      {
        id: "psyche",
        titel: "Psychische Belastung",
        text: "Zuhören, hinschauen",
        quellen: ["psychische-belastung"],
        schritte: [
          ["Zuhören", "Hör aufmerksam zu und frag ruhig, wie du helfen kannst."],
          [
            "Hinschauen",
            "Achte darauf, was um die Person herum vorgeht und was sie braucht. Vielleicht kann sie nicht gut ausdrücken, was ihr fehlt: Sie versteht die Sprache nicht gut genug oder hört schlecht.",
          ],
        ],
      },
      {
        id: "recht",
        titel: "Helfen: Pflicht und Schutz",
        text: "Was das Gesetz sagt",
        quellen: ["rechtliche-aspekte", "zur-haftung-des-laienretters"],
        schritte: [
          [
            "Pflicht",
            "In der Schweiz musst du im Rahmen deiner Möglichkeiten Hilfe leisten, mindestens das Nötigste: die Rettung alarmieren oder eine einfache Massnahme anwenden. Untätig zu bleiben, obwohl Hilfe möglich wäre, kann strafbar sein.",
          ],
          ["Schutz", "Das Gesetz schützt Helfende. Wer in einer Notlage mit gutem Willen eingreift, muss keine rechtlichen Folgen fürchten, auch wenn ein Fehler passiert."],
          ["Faustregel", "Weniger ist oft mehr: alarmieren, Überlebenshilfe leisten und nur Massnahmen durchführen, die du sicher beherrschst."],
        ],
      },
    ],
  },
  {
    titel: "Verletzungen und Umwelt",
    notfall: false,
    karten: [
      {
        id: "verbrennung",
        titel: "Verbrennung",
        text: "Kühlen, Verband",
        quellen: ["verbrennungen"],
        schritte: [
          ["Kühlen", "Kühl die Verbrennung mindestens 10 Minuten unter laufendem, handwarmem Wasser."],
          ["Verband", "Versorg die Wunde mit einem trockenen Verband."],
          [
            "Weitere Versorgung",
            "Muss die Wunde zusätzlich medizinisch versorgt werden, deck sie locker mit einer Plastikfolie oder einem sauberen Plastikbeutel ab. Sonst braucht es keine Plastikabdeckung.",
          ],
          ["Alarmieren", `Wenn nötig: ${NOTRUF}`],
        ],
        material: ["Trockener Verband", "Plastikfolie oder sauberer Plastikbeutel, nur bei zusätzlicher medizinischer Versorgung"],
      },
      {
        id: "knochenbruch",
        titel: "Knochenbruch",
        text: "Ruhigstellen",
        quellen: ["knochenbruch"],
        schritte: [
          [
            "Ruhigstellen",
            "Lass die Person das verletzte Körperteil mit der Hand selbst ruhig halten, oder verhindere mit Kissen oder Kleidungsstücken unnötige Bewegungen.",
          ],
          ["Alarmieren", `Ist die Stelle deutlich verformt oder sehr schmerzhaft und kann die Person nicht selbst gehen: ${NOTRUF}`],
          ["Ruhig halten", "Halte das verletzte Körperteil ruhig, bis Hilfe eintrifft."],
        ],
        alarm: ["Die Stelle ist deutlich verformt oder sehr schmerzhaft und die Person kann sich nicht selbst fortbewegen"],
        material: ["Kissen oder Kleidungsstücke"],
      },
      {
        id: "verstauchung",
        titel: "Zerrung, Verstauchung",
        text: "PECH-Regel",
        quellen: ["zerrungen-und-verstauchungen"],
        schritte: [
          ["Pausieren", "Bewege den verletzten Bereich nicht und streck ihn nicht aus."],
          ["Eis", "Leg eine Eispackung auf die Stelle. Das hilft gegen Schwellung und Schmerzen."],
          ["Compression", "Stell den Bereich in der vorgefundenen Stellung ruhig und leg einen Stützverband an."],
          ["Hochlagern", "Lagere das verletzte Körperteil nur hoch, wenn die Schmerzen dadurch nicht stärker werden."],
          ["Ärztliche Hilfe", "Zieh eine Ärztin oder einen Arzt bei, wenn es nicht besser wird."],
        ],
        material: ["Eispackung", "Stützverband"],
      },
      {
        id: "kopfverletzung",
        titel: "Kopfverletzung",
        text: "Schädel-Hirn-Trauma",
        quellen: ["schaedel-hirn-trauma"],
        schritte: [
          [
            "Kühlen",
            "Bitte die Person, ruhig zu liegen und einen kalten Umschlag auf die verletzte Stelle zu halten, zum Beispiel tiefgefrorenes Gemüse in einem Handtuch.",
          ],
          ["Alarmieren", `Ist die Person verwirrt oder benommen, erbricht sie oder war die Sturzhöhe mehr als doppelt so gross wie sie selbst: ${NOTRUF}`],
        ],
        alarm: ["Verwirrtheit", "Benommenheit", "Erbrechen", "Sturzhöhe mehr als das Doppelte der Körpergrösse"],
        material: ["Kalter Umschlag, zum Beispiel tiefgefrorenes Gemüse in einem Handtuch"],
      },
      {
        id: "stich",
        titel: "Stich und Biss",
        text: "Stachel entfernen, Wunde versorgen",
        quellen: ["stich-und-bissverletzungen"],
        schritte: [
          [
            "Stachel entfernen",
            "Schab den Stachel mit einem flachen Gegenstand heraus, zum Beispiel einer Kreditkarte. Du kannst ihn auch vorsichtig mit einer Pinzette herausziehen: Fass ihn an der Basis, damit der Rest der Giftblase nicht in die Wunde gelangt.",
          ],
          ["Wunde versorgen", "Wasch die Wunde mit Wasser und Seife aus, leg einen Verband an und kühl sie mit einer Eispackung oder einem kalten Umschlag."],
          ["Allergie beachten", "Zeigt die Person Zeichen einer allergischen Reaktion, ruf die 144 an."],
        ],
        alarm: ["Hautausschlag", "Juckreiz", "Schwellung an Händen, Füssen oder im Gesicht", "Verlangsamte Atmung"],
        material: ["Flacher Gegenstand oder Pinzette", "Wasser und Seife", "Verband", "Eispackung oder kalter Umschlag"],
      },
      {
        id: "hitzschlag",
        titel: "Hitzschlag",
        text: "Kühlen, 144",
        quellen: ["hitzschlag"],
        schritte: [
          [
            "Erkennen",
            "Die Haut kann heiss oder gerötet sein, trocken oder feucht. Möglich sind ein getrübtes Bewusstsein, Erbrechen oder erhöhte Temperatur.",
          ],
          ["Alarmieren", "Ruf möglichst sofort die 144 an oder lass anrufen. Ein Hitzschlag ist lebensgefährlich."],
          [
            "Abkühlen",
            "Bring die Person an einen kühleren Ort. Entferne oder lockere enge Kleidung, leg kühle, feuchte Tücher auf und fächle ihr Luft zu.",
          ],
          ["Trinken", "Ist die Person bei Bewusstsein, gib ihr kleine Schlucke kühles Wasser. Sie soll langsam trinken."],
          ["Beobachten", "Achte auf Veränderungen des Zustands."],
          [
            "Schneller kühlen",
            "Wenn nötig, kühl schnell weiter: mit kalten Umschlägen oder in ein Tuch gewickeltem Eis an Hand- und Fussgelenken, Leiste, Nacken und Achselhöhlen.",
          ],
        ],
        alarm: IMMER,
        material: ["Kühle, feuchte Tücher", "Kühles Wasser", "Eis, in ein Tuch gewickelt"],
      },
      {
        id: "unterkuehlung",
        titel: "Unterkühlung",
        text: "Langsam aufwärmen",
        quellen: ["unterkuehlung"],
        schritte: [
          [
            "Erkennen",
            "Meist ist die Umgebung kalt, es kann aber auch in warmer Umgebung passieren. Die Person kann Schüttelfrost und kalte, blasse Haut haben, manchmal ist sie verwirrt.",
          ],
          ["Alarmieren", "Ruf möglichst sofort die 144 an oder lass anrufen."],
          ["Aufwärmen", "Wärm die Person langsam auf. Ist sie bei Bewusstsein, gib ihr warme Getränke oder Suppe."],
        ],
        alarm: IMMER,
        material: ["Warme Getränke oder Suppe"],
      },
    ],
  },
];

export const ERSTE_HILFE = GRUPPEN.map((g) => ({
  titel: g.titel,
  notfall: g.notfall,
  karten: g.karten.map(({ id, titel, text }) => ({ id, titel, text })),
}));

export function ersteHilfeKarte(id: string) {
  for (const g of GRUPPEN) {
    const k = g.karten.find((x) => x.id === id);
    if (!k) continue;
    return {
      id,
      titel: k.titel,
      gruppe: g.titel,
      schritte: k.schritte.map(([titel, text]) => ({ titel, text })),
      alarm: k.alarm ?? [],
      material: k.material ?? [],
      nicht: k.nicht ?? "",
      quelle: `Nach Samariter Schweiz, frei neu formuliert, Stand ${STAND}. Quelle: ${k.quellen.map((q) => SEITE + q).join(", ")}`,
    };
  }
  return null;
}
