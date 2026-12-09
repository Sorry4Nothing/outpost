// Die Texte der Patienten- und Fachinformation lesbar machen, ohne ein Wort zu ändern.
// Der Server liefert je Abschnitt Reintext mit Zeilenumbrüchen. Hier wird er nur gegliedert (Absätze, Aufzählungen,
// Tabellen, Zwischenüberschriften) und zu Abschnittsgruppen für die Auswahl zusammengestellt. Die Dosierung bleibt wörtlich.
import { el } from "../../dom.js";

// Zeile für Zeile: Tabellenzeile, Aufzählungspunkt, Zwischenüberschrift oder Absatz.
// Eine Zwischenüberschrift ist eine kurze Zeile ohne Satzzeichen am Ende, nach der noch etwas folgt.
// «vor»: Ein Absatz mit Doppelpunkt am Ende leitet das Nächste ein und bleibt dabei.
const istUnter = (z, naechste) =>
  naechste !== undefined && z.length <= 60 && /^[A-ZÄÖÜ]/.test(z) && !/[.,;:!]$/.test(z) && z.split(" ").length <= 8;

export function zerlegen(text) {
  const zeilen = text.split("\n").filter(Boolean);
  return zeilen.map((z, i) => {
    if (z.includes(" | ")) return { art: "zeile", zellen: z.split(" | ") };
    if (z.startsWith("• ")) return { art: "punkt", text: z.slice(2) };
    return { art: istUnter(z, zeilen[i + 1]) ? "unter" : "absatz", text: z, vor: /:$/.test(z) && i < zeilen.length - 1 };
  });
}

// Fertige Elemente. Jede Einheit (Absatz, Punkt, Tabellenzeile) bleibt beim Blättern ganz auf einer Seite,
// eine Zwischenüberschrift bleibt bei dem, was sie einleitet.
export function darstellen(text) {
  const bloecke = zerlegen(text);
  const aus = [];
  let liste = null;
  let tabelle = null;
  const einheit = (b) => {
    if (b.art === "zeile") {
      tabelle ??= el("table", { class: "med-tabelle" });
      tabelle.append(el("tr", {}, b.zellen.map((z) => el("td", {}, z))));
      return tabelle;
    }
    if (b.art === "punkt") {
      liste ??= el("ul", { class: "med-punkte" });
      liste.append(el("li", {}, b.text));
      return liste;
    }
    return el(b.art === "unter" ? "h4" : "p", { class: b.art === "unter" ? "med-unter" : "ganz" }, b.text);
  };
  const drin = new Set();
  for (let i = 0; i < bloecke.length; i++) {
    const b = bloecke[i];
    if (b.art !== "zeile") tabelle = null;
    if (b.art !== "punkt") liste = null;
    if (b.art === "unter" || b.vor) {
      // Überschrift oder Einleitung bleibt beim ersten Absatz, Punkt oder bei der Tabelle danach; weitere Punkte stehen für sich
      const folge = einheit(bloecke[++i]);
      drin.add(folge);
      liste = null;
      aus.push(el("div", { class: "ganz" }, einheit(b), folge));
      continue;
    }
    const knoten = einheit(b);
    if (!drin.has(knoten)) aus.push(knoten);
    drin.add(knoten);
  }
  return aus;
}

// Kurznamen für die Auswahl. Die Überschriften der Packungsbeilage sind Fragen mit dem Namen des Präparats.
const KURZ = [
  [/^Wie (verwenden|wenden|nehmen|werden)\b/i, "Dosierung"],
  [/\bVorsicht\b/i, "Vorsicht"],
  [/Schwangerschaft|Stillzeit/i, "Schwangerschaft, Stillzeit"],
  [/Nebenwirkung/i, "Nebenwirkungen"],
  [/^Was ist .*\bwann\b/i, "Wofür"],
  [/\bferner\b/i, "Weitere Hinweise"],
  // Fachinformation: die langen Überschriften
  [/^Indikationen/i, "Indikationen"],
  [/^Warnhinweise/i, "Warnhinweise"],
  [/^Wirkung auf die Fahrtüchtigkeit/i, "Fahrtüchtigkeit"],
];
// Zusammensetzung, Packung und Verwaltungsangaben am Ende: eine einzige Auswahl statt fünf
const PACKUNGSTEIL = /^(Was ist in .* enthalten|Zusammensetzung$|Darreichungsform|Wo erhalten|Packungen$|Zulassungsnummer|Zulassungsinhaber|Stand der Information|Diese Packungsbeilage wurde)/i;
const DOSIERUNG = /^(Wie (verwenden|wenden|nehmen|werden)\b|Dosierung)/i;
const PACKUNG = /^(Wo erhalten\b|Packungen$)/i;

export const kurzname = (a) => (a.warnung ? "Wann nicht" : (KURZ.find(([r]) => r.test(a.titel))?.[1] ?? a.titel));

// Die Auswahlpunkte für ein Dokument: [{ id, label, warnung, teile: [{ titel, text, warnung }] }]
export function gruppen(abschnitte) {
  const liste = [];
  const packung = [];
  abschnitte.forEach((a, i) => {
    if (PACKUNGSTEIL.test(a.titel)) return packung.push(a);
    liste.push({ id: `a${i}`, label: kurzname(a), warnung: a.warnung || /^Kontraindikationen/i.test(a.titel), teile: [a] });
  });
  if (packung.length) liste.push({ id: "packung", label: "Zusammensetzung und Packung", warnung: false, teile: packung });
  return liste;
}

// «Auf einen Blick»: Dosierung, Gegenanzeigen und Packung im vollen Wortlaut, was fehlt, fehlt
export function ueberblick(abschnitte) {
  const dosierung = abschnitte.find((a) => DOSIERUNG.test(a.titel));
  const nicht = abschnitte.find((a) => a.warnung || /^Kontraindikationen/i.test(a.titel));
  const packung = abschnitte.find((a) => PACKUNG.test(a.titel));
  return [
    dosierung && { label: "Dosierung", titel: dosierung.titel, text: dosierung.text },
    nicht && { label: "Wann nicht", titel: nicht.titel, text: nicht.text, warnung: true },
    packung && { label: "Packung", titel: packung.titel, text: packung.text },
  ].filter(Boolean);
}
