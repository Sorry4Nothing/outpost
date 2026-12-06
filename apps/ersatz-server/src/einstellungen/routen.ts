// Einstellungen: WLAN des Koffers, Fingerabdrücke, Handys, Lager, System
import type { Context } from "hono";
import qrcode from "qrcode-generator";
import { z } from "zod";
import { PERSONEN } from "../beispiellager.ts";
import type { ModulBauen } from "../modul.ts";
import { type Ich, rechteVon, verlangt } from "../rechte.ts";
import { AP, handys, KONTEN, MIT_FINGER, SYSTEM, UEBERGABE } from "./daten.ts";

// So oft muss der Finger aufliegen, bis der Abdruck gespeichert ist
const AUFNAHMEN = 4;

// WPA2-Passwort: 8 bis 63 druckbare ASCII-Zeichen
const neuesPasswort = z.strictObject({ passwort: z.string().regex(/^[\x20-\x7e]{8,63}$/) });
const aufnahme = z.strictObject({ person: z.string().max(40), aufnahme: z.int().min(1).max(AUFNAHMEN) });
const suche = z.string().trim().min(2).max(50);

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
  // shortcut: die Simulation meldet auch Personen ohne Eintrag hier an, mit echtem Sensor entfällt das
  const abdruecke = new Set(MIT_FINGER);
  let laufend: { wer: string; person: string; anzahl: number } | null = null;
  let zuletzt = "";

  const eintrag = (p: { id: string; name: string; angabe: string }) => ({
    id: p.id,
    name: p.name,
    angabe: p.angabe,
    finger: abdruecke.has(p.id),
  });

  // Wen diese Person sehen und erfassen darf. Entwickler erfasst nur ein Entwickler: Sonst könnte jemand
  // den eigenen Finger unter deren Namen speichern und bekäme alle Rechte.
  function konten(ich: Ich, online: boolean) {
    const personen = PERSONEN.filter((p) => p.rolle !== "entwickler" || ich.rechte.includes("entwickler")).map((p) => ({
      ...p,
      angabe: p.funktion,
    }));
    return online ? [...personen, ...KONTEN] : personen;
  }
  const online = () => sim.status().netz !== "keins";

  return {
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
        const mitLager = sim.status().lager !== null;
        // Mit Lager alle mit Zugang zum Koffer, ohne Lager alle mit Fingerabdruck
        const personen = konten(c.var.person, true).filter((p) =>
          mitLager ? rechteVon(p, true).includes("koffer.zugang") : abdruecke.has(p.id),
        );
        return c.json({ personen: personen.map(eintrag) });
      });
      a.get("/api/finger/konten", verlangt(sim, "finger.verwalten"), (c) => {
        const q = suche.safeParse(c.req.query("q"));
        if (!q.success) return eingabeFehler(c);
        const gesucht = q.data.toLocaleLowerCase("de-CH");
        const treffer = konten(c.var.person, online()).filter((p) => p.name.toLocaleLowerCase("de-CH").includes(gesucht));
        return c.json({ personen: treffer.slice(0, 10).map(eintrag), online: online() });
      });
      a.post("/api/finger/erfassen", verlangt(sim, "finger.verwalten"), async (c) => {
        const eingabe = aufnahme.safeParse(await c.req.json().catch(() => null));
        if (!eingabe.success) return eingabeFehler(c);
        const { person, aufnahme: nummer } = eingabe.data;
        // Wer schon einen Abdruck hat, steht auf dem Koffer und lässt sich auch ohne Netz neu erfassen
        if (!konten(c.var.person, online() || abdruecke.has(person)).some((p) => p.id === person)) {
          return c.json({ code: "UNBEKANNT", meldung: "Diese Person ist nicht auffindbar" }, 404);
        }
        const wer = c.var.person.id;
        const passt = laufend?.wer === wer && laufend.person === person && laufend.anzahl === nummer - 1;
        if (nummer > 1 && !passt) return c.json({ code: "REIHENFOLGE", meldung: "Das Erfassen beginnt von vorne" }, 409);
        if (!sim.fingerLesen()) return c.json({ code: "KEIN_FINGER", meldung: "Kein Finger auf dem Sensor" }, 409);
        const fertig = nummer === AUFNAHMEN;
        laufend = fertig ? null : { wer, person, anzahl: nummer };
        if (fertig) abdruecke.add(person);
        return c.json({ aufnahme: nummer, von: AUFNAHMEN, fertig });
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
