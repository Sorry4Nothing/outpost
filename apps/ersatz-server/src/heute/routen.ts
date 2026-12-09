// Lager heute: Programm aus eCamp, Dienste aus Cevi OS, Vorschau für die Startseite
import { z } from "zod";
import { istOffen } from "../anbindung.ts";
import { PROGRAMM } from "../ki/frage.ts";
import type { ModulBauen } from "../modul.ts";
import { verlangt } from "../rechte.ts";
import { DIENSTE, ECAMP, HEUTE } from "./daten.ts";
import { lagertage, programmpunkt, tagesprogramm } from "./ecamp.ts";

const tagFormat = z.iso.date().optional();
const kennung = z.string().regex(/^[a-z0-9-]{1,64}$/);

const NICHTS = { tage: [], heute: null, tag: null, stand: null, tagesverantwortlich: null, punkte: [], dienste: [] };
const fehler = (code: string, meldung: string) => ({ code, meldung });

export const heute: ModulBauen = (sim) => {
  // Die Uhrzeit stellt die Simulation
  let zeit = "10:00";
  // null: seit dem Holen des Lagers nicht aktualisiert
  let aktualisiert: string | null = null;

  const jetzt = () => `${HEUTE}T${zeit}`;
  const stand = () => aktualisiert ?? sim.status().lager!.synchronisiert;
  // Ein Lager, das ohne Programm geholt wurde, hat hier nichts zu zeigen
  const mitProgramm = () => sim.status().lager !== null && sim.status().lager!.programm !== false;
  // Was vor jedem Abruf bei eCamp stimmen muss
  const abrufHindernis = () => {
    if (!sim.status().lager) return fehler("KEIN_LAGER", "Kein Lager geladen");
    if (!mitProgramm()) return fehler("KEIN_PROGRAMM", "Das Lager wurde ohne Programm geholt");
    if (sim.netzStand().netz === "keins") return fehler("KEIN_INTERNET", "Kein Internet");
    return null;
  };

  return {
    // Wie /api/lager/heute: alle mit Zugang, solange das Lager ein Programm hat und es angebunden ist
    ki(_person, frage) {
      if (!PROGRAMM.test(frage) || !mitProgramm() || istOffen(sim.offen, "/api/lager/heute")) return [];
      const programm = tagesprogramm(ECAMP, HEUTE, jetzt());
      if (!programm) return [];
      const punkte = programm.punkte.map((p) => `${p.von}–${p.bis} ${p.titel}${p.ort ? ` (${p.ort})` : ""}${p.jetzt ? ", läuft jetzt" : ""}`);
      const dienste = (DIENSTE[HEUTE] ?? []).map((d) => `${d.name}: ${d.personen}`);
      const text = [
        `Programm heute, ${HEUTE}, es ist ${zeit} Uhr:`,
        ...punkte,
        programm.tagesverantwortlich ? `Tagesverantwortlich: ${programm.tagesverantwortlich}` : "",
        dienste.length ? `Dienste: ${dienste.join("; ")}` : "",
      ];
      return [{ text: text.filter(Boolean).join("\n"), quelle: { titel: "Lager heute", pfad: "/heute" } }];
    },
    routen(a) {
      a.get("/api/lager/vorschau", verlangt(sim, "koffer.zugang"), (c) => {
        const programm = mitProgramm() && tagesprogramm(ECAMP, HEUTE, jetzt());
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
        if (!mitProgramm()) return c.json(NICHTS);
        const tage = lagertage(ECAMP);
        const tag = wunsch.data ?? (tage.includes(HEUTE) ? HEUTE : tage[0]);
        const programm = tagesprogramm(ECAMP, tag, jetzt());
        if (!programm) return c.json(fehler("UNBEKANNT", "Dieser Tag gehört nicht zum Lager"), 404);
        return c.json({ tage, heute: HEUTE, tag, stand: stand(), ...programm, dienste: DIENSTE[tag] ?? [] });
      });

      a.get("/api/lager/programm/:id", verlangt(sim, "koffer.zugang"), (c) => {
        const id = kennung.safeParse(c.req.param("id"));
        const punkt = mitProgramm() && id.success && programmpunkt(ECAMP, id.data);
        if (!punkt) return c.json(fehler("UNBEKANNT", "Diesen Programmpunkt gibt es nicht"), 404);
        return c.json({ ...punkt, stand: stand() });
      });

      // Steht für die Rückkehr aus der eCamp-Seite; das echte Backend sieht die Anmeldung selbst
      a.post("/api/lager/programm/ecamp-anmeldung", verlangt(sim, "ecamp.aktualisieren"), (c) => {
        const hindernis = abrufHindernis();
        if (hindernis) return c.json(hindernis, 409);
        if (sim.ecamp.schlaegtFehl) {
          return c.json(fehler("ECAMP_FEHLGESCHLAGEN", "Die Anmeldung bei eCamp hat nicht geklappt"), 422);
        }
        sim.ecamp.angemeldet = true;
        return c.json({ angenommen: true });
      });

      // Holt nur das Programm aus eCamp, Cevi OS wird dabei nicht abgeglichen
      a.post("/api/lager/programm/aktualisieren", verlangt(sim, "ecamp.aktualisieren"), (c) => {
        const hindernis = abrufHindernis();
        if (hindernis) return c.json(hindernis, 409);
        if (!sim.ecamp.angemeldet) return c.json(fehler("ECAMP_ANMELDUNG", "Bei eCamp nicht angemeldet"), 409);
        sim.ecamp.angemeldet = false;
        aktualisiert = new Date(`${jetzt()}:00+02:00`).toISOString();
        return c.json({ stand: aktualisiert });
      });
    },
    knoepfe: {
      "Uhrzeit 10:00": () => (zeit = "10:00"),
      "Uhrzeit 12:30": () => (zeit = "12:30"),
      "eCamp angemeldet": () => (sim.ecamp.angemeldet = true),
      "eCamp abgemeldet": () => (sim.ecamp.angemeldet = false),
    },
    stand: () => `Im Programm ist es ${zeit} Uhr, eCamp ${sim.ecamp.angemeldet ? "angemeldet" : "abgemeldet"}`,
    lagerWeg() {
      aktualisiert = null;
      sim.ecamp.angemeldet = false;
    },
  };
};
