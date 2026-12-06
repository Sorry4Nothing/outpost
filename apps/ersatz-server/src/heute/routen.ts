// Lager heute: Programm aus eCamp, Dienste aus Cevi OS, Vorschau für die Startseite
import { z } from "zod";
import type { ModulBauen } from "../modul.ts";
import { verlangt } from "../rechte.ts";
import { DIENSTE, ECAMP, HEUTE } from "./daten.ts";
import { lagertage, programmpunkt, tagesprogramm } from "./ecamp.ts";

const tagFormat = z.iso.date().optional();
const kennung = z.string().regex(/^[a-z0-9-]{1,64}$/);

const NICHTS = { tage: [], heute: null, tag: null, stand: null, tagesverantwortlich: null, punkte: [], dienste: [] };
const fehler = (code: string, meldung: string) => ({ code, meldung });

export const heute: ModulBauen = (sim) => {
  // Uhrzeit und eCamp-Anmeldung stellt die Simulation
  let zeit = "10:00";
  let ecampAngemeldet = false;
  // null: seit dem Holen des Lagers nicht aktualisiert
  let aktualisiert: string | null = null;

  const jetzt = () => `${HEUTE}T${zeit}`;
  const stand = () => aktualisiert ?? sim.status().lager!.synchronisiert;

  return {
    routen(a) {
      a.get("/api/lager/vorschau", verlangt(sim, "koffer.zugang"), (c) => {
        const programm = sim.status().lager && tagesprogramm(ECAMP, HEUTE, jetzt());
        if (!programm) return c.json({ datum: null, tagesverantwortlich: null, punkte: [] });
        // Was läuft und was noch kommt
        const punkte = programm.punkte
          .filter((p) => p.jetzt || p.von >= zeit)
          .slice(0, 3)
          .map((p) => ({ zeit: p.von, titel: p.titel, angabe: p.ort, jetzt: p.jetzt }));
        return c.json({ datum: HEUTE, tagesverantwortlich: programm.tagesverantwortlich, punkte });
      });

      a.get("/api/lager/heute", verlangt(sim, "koffer.zugang"), (c) => {
        const wunsch = tagFormat.safeParse(c.req.query("tag"));
        if (!wunsch.success) return c.json(fehler("EINGABE", "Ungültiger Tag"), 400);
        if (!sim.status().lager) return c.json(NICHTS);
        const tage = lagertage(ECAMP);
        const tag = wunsch.data ?? (tage.includes(HEUTE) ? HEUTE : tage[0]);
        const programm = tagesprogramm(ECAMP, tag, jetzt());
        if (!programm) return c.json(fehler("UNBEKANNT", "Dieser Tag gehört nicht zum Lager"), 404);
        return c.json({ tage, heute: HEUTE, tag, stand: stand(), ...programm, dienste: DIENSTE[tag] ?? [] });
      });

      a.get("/api/lager/programm/:id", verlangt(sim, "koffer.zugang"), (c) => {
        const id = kennung.safeParse(c.req.param("id"));
        const punkt = sim.status().lager && id.success && programmpunkt(ECAMP, id.data);
        if (!punkt) return c.json(fehler("UNBEKANNT", "Diesen Programmpunkt gibt es nicht"), 404);
        return c.json({ ...punkt, stand: stand() });
      });

      // Holt nur das Programm aus eCamp, Cevi OS wird dabei nicht abgeglichen
      a.post("/api/lager/programm/aktualisieren", verlangt(sim, "ecamp.aktualisieren"), (c) => {
        if (!sim.status().lager) return c.json(fehler("KEIN_LAGER", "Kein Lager geladen"), 409);
        if (sim.netzStand().netz === "keins") return c.json(fehler("KEIN_INTERNET", "Kein Internet"), 409);
        if (!ecampAngemeldet) return c.json(fehler("ECAMP_ANMELDUNG", "Bei eCamp nicht angemeldet"), 409);
        aktualisiert = new Date(`${jetzt()}:00+02:00`).toISOString();
        return c.json({ stand: aktualisiert });
      });
    },
    knoepfe: {
      "Uhrzeit 10:00": () => (zeit = "10:00"),
      "Uhrzeit 12:30": () => (zeit = "12:30"),
      "eCamp angemeldet": () => (ecampAngemeldet = true),
      "eCamp abgemeldet": () => (ecampAngemeldet = false),
    },
    stand: () => `Im Programm ist es ${zeit} Uhr, eCamp ${ecampAngemeldet ? "angemeldet" : "abgemeldet"}`,
    lagerWeg() {
      aktualisiert = null;
      ecampAngemeldet = false;
    },
  };
};
