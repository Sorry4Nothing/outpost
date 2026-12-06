import type { Faelle } from "./faelle.ts";

export default {
  "GET /api/karten/touren/{id}": { pfad: "/api/karten/touren/1000000001", ohneLager: 404 },
  "GET /api/karten/tiles/{z}/{x}/{y}": { pfad: "/api/karten/tiles/14/8586/5762" },
} satisfies Faelle;
