// Beispieldaten. Alle Namen sind erfunden.
import type { Person, Speicher } from "./personen.ts";
import type { ImLager } from "./rechte.ts";

const wer = (id: string, name: string, ceviName: string | null = null): Person => ({
  id,
  name,
  ceviName,
  entwickler: id === "dachs",
});

// Alle Konten der Abteilung, wie sie der Abgleich liefert
export const PERSONEN: Person[] = [
  wer("dachs", "Dachs"),
  wer("fuchs", "Fuchs"),
  wer("specht", "Specht"),
  wer("luchs", "Luchs"),
  wer("biber", "Biber"),
  wer("reh", "Reh"),
  wer("kondor", "Konrad Muster", "Kondor"),
  wer("otter", "Olivia Muster", "Otter"),
];

// Wer im Beispiellager ist; jedes geladene Beispiellager hat dieselben Leute
export const MITGLIEDER = new Map<string, ImLager>([
  ["fuchs", { rolle: "lagerleitung", sanitaet: false }],
  ["specht", { rolle: "team", sanitaet: true }],
  ["luchs", { rolle: "team", sanitaet: false }],
  ["reh", { rolle: "team", sanitaet: false }],
]);

// Wer am Anfang schon einen Fingerabdruck hat
export const MIT_FINGER = ["dachs", "fuchs", "specht", "luchs", "biber"];

// Nur ein leerer Speicher wird gefüllt: Erfasste Abdrücke bleiben über einen Neustart
export function mitBeispielen(speicher: Speicher) {
  if (!speicher.alle().length) {
    speicher.abgleichen(PERSONEN);
    for (const id of MIT_FINGER) speicher.fingerSpeichern(id);
  }
  return speicher;
}

export type Lager = {
  name: string;
  tag: number;
  tage: number;
  teilnehmende: number;
  synchronisiert: string;
  // false: ohne Programm aus eCamp geholt
  programm?: boolean;
};

export const LAGER: Lager = {
  name: "Sommerlager 2027",
  tag: 3,
  tage: 10,
  teilnehmende: 34,
  synchronisiert: "2027-07-04T08:12:00+02:00",
};
