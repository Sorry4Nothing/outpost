import type { Faelle } from "./faelle.ts";

export default {
  "GET /api/wissen/suche": { pfad: "/api/wissen/suche?q=muster" },
  "GET /api/wissen/erste-hilfe/{id}": { pfad: "/api/wissen/erste-hilfe/blutung" },
  "GET /api/wissen/medikamente/{id}": { pfad: "/api/wissen/medikamente/beispiramol" },
  "POST /api/wissen/abgaben": {
    body: { teilnehmer: "t1", medikament: "beispiramol", menge: "1 Tablette", uhrzeit: jetzt(), grund: "Kopfschmerzen" },
    ohneLager: 409,
  },
  "GET /api/wissen/teilnehmende/{id}/gesundheit": { pfad: "/api/wissen/teilnehmende/t1/gesundheit", ohneLager: 404 },
  "GET /api/wissen/wiki/kategorien/{id}": { pfad: "/api/wissen/wiki/kategorien/cevi-wissen-pioniertechnik" },
  "GET /api/wissen/artikel/{buch}/{id}": { pfad: "/api/wissen/artikel/wiki/maurerknoten" },
  "GET /api/wissen/dokumente/{id}": { pfad: "/api/wissen/dokumente/grundlagen" },
  "GET /api/wissen/dokumente/{id}/seiten/{nr}": { pfad: "/api/wissen/dokumente/grundlagen/seiten/16" },
} satisfies Faelle;

function jetzt() {
  return new Date().toTimeString().slice(0, 5);
}
