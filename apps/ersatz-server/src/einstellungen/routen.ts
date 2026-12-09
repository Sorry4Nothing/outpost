// Einstellungen: WLAN des Koffers, Fingerabdrücke, Handys, Lager, System
import type { Context } from "hono";
import qrcode from "qrcode-generator";
import { z } from "zod";
import type { ModulBauen } from "../modul.ts";
import { PERSONEN } from "../ki/frage.ts";
import { type Ich, verlangt } from "../rechte.ts";
import { AUFNAHMEN } from "../sensor/treiber.ts";
import { AP, handys, SYSTEM, UEBERGABE } from "./daten.ts";

// WPA2-Passwort: 8 bis 63 druckbare ASCII-Zeichen
const neuesPasswort = z.strictObject({ passwort: z.string().regex(/^[\x20-\x7e]{8,63}$/) });
const aufnahme = z.strictObject({ person: z.string().max(64), aufnahme: z.int().min(1).max(AUFNAHMEN) });
const suche = z.string().trim().min(2).max(50);

// Was der echte Sensor statt «ok» melden kann
const MISSLUNGEN = {
  zeit: [409, "REIHENFOLGE", "Das Erfassen beginnt von vorne"],
  nochmals: [422, "NOCHMALS", "Die Aufnahmen passen nicht zusammen"],
  belegt: [422, "BELEGT", "Dieser Finger ist schon erfasst"],
} as const;

