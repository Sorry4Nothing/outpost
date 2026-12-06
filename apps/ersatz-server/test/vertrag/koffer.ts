import type { Faelle } from "./faelle.ts";

export default {
  "POST /api/koffer/finger": { vorher: (sim) => sim.ausfuehren({ art: "finger", person: "dachs" }) },
} satisfies Faelle;
