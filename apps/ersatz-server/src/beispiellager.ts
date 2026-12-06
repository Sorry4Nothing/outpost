// Beispieldaten. Alle Namen sind erfunden.
import type { Recht, Rolle } from "./rechte.ts";

export type Person = {
  id: string;
  name: string;
  funktion: string;
  rolle: Rolle;
  // Im Lager einzeln vergebene Rechte
  imLager?: Recht[];
};

export const PERSONEN: Person[] = [
  { id: "dachs", name: "Dachs", funktion: "Entwickler", rolle: "entwickler" },
  { id: "fuchs", name: "Fuchs", funktion: "Lagerleitung", rolle: "lagerleitung" },
  { id: "specht", name: "Specht", funktion: "Lagersanität", rolle: "mitglied", imLager: ["koffer.zugang", "gesundheit.lesen"] },
  { id: "luchs", name: "Luchs", funktion: "Sicherheit", rolle: "mitglied", imLager: ["koffer.zugang"] },
  { id: "biber", name: "Biber", funktion: "Küche", rolle: "mitglied" },
];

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
