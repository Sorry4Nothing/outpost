import type { Faelle } from "./faelle.ts";

export default {
  "GET /api/ki/verlauf": {},
  "POST /api/ki/frage": { body: { frage: "Wer hat heute Nachtwache?" }, ohneLager: 409 },
} satisfies Faelle;
