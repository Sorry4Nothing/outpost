import type { Faelle } from "./faelle.ts";

export default {
  "POST /api/lager/zurueckgeben": { vorher: (sim) => sim.ausfuehren({ art: "netz", netz: "wlan" }), ohneLager: 409 },
} satisfies Faelle;
