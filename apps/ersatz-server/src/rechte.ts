// Einzige Quelle für Rollen und Rechte. Die Oberfläche bekommt die Rechte über GET /api/koffer/ich.
// Vorschlag für den Rechtekatalog in Cevi OS.
import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";

export const RECHTE = [
  "koffer.zugang", // anmelden und alles, was kein eigenes Recht braucht
  "gesundheit.lesen", // Notfallblatt, Medikamentenabgabe
  "ecamp.aktualisieren",
  "finger.verwalten", // im geladenen Lager
  "lager.zurueckgeben",
  "system.verwalten", // System anzeigen, neu starten
  "entwickler", // Lager verwerfen, Finger ohne Lager, Systemupdate, WLAN-Passwort, Entwicklermodus
] as const;

export type Recht = (typeof RECHTE)[number];
export type Rolle = "entwickler" | "lagerleitung" | "mitglied";

// Eintrag im geladenen Lager, so wie ihn Cevi OS liefert (lager_mitglied)
export type ImLager = { rolle: "lagerleitung" | "leitung" | "team" | "lesen"; sanitaet: boolean };

// Wird bei jedem Aufruf neu berechnet. «imLager» fehlt, wenn die Person nicht im Lager oder keines geladen ist.
// Abteilungsleitung zählt nicht: Sie hat am Koffer keinen Sonderzugang.
export function rechteVon(entwickler: boolean, imLager?: ImLager): Recht[] {
  if (entwickler) return [...RECHTE];
  if (!imLager) return [];
  if (imLager.rolle === "lagerleitung") return RECHTE.filter((r) => r !== "entwickler");
  return imLager.sanitaet ? ["koffer.zugang", "gesundheit.lesen"] : ["koffer.zugang"];
}

export const SITZUNG = "sitzung";

export type Ich = { id: string; name: string; funktion: string; rolle: Rolle; rechte: Recht[] };

// Vor jede geschützte Route: ohne Sitzung 401, ohne Recht 403. Die Person liegt danach in c.var.person.
export const verlangt = (sim: { person(kennung?: string): Ich | null }, recht: Recht) =>
  createMiddleware<{ Variables: { person: Ich } }>(async (c, next) => {
    const person = sim.person(getCookie(c, SITZUNG));
    if (!person) return c.json({ code: "NICHT_ANGEMELDET", meldung: "Niemand ist angemeldet" }, 401);
    if (!person.rechte.includes(recht)) return c.json({ code: "KEIN_RECHT", meldung: "Dafür fehlt dir das Recht" }, 403);
    c.set("person", person);
    await next();
  });
