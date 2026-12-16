// Lager holen im Echtbetrieb: Auswahl und Mitglieder aus Cevi OS, gleiche Routen wie die Simulation.
// Danach frischt der Koffer im Hintergrund auf, was er selbst kann (Karte, Medikamente, Wikipedia-Stand, siehe
// auffrischen.ts); jeder Schritt hat seinen eigenen, ehrlichen Zustand. Programm und Teilnehmende holt er noch nicht.
import { z } from "zod";
import type { ModulBauen } from "../modul.ts";
import type { GeholtesLager } from "../personen.ts";
import type { Ergebnis } from "./auffrischen.ts";
import { FREIGABE_S } from "../zeiten.ts";

const auftrag = z.strictObject({ lager: z.string().min(1).max(40), weglassen: z.boolean().optional() });
const fehler = (code: string, meldung: string) => ({ code, meldung });
const OHNE_TASTE = fehler("KEINE_TASTE", "Drücke zuerst die Sync-Taste am Koffer");
const GESPERRT = fehler("GESPERRT", "Es ist schon ein Lager geladen");
const KEIN_NETZ = fehler("KEIN_NETZ", "Der Koffer hat kein Netz");

type Zeile = {
  titel: string;
  kurz: string;
  text: string;
  zustand: "wartet" | "laeuft" | "fertig" | "uebersprungen" | "fehler";
  anteil?: number;
  // Geschätzte Restzeit dieses Schritts
  rest: number;
  hinweis?: string;
};
// Das Auffrischen nach dem Holen der Mitglieder
type Lauf = { zeilen: Zeile[]; abbruch: AbortController; laeuft: boolean };

export const lagerHolenEcht: ModulBauen = (sim) => {
  const cevi = sim.cevi!;
  // Zeitpunkt der letzten Sync-Taste oder Aktion im Ablauf; null: nicht offen
  let taste: number | null = null;
  // Das eben geholte Lager, für die Meldung «ist auf dem Koffer»
  let geholt: { id: string; name: string; anzahl: number } | null = null;
  let lauf: Lauf | null = null;

  const beenden = () => {
    lauf?.abbruch.abort();
    lauf = null;
    geholt = null;
  };
  const vergessen = () => {
    taste = null;
    beenden();
  };
  function offen() {
    // Während des Auffrischens bleibt der Ablauf offen, auch wenn es länger dauert als die Freigabe
    if (taste !== null && !lauf?.laeuft && Date.now() - taste >= FREIGABE_S * 1000) vergessen();
    return taste !== null;
  }

  // Die Schritte nach den Mitgliedern laufen nebeneinander im Hintergrund; keiner bricht das Lager oder einen anderen ab
  function auffrischen(lager: GeholtesLager) {
    const schritte = sim.auffrischen ?? [];
    if (!schritte.length) return;
    const zeilen: Zeile[] = [
      { titel: "Mitglieder und Rollen", kurz: "Mitglieder", text: `${lager.mitglieder.length} im Lager`, zustand: "fertig", rest: 0 },
      ...schritte.map((s): Zeile => ({ titel: s.titel, kurz: s.kurz, text: "Wartet", zustand: "wartet", rest: 0 })),
    ];
    const dieses: Lauf = { zeilen, abbruch: new AbortController(), laeuft: true };
    lauf = dieses;
    void Promise.all(
      schritte.map(async (s, i) => {
        const z = zeilen[i + 1];
        z.zustand = "laeuft";
        z.text = "Läuft";
        let e: Ergebnis;
        try {
          e = await s.lauf(lager, dieses.abbruch.signal, (f) => {
            if (f.anteil !== undefined) z.anteil = f.anteil;
            if (f.text) z.text = f.text;
            if (f.restSekunden !== undefined) z.rest = f.restSekunden;
          });
        } catch (fehlgeschlagen) {
          // Auch das ist ein Zustand und kein Absturz; nur die Meldung ins Journal, sie enthält keine Adresse von Cevi OS
          if (!dieses.abbruch.signal.aborted) console.error(`Lager holen: ${s.id}: ${(fehlgeschlagen as Error).message}`);
          e = { zustand: "fehler", text: dieses.abbruch.signal.aborted ? "Abgebrochen" : "Unerwartet fehlgeschlagen", hinweis: true };
        }
        Object.assign(z, { zustand: e.zustand, text: e.text, anteil: undefined, rest: 0, hinweis: e.hinweis ? (e.hinweisText ?? e.text) : undefined });
        // Hat der Server eine Datei neu geschrieben, öffnen die Module sie neu
        if (e.zustand === "fertig") {
          try {
            sim.nachgeladen(s.id);
          } catch (f) {
            console.error(`Lager holen: ${s.id} nicht neu geladen: ${(f as Error).message}`);
          }
        }
      }),
    ).then(() => {
      dieses.laeuft = false;
      if (lauf === dieses) taste = Date.now();
    });
  }
  const keinNetz = () => sim.netzStand().netz === "keins";
  // Nur der Fehlercode ins Journal: Die Meldung dazu kann die Adresse enthalten
  const ohneCevi = (grund: unknown) => {
    const e = grund as Error & { cause?: { code?: string } };
    console.error(`Lager holen: ${e.message} ${e.cause?.code ?? ""}`);
    return fehler("CEVI", "Cevi OS ist nicht erreichbar");
  };
  const antwort = () => {
    const zeilen = geholt ? (lauf?.zeilen ?? [{ titel: "Mitglieder und Rollen", kurz: "Mitglieder", text: `${geholt.anzahl} im Lager`, zustand: "fertig" as const, rest: 0 }]) : [];
    const laeuft = Boolean(geholt && lauf?.laeuft);
    const erledigt = (z: Zeile) => (z.zustand === "laeuft" ? (z.anteil ?? 0) : z.zustand === "wartet" ? 0 : 1);
    return {
      taste: offen(),
      phase: !geholt ? "keine" : laeuft ? "laeuft" : "fertig",
      lager: geholt && { id: geholt.id, name: geholt.name },
      geladen: geholt !== null,
      prozent: !geholt ? 0 : laeuft ? Math.min(99, Math.floor((100 * zeilen.reduce((s, z) => s + erledigt(z), 0)) / zeilen.length)) : 100,
      restSekunden: laeuft ? Math.round(Math.max(...zeilen.map((z) => z.rest))) : 0,
      schritte: zeilen.map(({ titel, kurz, text, zustand, anteil }) => ({ titel, kurz, text, zustand, ...(zustand === "laeuft" && anteil !== undefined ? { anteil } : {}) })),
      hinweise: zeilen.filter((z) => z.hinweis).map((z) => ({ titel: z.titel, text: z.hinweis! })),
    };
  };

  return {
    led() {
      if (lauf?.laeuft) return "laeuft";
      return offen() && lauf?.zeilen.some((z) => z.zustand === "fehler") ? "fehler" : null;
    },
    sync() {
      beenden();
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
          const gespeichert = { ...l, geholt: new Date().toISOString(), mitglieder };
          sim.personen.lagerSpeichern(gespeichert);
          geholt = { id: l.id, name: l.titel, anzahl: mitglieder.length };
          auffrischen(gespeichert);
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
