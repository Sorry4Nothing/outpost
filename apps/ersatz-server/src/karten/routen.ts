// Karten: Orte, Touren und Kacheln, alles lokal. Echte Karten: OUTPOST_KARTEN zeigt auf eine MBTiles-Datei (kartenPfad).
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { z } from "zod";
import { kartenPfad } from "../anbindung.ts";
import type { ModulBauen } from "../modul.ts";
import { verlangt } from "../rechte.ts";
import { ORTE, TOUREN, type SchweizMobilTour } from "./daten.ts";
import { kartenquelle } from "./kacheln.ts";

// MapLibre kommt aus dem npm-Paket; ausgeliefert werden nur diese drei Dateien
const MAPLIBRE = dirname(createRequire(import.meta.url).resolve("maplibre-gl/dist/maplibre-gl.css"));
const DATEIEN = {
  "maplibre-gl.mjs": "text/javascript",
  "maplibre-gl-worker.mjs": "text/javascript",
  "maplibre-gl.css": "text/css",
};

const zahl = z.string().regex(/^(0|[1-9]\d{0,5})$/).transform(Number);
const kachel = z
  .object({ z: zahl.pipe(z.number().max(18)), x: zahl, y: zahl })
  .refine((k) => k.x < 2 ** k.z && k.y < 2 ** k.z);

const punkte = (t: SchweizMobilTour) => t.geometry.coordinates.flat();
const linie = (t: SchweizMobilTour) => punkte(t).map(([lon, lat]) => [lon, lat]);

// [Meter ab Start, Höhe] je Punkt. Auf Wanderdistanzen reicht die flache Näherung.
export function profil(t: SchweizMobilTour) {
  let meter = 0;
  return punkte(t).map(([lon, lat, hoehe], i, alle) => {
    if (i > 0) {
      const [lon0, lat0] = alle[i - 1];
      meter += 111_320 * Math.hypot((lon - lon0) * Math.cos((lat * Math.PI) / 180), lat - lat0);
    }
    return [Math.round(meter), hoehe];
  });
}

const kurz = (t: SchweizMobilTour) => ({
  id: String(t.id),
  titel: t.properties.name,
  laenge: t.properties.meta.length,
  aufstieg: t.properties.meta.totalup,
  dauer: t.properties.meta.walking,
  linie: linie(t),
});

export const karten: ModulBauen = (sim) => {
  let quelle = kartenquelle(kartenPfad());
  // Hat der Server die Karte neu geschrieben, öffnet er sie neu: Die alte Datei bliebe sonst offen (und eine erste fehlte)
  sim.neuGeladen.karte = () => {
    quelle = kartenquelle(kartenPfad());
  };

  return {
    routen(a) {
      for (const [name, typ] of Object.entries(DATEIEN)) {
        a.get(`/vendor/maplibre/${name}`, async (c) =>
          c.body(await readFile(join(MAPLIBRE, name)), 200, { "Content-Type": `${typ}; charset=utf-8` }),
        );
      }

      // Was die Karte zum Anzeigen braucht, auch im Echtbetrieb: woher die Kacheln kommen und welches Gebiet sie decken
      a.get("/api/karten/gebiet", verlangt(sim, "koffer.zugang"), (c) => c.json({ karte: quelle.art, ...quelle.gebiet() }));

      a.get("/api/karten/orte", verlangt(sim, "koffer.zugang"), (c) => {
        const geladen = !!sim.status().lager;
        return c.json({
          karte: quelle.art,
          orte: geladen ? ORTE : [],
          touren: geladen ? TOUREN.map(({ tour }) => kurz(tour)) : [],
        });
      });

      a.get("/api/karten/touren/:id", verlangt(sim, "koffer.zugang"), (c) => {
        const lager = sim.status().lager;
        const treffer = lager && TOUREN.find(({ tour }) => String(tour.id) === c.req.param("id"));
        if (!treffer) return c.json({ code: "UNBEKANNT", meldung: "Diese Tour gibt es nicht" }, 404);
        const { meta } = treffer.tour.properties;
        return c.json({
          ...kurz(treffer.tour),
          abstieg: meta.totaldown,
          tiefster: meta.elemin,
          hoechster: meta.elemax,
          profil: profil(treffer.tour),
          punkte: treffer.punkte.features.map(({ geometry, properties }) => ({
            titel: properties.title,
            beschreibung: properties.description,
            lon: geometry.coordinates[0],
            lat: geometry.coordinates[1],
          })),
          // Die Touren kommen beim Lager holen auf den Koffer
          stand: lager.synchronisiert,
        });
      });

      a.get("/api/karten/tiles/:z/:x/:y", verlangt(sim, "koffer.zugang"), (c) => {
        const eingabe = kachel.safeParse(c.req.param());
        if (!eingabe.success) return c.json({ code: "EINGABE", meldung: "Ungültige Kachel" }, 400);
        // Im Echtbetrieb nie Beispielkacheln: Eine nicht lesbare Datei ist dort «keine Karte»
        const bild = sim.cevi && quelle.art === "beispiel" ? null : quelle.kachel(eingabe.data.z, eingabe.data.x, eingabe.data.y);
        if (!bild) return c.json({ code: "UNBEKANNT", meldung: "Diese Kachel gibt es nicht" }, 404);
        return c.body(bild.daten, 200, { "Content-Type": bild.typ });
      });
    },
  };
};
