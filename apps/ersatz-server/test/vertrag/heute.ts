import type { Faelle } from "./faelle.ts";

export default {
  "GET /api/lager/heute": { pfad: "/api/lager/heute?tag=2027-07-05" },
  "GET /api/lager/programm/{id}": { pfad: "/api/lager/programm/se-3-postenlauf-0930", ohneLager: 404 },
  "POST /api/lager/programm/ecamp-anmeldung": {
    vorher: (sim) => sim.ausfuehren({ art: "netz", netz: "wlan" }),
    ohneLager: 409,
  },
  "POST /api/lager/programm/aktualisieren": {
    vorher: (sim) => {
      sim.ausfuehren({ art: "netz", netz: "wlan" });
      sim.ausfuehren({ art: "modul", modul: "heute", knopf: "eCamp angemeldet" });
    },
    ohneLager: 409,
  },
} satisfies Faelle;
