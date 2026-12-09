// Wer antwortet: Beispielantworten (Standard) oder Ollama (ollama.ts). Beispieldaten, alle Namen sind erfunden.
import { setTimeout as warte } from "node:timers/promises";
import { DIENSTE, HEUTE } from "../heute/daten.ts";

export type Quelle = { titel: string; pfad: string };
// Ein Stück Wissen aus einem Modul. Ohne Text zählt nur die Quelle.
export type Auszug = { text: string; quelle?: Quelle };
// Was das Modell zusätzlich zur Frage bekommt, nach den Rechten der fragenden Person
// «direkt»: Die Antwort steht schon fest, das Modell wird nicht gefragt
export type Kontext = { lager: string; ausschnitte: string; quellen: Quelle[]; direkt?: string };
// «messwerte»: Zeiten und Zahlen aus der Antwort des Modells, der Server schreibt sie ins Log (nie Frage oder Antwort)
export type Antwort = { quellen: Quelle[]; teile: AsyncIterable<string>; messwerte?: Record<string, number> };
export type Antwortgeber = (
  frage: string,
  bisher: { frage: string; antwort: string }[],
  signal: AbortSignal,
  // false: Das Lager wurde ohne Programm geholt
  mitProgramm: boolean,
  // Baut den Kontext erst beim Aufruf: Die Beispielantworten brauchen ihn nie
  kontext: () => Promise<Kontext>,
) => Antwort | Promise<Antwort>;

// Dieselben Dienste wie unter «Lager heute»
const nachtwache = DIENSTE[HEUTE].find((d) => d.name === "Nachtwache")!.personen.replace(", ", " und ");

// Alles hier dürfen alle mit «koffer.zugang» sehen. Gesundheitsangaben kommen nie in eine Antwort.
type Beispiel = { passt: RegExp; text: string; quellen: Quelle[]; ohneProgramm?: { text?: string; quellen: Quelle[] } };
const BEISPIELE: Beispiel[] = [
  {
    passt: /allerg|medikament|gesundheit|krank|impf/i,
    text: "Gesundheitsangaben nenne ich hier nicht. Sie stehen im Notfallblatt unter «Notfall». Öffnen kann es, wer das Recht dazu hat.",
    quellen: [{ titel: "Notfall", pfad: "/notfall" }],
  },
  {
    passt: /nachtwache/i,
    text: `Heute haben ${nachtwache} Nachtwache.`,
    quellen: [
      { titel: "Dienste, Nachtwache", pfad: "/heute" },
      { titel: "Lager heute", pfad: "/heute" },
    ],
    // Die Seite «Lager heute» fehlt dann
    ohneProgramm: { quellen: [] },
  },
  {
    passt: /programm|heute|zmittag|mittagessen/i,
    text: "Um 09:30 beginnt der Postenlauf der Gruppen A bis D im Wald oberhalb des Lagerplatzes. Um 12:00 gibt es Mittagessen, um 14:00 ist Bachstauen.",
    quellen: [{ titel: "Lager heute", pfad: "/heute" }],
    ohneProgramm: { text: "Das Lager wurde ohne Programm aus eCamp geholt. Programmpunkte kenne ich deshalb nicht.", quellen: [] },
  },
  {
    passt: /reis/i,
    text: "Weisser Reis braucht je nach Sorte 15 bis 20 Minuten, auch für 40 Personen. Länger dauert nur, bis das Wasser kocht. Schau auf die Packung.",
    quellen: [],
  },
];
const SONST = "Dazu finde ich nichts im Koffer. Frag zum Beispiel: «Wer hat heute Nachtwache?»";

// Wort für Wort, damit sich die Oberfläche wie bei einem Modell verhält
export async function* woerter(text: string, signal: AbortSignal) {
  for (const wort of text.split(/(?<= )/)) {
    await warte(40, undefined, { signal });
    yield wort;
  }
}

export const beispiele: Antwortgeber = (frage, _bisher, signal, mitProgramm) => {
  let treffer = BEISPIELE.find((b) => b.passt.test(frage));
  if (treffer && !mitProgramm) treffer = { ...treffer, ...treffer.ohneProgramm };
  return { quellen: treffer?.quellen ?? [], teile: woerter(treffer?.text ?? SONST, signal) };
};
