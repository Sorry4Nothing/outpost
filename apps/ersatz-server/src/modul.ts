// Ein Modul des Ersatz-Servers: eigene Routen und eigener Zustand, je Simulation einmal gebaut
import type { Hono } from "hono";
import type { Auszug } from "./ki/antworten.ts";
import type { Ich } from "./rechte.ts";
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
  // Was die LED der Sync-Taste wegen dieses Moduls zeigen soll
  led?(): "laeuft" | "fehler" | null;
  // Jemand hat sich angemeldet oder der Koffer fährt herunter: offene Freigaben verfallen
  angemeldet?(): void;
  heruntergefahren?(): void;
  // Alles löschen, was zum Lager gehört (Rückgabe, Verwerfen)
  lagerWeg?(): void;
  // Was die KI zu dieser Frage aus diesem Modul wissen darf: nur, was die Person auch in den Bildschirmen sieht
  // (dieselbe Regel wie die Routen). Was sie nicht sehen darf, gibt das Modul nie heraus; das Modell prüft nichts.
  ki?(person: Ich, frage: string, signal: AbortSignal): Promise<Auszug[]> | Auszug[];
};

export type ModulBauen = (sim: Kern) => Modul;
