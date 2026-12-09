// Die Texte der Medikamente: Gliederung und Auswahl. Der Text selbst bleibt dabei, wie er ist. Alle Texte sind erfunden.
import { describe, expect, it } from "vitest";
import { gruppen, kurzname, ueberblick, zerlegen } from "../js/module/wissen/medtext.js";

const TEXT = [
  "Dosierung",
  "Nur für Erwachsene.",
  "Stufe | Menge",
  "Stufe A | eine Muster-Menge",
  "Nicht mehr als:",
  "• 3 Muster-Tabletten pro Tag",
  "• 1 Muster-Tablette pro Einnahme",
  "Zum Einnehmen",
].join("\n");

describe("Texte gliedern", () => {
  it("erkennt Überschrift, Absatz, Tabelle, Einleitung und Aufzählung", () => {
    expect(zerlegen(TEXT).map((b) => b.art)).toEqual(["unter", "absatz", "zeile", "zeile", "absatz", "punkt", "punkt", "absatz"]);
    expect(zerlegen(TEXT)[3].zellen).toEqual(["Stufe A", "eine Muster-Menge"]);
    expect(zerlegen(TEXT)[4].vor).toBe(true);
  });

  it("macht die letzte Zeile nie zur Überschrift und kürzt nichts", () => {
    const bloecke = zerlegen(TEXT);
    expect(bloecke.at(-1).art).toBe("absatz");
    // Ohne Aufzählungszeichen und Tabellentrenner ist jedes Wort noch da, in derselben Reihenfolge
    const wieder = bloecke.map((b) => b.text ?? b.zellen.join(" | ")).join(" ");
    expect(wieder).toBe(TEXT.replaceAll("• ", "").replaceAll("\n", " "));
  });

  it("hält lange Sätze und Zeilen mit Punkt aus Überschriften heraus", () => {
    expect(zerlegen("Das ist ein ganzer Satz.\nWeiter.").map((b) => b.art)).toEqual(["absatz", "absatz"]);
    expect(zerlegen("Ein sehr langer Satz ohne Punkt, der weit über die erlaubte Länge einer Überschrift hinausgeht\nWeiter").map((b) => b.art)).toEqual(["absatz", "absatz"]);
  });
});

const PIL = [
  { titel: "Was ist Muster und wann wird es angewendet?", text: "a", warnung: false },
  { titel: "Wann darf Muster nicht angewendet werden?", text: "b", warnung: true },
  { titel: "Wann ist bei der Einnahme von Muster Vorsicht geboten?", text: "c", warnung: false },
  { titel: "Wie verwenden Sie Muster?", text: "d", warnung: false },
  { titel: "Was ist in Muster enthalten?", text: "e", warnung: false },
  { titel: "Zulassungsnummer", text: "f", warnung: false },
  { titel: "Wo erhalten Sie Muster? Welche Packungen sind erhältlich?", text: "g", warnung: false },
  { titel: "Zulassungsinhaberin", text: "h", warnung: false },
];

describe("Abschnitte wählen", () => {
  it("kürzt die Fragen der Packungsbeilage", () => {
    expect(PIL.slice(0, 4).map(kurzname)).toEqual(["Wofür", "Wann nicht", "Vorsicht", "Dosierung"]);
    expect(kurzname({ titel: "Unbekannte Überschrift", text: "", warnung: false })).toBe("Unbekannte Überschrift");
  });

  it("fasst Zusammensetzung, Packung und Verwaltung zusammen und verliert keinen Abschnitt", () => {
    const liste = gruppen(PIL);
    expect(liste.map((g) => g.label)).toEqual(["Wofür", "Wann nicht", "Vorsicht", "Dosierung", "Zusammensetzung und Packung"]);
    expect(liste.flatMap((g) => g.teile)).toHaveLength(PIL.length);
    expect(liste.at(-1).teile.map((t) => t.text)).toEqual(["e", "f", "g", "h"]);
  });

  it("zeigt auf einen Blick Dosierung, Gegenanzeigen und Packung mit dem vollen Text", () => {
    expect(ueberblick(PIL).map((b) => [b.label, b.text])).toEqual([["Dosierung", "d"], ["Wann nicht", "b"], ["Packung", "g"]]);
    expect(ueberblick([{ titel: "Interaktionen", text: "x", warnung: false }])).toEqual([]);
  });

  it("findet dieselben Abschnitte in der Fachinformation", () => {
    const fach = ["Zusammensetzung", "Dosierung/Anwendung", "Kontraindikationen", "Packungen"].map((titel) => ({ titel, text: titel, warnung: false }));
    expect(ueberblick(fach).map((b) => b.titel)).toEqual(["Dosierung/Anwendung", "Kontraindikationen", "Packungen"]);
    expect(gruppen(fach).map((g) => [g.label, g.warnung])).toEqual([["Dosierung/Anwendung", false], ["Kontraindikationen", true], ["Zusammensetzung und Packung", false]]);
    expect(kurzname({ titel: "Warnhinweise und Vorsichtsmassnahmen", text: "", warnung: false })).toBe("Warnhinweise");
  });
});