// Inhalt eines WLAN-QR-Codes; \ ; , " : haben darin eine Bedeutung und werden maskiert
export function wlanText(ssid: string, passwort: string) {
  const maske = (t: string) => t.replace(/[\\;,":]/g, "\\$&");
  return `WIFI:T:WPA;S:${maske(ssid)};P:${maske(passwort)};;`;
}

function qrBild(text: string) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createDataURL(4);
}

const eingabeFehler = (c: Context) => c.json({ code: "EINGABE", meldung: "Ungültige Eingabe" }, 400);

export const einstellungen: ModulBauen = (sim) => {
  const ap = { ...AP };
  let laufend: { wer: string; person: string; anzahl: number } | null = null;
  let zuletzt = "";

  const eintrag = (p: ReturnType<typeof sim.personen.alle>[number]) => ({
    id: p.id,
    name: p.ceviName ? `${p.name} «${p.ceviName}»` : p.name,
    angabe: sim.ich(p.id)?.funktion ?? (sim.status().lager ? "nicht im Lager" : ""),
    finger: p.finger,
  });

  // Wen diese Person sehen und erfassen darf. Entwickler erfasst nur ein Entwickler: Sonst könnte jemand
  // den eigenen Finger unter deren Namen speichern und bekäme alle Rechte.
  const sichtbar = (ich: Ich) => sim.personen.alle().filter((p) => !p.entwickler || ich.rechte.includes("entwickler"));

  // Wer im Lager ist, soweit diese Person es sehen darf: Mit Lager alle mit Zugang zum Koffer, ohne Lager alle mit Fingerabdruck
  const imLager = (ich: Ich) =>
    sichtbar(ich).filter((p) => (sim.status().lager !== null ? sim.ich(p.id) !== null : p.finger));

  return {
    // Die Zahlen stehen in der Übersicht der KI; Namen und Rollen nur mit demselben Recht wie die Liste der Fingerabdrücke
    ki(person, frage) {
      if (!PERSONEN.test(frage)) return [];
      const quelle = { titel: "Einstellungen, Lager", pfad: "/einstellungen" };
      if (!person.rechte.includes("finger.verwalten")) {
        return [{ text: "Du darfst dieser Person keine Namen und Rollen einzelner Personen nennen, nur die Zahlen aus den Angaben zum Lager.", quelle }];
      }
      const liste = imLager(person).map((p) => eintrag(p));
      const zeilen = liste.slice(0, 25).map((e) => `${e.name}: ${e.angabe}`);
      if (liste.length > 25) zeilen.push(`und ${liste.length - 25} weitere`);
      return [{ text: `Personen im Lager mit Rolle:\n${zeilen.join("\n")}`, quelle }];
    },
    // Leer, damit /sim den Stand zeigt
    knoepfe: {},
    stand: () => zuletzt,
    routen(a) {
      // Passwort und QR-Code gibt es nur mit Anmeldung, nie über das offene /api/netz
      const apAntwort = () => ({ ...ap, qr: qrBild(wlanText(ap.ssid, ap.passwort)) });
      a.get("/api/netz/ap", verlangt(sim, "koffer.zugang"), (c) => c.json(apAntwort()));
      a.put("/api/netz/ap", verlangt(sim, "entwickler"), async (c) => {
        const eingabe = neuesPasswort.safeParse(await c.req.json().catch(() => null));
        if (!eingabe.success) return eingabeFehler(c);
        ap.passwort = eingabe.data.passwort;
        // Mit dem alten Passwort fliegen alle Geräte raus
        ap.geraete = 0;
        return c.json(apAntwort());
      });

      // Ohne Lager hat nur der Entwickler «finger.verwalten» (rechte.ts)
      a.get("/api/finger", verlangt(sim, "finger.verwalten"), (c) => {
        return c.json({ personen: imLager(c.var.person).map(eintrag) });
      });
      a.get("/api/finger/konten", verlangt(sim, "finger.verwalten"), (c) => {
        const q = suche.safeParse(c.req.query("q"));
        if (!q.success) return eingabeFehler(c);
        const gesucht = q.data.toLocaleLowerCase("de-CH");
        const treffer = sichtbar(c.var.person).filter((p) =>
          `${p.name} ${p.ceviName ?? ""}`.toLocaleLowerCase("de-CH").includes(gesucht),
        );
        return c.json({ personen: treffer.slice(0, 10).map(eintrag) });
      });
      a.post("/api/finger/erfassen", verlangt(sim, "finger.verwalten"), async (c) => {
        const eingabe = aufnahme.safeParse(await c.req.json().catch(() => null));
        if (!eingabe.success) return eingabeFehler(c);
        const { person, aufnahme: nummer } = eingabe.data;
        if (!sichtbar(c.var.person).some((p) => p.id === person)) {
          return c.json({ code: "UNBEKANNT", meldung: "Diese Person ist nicht auffindbar" }, 404);
        }
        const wer = c.var.person.id;
        const passt = laufend?.wer === wer && laufend.person === person && laufend.anzahl === nummer - 1;
        if (nummer > 1 && !passt) return c.json({ code: "REIHENFOLGE", meldung: "Das Erfassen beginnt von vorne" }, 409);
        const fertig = nummer === AUFNAHMEN;
        if (sim.sensor) {
          const stand = await sim.sensor.aufnahme(person, nummer);
          if (stand !== "ok") {
            laufend = null;
            const [status, code, meldung] = MISSLUNGEN[stand];
            return c.json({ code, meldung }, status);
          }
        } else {
          if (!sim.fingerLesen()) return c.json({ code: "KEIN_FINGER", meldung: "Kein Finger auf dem Sensor" }, 409);
          if (fertig) sim.personen.fingerSpeichern(person);
        }
        laufend = fertig ? null : { wer, person, anzahl: nummer };
        sim.aktiv();
        return c.json({ aufnahme: nummer, von: AUFNAHMEN, fertig });
      });
      a.delete("/api/finger/erfassen", verlangt(sim, "finger.verwalten"), async (c) => {
        laufend = null;
        await sim.sensor?.abbrechen();
        return c.json({ angenommen: true });
      });
      a.delete("/api/finger/:person", verlangt(sim, "finger.verwalten"), async (c) => {
        const id = c.req.param("person");
        // Sonst sperrt sich die letzte Person mit diesem Recht selbst aus
        if (id === c.var.person.id) {
          return c.json({ code: "EIGENER", meldung: "Deinen eigenen Finger kannst du nicht löschen" }, 409);
        }
        if (!sichtbar(c.var.person).some((p) => p.id === id && p.finger)) {
          return c.json({ code: "UNBEKANNT", meldung: "Hier ist kein Fingerabdruck" }, 404);
        }
        if (sim.sensor) await sim.sensor.loeschen(id);
        else sim.personen.fingerLoeschen(id);
        return c.json({ angenommen: true });
      });

      a.get("/api/handys", verlangt(sim, "koffer.zugang"), (c) => c.json({ handys: sim.status().lager ? handys() : [] }));
      a.get("/api/einstellungen/lager", verlangt(sim, "koffer.zugang"), (c) => {
        const lager = sim.status().lager;
        return c.json({ lager: lager && { name: lager.name, ...UEBERGABE } });
      });

      a.get("/api/system", verlangt(sim, "system.verwalten"), (c) => c.json(SYSTEM));
      a.post("/api/system/neustart", verlangt(sim, "system.verwalten"), (c) => {
        zuletzt = "Neu gestartet";
        sim.abmelden();
        return c.json({ angenommen: true }, 202);
      });
      a.post("/api/system/update", verlangt(sim, "entwickler"), (c) => {
        if (sim.status().lager) {
          return c.json({ code: "LAGER_GELADEN", meldung: "Nicht möglich, solange ein Lager geladen ist" }, 409);
        }
        return c.json({ meldung: "Das System ist aktuell." });
      });
      // Zur Bestätigung muss der Finger der angemeldeten Person nochmals auf den Sensor
      a.post("/api/system/entwicklermodus", verlangt(sim, "entwickler"), (c) => {
        const gelesen = sim.fingerLesen();
        if (!gelesen) return c.json({ code: "KEIN_FINGER", meldung: "Kein Finger auf dem Sensor" }, 409);
        if (gelesen.person?.id !== c.var.person.id) {
          return c.json({ code: "FALSCHER_FINGER", meldung: "Das ist nicht dein Finger" }, 422);
        }
        zuletzt = "Entwicklermodus gestartet";
        sim.abmelden();
        return c.json({ angenommen: true }, 202);
      });
    },
  };
};
