// Alles, was die Hardware und das Backend vorgeben würden, im Arbeitsspeicher
import { z } from "zod";
import { LAGER, PERSONEN } from "./beispiellager.ts";

export const aktion = z.discriminatedUnion("art", [
  z.strictObject({ art: z.literal("finger"), person: z.enum(["unbekannt", ...PERSONEN.map((p) => p.id)]) }),
  z.strictObject({ art: z.literal("sync") }),
  z.strictObject({ art: z.literal("netz"), netz: z.enum(["kabel", "wlan", "keins"]) }),
  z.strictObject({ art: z.literal("fehler"), an: z.boolean() }),
  z.strictObject({ art: z.literal("lager"), geladen: z.boolean() }),
  z.strictObject({ art: z.literal("strom") }),
]);

type Ereignis = "nicht_erkannt" | "kein_zugang" | "sync";

export function simulation() {
  const s = {
    netz: "keins" as "kabel" | "wlan" | "keins",
    eingeschaltet: true,
    lager: LAGER as typeof LAGER | null,
    ereignis: null as { nr: number; art: Ereignis } | null,
    fehler: false,
    angemeldet: null as string | null,
  };
  const melden = (art: Ereignis) => {
    s.ereignis = { nr: (s.ereignis?.nr ?? 0) + 1, art };
  };

  return {
    status: () => ({ netz: s.netz, eingeschaltet: s.eingeschaltet, lager: s.lager, ereignis: s.ereignis }),
    alles: () => ({ ...s, personen: PERSONEN.map(({ id, name, funktion }) => ({ id, name, funktion })) }),
    fehlerAn: () => s.fehler,
    person() {
      const p = PERSONEN.find((x) => x.id === s.angemeldet);
      return p ? { id: p.id, name: p.name, funktion: p.funktion, rollen: p.rollen } : null;
    },
    herunterfahren() {
      s.eingeschaltet = false;
      s.angemeldet = null;
    },
    ausfuehren(a: z.infer<typeof aktion>) {
      if (a.art === "netz") s.netz = a.netz;
      if (a.art === "fehler") s.fehler = a.an;
      if (a.art === "strom") s.eingeschaltet = true;
      if (a.art === "lager") {
        s.lager = a.geladen ? LAGER : null;
        s.angemeldet = null;
      }
      // Ohne Strom reagieren Sensor und Taste nicht
      if (!s.eingeschaltet) return;
      if (a.art === "sync") melden("sync");
      if (a.art === "finger") {
        const p = PERSONEN.find((x) => x.id === a.person);
        // Ohne Lager hat niemand eine Rolle, nur Entwickler kommen hinein
        const zugang = p && (p.rollen.includes("entwickler") || (s.lager && p.kofferZugang));
        s.angemeldet = zugang ? p.id : null;
        if (!p) melden("nicht_erkannt");
        else if (!zugang) melden("kein_zugang");
      }
    },
  };
}
