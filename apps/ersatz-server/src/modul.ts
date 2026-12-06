// Ein Modul des Ersatz-Servers: eigene Routen und eigener Zustand, je Simulation einmal gebaut
import type { Hono } from "hono";
import type { Kern } from "./simulation.ts";

export type Modul = {
  // Routen registrieren; Rechte immer mit verlangt(sim, "<recht>")
  routen(a: Hono): void;
  // Knöpfe unter /sim: Beschriftung und was sie tun
  knoepfe?: Record<string, () => void>;
  // Kurzer Stand neben den Knöpfen unter /sim
  stand?(): string;
  // Die Sync-Taste wurde gedrückt
  sync?(): void;
  // Jemand hat sich angemeldet oder der Koffer fährt herunter: offene Freigaben verfallen
  angemeldet?(): void;
  heruntergefahren?(): void;
  // Alles löschen, was zum Lager gehört (Rückgabe, Verwerfen)
  lagerWeg?(): void;
};

export type ModulBauen = (sim: Kern) => Modul;
