// Was der Vertragstest für eine Route braucht. Jedes Modul legt eine eigene Datei <modul>.ts in diesen Ordner.
import type { app } from "../../src/app.ts";
import type { simulation } from "../../src/simulation.ts";

export type Fall = {
  // Aufzurufender Pfad, mit eingesetzten Pfadparametern und Query
  pfad?: string;
  body?: unknown;
  // Was vor einem erfolgreichen Aufruf passiert sein muss (läuft nach der Anmeldung)
  vorher?: (sim: ReturnType<typeof simulation>, a: ReturnType<typeof app>, cookie: string) => unknown;
  // Status für Berechtigte, wenn kein Lager geladen ist und die Route dann nicht gelingen soll
  ohneLager?: number;
};

// Schlüssel wie im Vertrag: «GET /api/lager/programm/{id}»
export type Faelle = Record<string, Fall>;
