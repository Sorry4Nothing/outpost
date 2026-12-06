// Lager heute: bisher nur die Vorschau der Startseite, Issue #5 baut den Rest
import type { ModulBauen } from "../modul.ts";
import { verlangt } from "../rechte.ts";
import { HEUTE } from "./daten.ts";

const NICHTS = { datum: null, tagesverantwortlich: null, punkte: [] };

export const heute: ModulBauen = (sim) => ({
  routen(a) {
    a.get("/api/lager/vorschau", verlangt(sim, "koffer.zugang"), (c) => c.json(sim.status().lager ? HEUTE : NICHTS));
  },
});
