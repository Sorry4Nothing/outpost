// Beispieldaten. Alle Namen sind erfunden.
export type Rolle = "entwickler" | "lagerleitung" | "sonderzugriff" | "leitung";

export type Person = {
  id: string;
  name: string;
  funktion: string;
  rollen: Rolle[];
  // «Koffer-Zugang» im Lager; Entwickler haben ihn immer, auch ohne Lager
  kofferZugang: boolean;
};

export const PERSONEN: Person[] = [
  { id: "dachs", name: "Dachs", funktion: "Entwickler", rollen: ["entwickler"], kofferZugang: true },
  { id: "fuchs", name: "Fuchs", funktion: "Lagerleitung", rollen: ["lagerleitung"], kofferZugang: true },
  { id: "specht", name: "Specht", funktion: "Lagersanität", rollen: ["leitung", "sonderzugriff"], kofferZugang: true },
  { id: "luchs", name: "Luchs", funktion: "Sicherheit", rollen: ["leitung"], kofferZugang: true },
  { id: "biber", name: "Biber", funktion: "Küche", rollen: ["leitung"], kofferZugang: false },
];

export const LAGER = { name: "Sommerlager 2027", tag: 3, tage: 10, teilnehmende: 34 };
