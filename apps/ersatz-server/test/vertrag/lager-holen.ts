import type { Fall, Faelle } from "./faelle.ts";

type Sim = Parameters<NonNullable<Fall["vorher"]>>[0];

// Koffer ohne Lager, mit Netz, Sync-Taste gedrückt
const bereit = (sim: Sim) => {
  sim.ausfuehren({ art: "lager", geladen: false });
  sim.ausfuehren({ art: "netz", netz: "wlan" });
  sim.ausfuehren({ art: "sync" });
};
const body = { lager: "sommer-2027" };
const start: Fall["vorher"] = async (sim, a) => {
  bereit(sim);
  await a.request("/api/lager-holen/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
};

export default {
  "POST /api/lager-holen/taste": {},
  "GET /api/lager-holen/auswahl": { vorher: bereit },
  "POST /api/lager-holen/start": { body, vorher: bereit },
  "POST /api/lager-holen/ecamp-anmeldung": { body: { programm: true }, vorher: start },
  "POST /api/lager-holen/abbrechen": { vorher: bereit },
  // Der Finger der angemeldeten Person liegt auf: Nur der des Entwicklers verwirft
  "DELETE /api/lager": {
    vorher: async (sim, a, cookie) => {
      const { id } = (await (await a.request("/api/koffer/ich", { headers: { Cookie: cookie } })).json()) as { id: string };
      sim.ausfuehren({ art: "sync" });
      sim.ausfuehren({ art: "finger", person: id });
    },
    ohneLager: 409,
  },
} satisfies Faelle;
