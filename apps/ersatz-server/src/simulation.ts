// Alles, was die Hardware und das Backend vorgeben würden, im Arbeitsspeicher
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { LAGER, PERSONEN } from "./beispiellager.ts";
import { type Ich, rechteVon } from "./rechte.ts";

export const aktion = z.discriminatedUnion("art", [
  z.strictObject({ art: z.literal("finger"), person: z.enum(["unbekannt", ...PERSONEN.map((p) => p.id)]) }),
  z.strictObject({ art: z.literal("sync") }),
  z.strictObject({ art: z.literal("netz"), netz: z.enum(["kabel", "wlan", "keins"]) }),
  z.strictObject({ art: z.literal("fehler"), an: z.boolean() }),
  z.strictObject({ art: z.literal("lager"), geladen: z.boolean() }),
  z.strictObject({ art: z.literal("strom") }),
]);

// So lange gilt ein aufgelegter Finger; danach meldet er niemanden mehr an
export const FINGER_MS = 5000;

export function simulation() {
  const s = {
    netz: "keins" as "kabel" | "wlan" | "keins",
    eingeschaltet: true,
    lager: LAGER as typeof LAGER | null,
    ereignis: null as { nr: number; art: "sync" } | null,
    fehler: false,
  };
  let finger: { person: string; bis: number } | null = null;
  // Der Koffer hat einen Bildschirm, also höchstens eine Sitzung
  let sitzung: { kennung: string; person: string } | null = null;

  const fingerLiegt = () => finger !== null && Date.now() < finger.bis;
  const ich = (id: string): Ich | null => {
    const p = PERSONEN.find((x) => x.id === id);
    if (!p) return null;
    const rechte = rechteVon(p, s.lager !== null);
    if (!rechte.includes("koffer.zugang")) return null;
    return { id: p.id, name: p.name, funktion: p.funktion, rolle: p.rolle, rechte };
  };

  return {
    status: () => ({
      netz: s.netz,
      eingeschaltet: s.eingeschaltet,
      lager: s.lager,
      ereignis: s.ereignis,
      finger: fingerLiegt(),
    }),
    // Für das Simulationsfenster; die Sitzungskennung verlässt den Server nur als Cookie
    alles: () => ({
      ...s,
      finger: fingerLiegt(),
      angemeldet: sitzung?.person ?? null,
      personen: PERSONEN.map(({ id, name, funktion }) => ({ id, name, funktion })),
    }),
    fehlerAn: () => s.fehler,
    person: (kennung?: string) => (sitzung && sitzung.kennung === kennung ? ich(sitzung.person) : null),

    // Liest den Sensor. Wer es ist, bestimmt allein der aufgelegte Finger, nie der Aufrufer.
    anmelden() {
      if (!fingerLiegt()) return { art: "kein_finger" } as const;
      const id = finger!.person;
      finger = null;
      sitzung = null;
      const p = PERSONEN.find((x) => x.id === id);
      if (!p) return { art: "nicht_erkannt" } as const;
      const person = ich(id);
      if (!person) {
        const meldung = s.lager
          ? `${p.name}, du hast im ${s.lager.name} keinen Zugang zum Koffer.`
          : `${p.name}, ohne geladenes Lager können sich nur Entwickler anmelden.`;
        return { art: "kein_zugang", meldung } as const;
      }
      sitzung = { kennung: randomUUID(), person: id };
      return { art: "ok", kennung: sitzung.kennung, person } as const;
    },

    herunterfahren() {
      s.eingeschaltet = false;
      sitzung = null;
      finger = null;
    },
    ausfuehren(a: z.infer<typeof aktion>) {
      if (a.art === "netz") s.netz = a.netz;
      if (a.art === "fehler") s.fehler = a.an;
      if (a.art === "strom") s.eingeschaltet = true;
      if (a.art === "lager") {
        s.lager = a.geladen ? LAGER : null;
        sitzung = null;
      }
      // Ohne Strom reagieren Sensor und Taste nicht
      if (!s.eingeschaltet) return;
      if (a.art === "sync") s.ereignis = { nr: (s.ereignis?.nr ?? 0) + 1, art: "sync" };
      if (a.art === "finger") finger = { person: a.person, bis: Date.now() + FINGER_MS };
    },
  };
}
