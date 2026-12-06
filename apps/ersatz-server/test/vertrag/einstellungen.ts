import type { Fall, Faelle } from "./faelle.ts";

// Legt den Finger der angemeldeten Person auf
const eigenerFinger: Fall["vorher"] = (sim) => sim.ausfuehren({ art: "finger", person: sim.alles().angemeldet! });

export default {
  "PUT /api/netz/ap": { body: { passwort: "neues-passwort" } },
  "GET /api/finger/konten": { pfad: "/api/finger/konten?q=fu" },
  "POST /api/finger/erfassen": { body: { person: "specht", aufnahme: 1 }, vorher: eigenerFinger },
  // Geht nur ohne Lager; nur der Entwickler behält dabei seine Sitzung
  "POST /api/system/update": {
    vorher: (sim) => {
      if (sim.alles().angemeldet === "dachs") sim.setzeLager(null);
    },
  },
  "POST /api/system/entwicklermodus": { vorher: eigenerFinger },
} satisfies Faelle;
