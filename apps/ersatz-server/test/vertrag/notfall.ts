import type { Faelle } from "./faelle.ts";

export default {
  "GET /api/lager/notfallblatt": { pfad: "/api/lager/notfallblatt?q=mi" },
  "GET /api/lager/notfallblatt/{id}": { pfad: "/api/lager/notfallblatt/t1", ohneLager: 404 },
} satisfies Faelle;
