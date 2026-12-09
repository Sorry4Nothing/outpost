// Lager holen im Echtbetrieb: Auswahl und Mitglieder aus Cevi OS, gleiche Routen wie die Simulation.
// Programm, Teilnehmende, Wikipedia und Karten holt der Koffer noch nicht.
import { z } from "zod";
import type { ModulBauen } from "../modul.ts";

const auftrag = z.strictObject({ lager: z.string().min(1).max(40), weglassen: z.boolean().optional() });
const fehler = (code: string, meldung: string) => ({ code, meldung });
const OHNE_TASTE = fehler("KEINE_TASTE", "Drücke zuerst die Sync-Taste am Koffer");
const GESPERRT = fehler("GESPERRT", "Es ist schon ein Lager geladen");
const KEIN_NETZ = fehler("KEIN_NETZ", "Der Koffer hat kein Netz");
const HINWEIS = {
  titel: "Noch nicht angebunden",
  text: "Programm, Teilnehmende, Gesundheitsangaben, Wikipedia und Karten holt der Koffer noch nicht.",
};

export const lagerHolenEcht: ModulBauen = (sim) => {
  const cevi = sim.cevi!;
  // Zeitpunkt der letzten Sync-Taste oder Aktion im Ablauf; null: nicht offen
  let taste: number | null = null;
  // Das eben geholte Lager, für die Meldung «ist auf dem Koffer»
  let geholt: { id: string; name: string; anzahl: number } | null = null;

  const vergessen = () => {
    taste = null;
    geholt = null;
  };
  function offen() {
    if (taste !== null && Date.now() - taste >= sim.status().schwarzNach * 1000) vergessen();
    return taste !== null;
  }
  const keinNetz = () => sim.netzStand().netz === "keins";
  // Nur der Fehlercode ins Journal: Die Meldung dazu kann die Adresse enthalten
  const ohneCevi = (grund: unknown) => {
    const e = grund as Error & { cause?: { code?: string } };
    console.error(`Lager holen: ${e.message} ${e.cause?.code ?? ""}`);
    return fehler("CEVI", "Cevi OS ist nicht erreichbar");
  };
  const antwort = () => ({
    taste: offen(),
    phase: geholt ? "fertig" : "keine",
    lager: geholt && { id: geholt.id, name: geholt.name },
    geladen: geholt !== null,
    prozent: geholt ? 100 : 0,
    restSekunden: 0,
    schritte: geholt
      ? [{ titel: "Mitglieder und Rollen", kurz: "Mitglieder", text: `${geholt.anzahl} im Lager`, zustand: "fertig" }]
      : [],
    hinweise: geholt ? [HINWEIS] : [],
  });

  return {
    sync() {
      geholt = null;
      taste = Date.now();
    },
    angemeldet() {
      taste = null;
    },
    heruntergefahren: vergessen,
    lagerWeg: vergessen,
    routen(a) {
      a.get("/api/lager-holen/auswahl", async (c) => {
        if (!offen()) return c.json(OHNE_TASTE, 409);
        if (sim.status().lager) return c.json(GESPERRT, 409);
        if (keinNetz()) return c.json(KEIN_NETZ, 409);
        try {
          const lager = await cevi.lager();
          return c.json({
            lager: lager.map((l) => ({ id: l.id, name: l.titel, von: l.von, bis: l.bis, teilnehmende: null, leitende: null })),
          });
        } catch (e) {
          return c.json(ohneCevi(e), 502);
        }
      });

      a.get("/api/lager-holen/lauf", (c) => c.json(antwort()));

      a.post("/api/lager-holen/start", async (c) => {
        const eingabe = auftrag.safeParse(await c.req.json().catch(() => null));
        if (!eingabe.success) return c.json(fehler("EINGABE", "Ungültige Eingabe"), 400);
        if (!offen()) return c.json(OHNE_TASTE, 409);
        if (sim.status().lager) return c.json(GESPERRT, 409);
        if (keinNetz()) return c.json(KEIN_NETZ, 409);
        taste = Date.now();
        try {
          const l = (await cevi.lager()).find((x) => x.id === eingabe.data.lager);
          if (!l) return c.json(fehler("UNBEKANNT", "Dieses Lager ist nicht mehr freigegeben"), 404);
          const mitglieder = await cevi.mitglieder(l.id);
          sim.personen.lagerSpeichern({ ...l, geholt: new Date().toISOString(), mitglieder });
          geholt = { id: l.id, name: l.titel, anzahl: mitglieder.length };
        } catch (e) {
          return c.json(ohneCevi(e), 502);
        }
        return c.json(antwort());
      });

      a.post("/api/lager-holen/abbrechen", (c) => {
        vergessen();
        return c.json(antwort());
      });

      // Verwerfen: Es zählt allein der Finger auf dem Sensor, keine Sitzung
      a.delete("/api/lager", (c) => {
        const gelesen = sim.fingerLesen();
        if (!gelesen) return c.json(fehler("KEIN_FINGER", "Kein Finger auf dem Sensor"), 401);
        if (!gelesen.person) return c.json(fehler("NICHT_ERKANNT", "Fingerabdruck nicht erkannt"), 401);
        if (!gelesen.person.entwickler) return c.json(fehler("KEIN_RECHT", "Dieser Finger hat kein Entwickler-Recht"), 403);
        if (!offen() || geholt) return c.json(OHNE_TASTE, 409);
        if (!sim.status().lager) return c.json(fehler("KEIN_LAGER", "Es ist kein Lager geladen"), 409);
        sim.setzeLager(null);
        taste = Date.now();
        return c.json({ angenommen: true });
      });
    },
  };
};
