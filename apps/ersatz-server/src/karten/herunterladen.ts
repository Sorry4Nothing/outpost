// Kacheln der Landeskarte (swisstopo, Pixelkarte farbig) für das Lagergebiet in eine MBTiles-Datei holen.
// Läuft vor dem Lager mit Internet, im Lager braucht der Koffer es nicht mehr: deploy/karten.sh ruft es auf.
//   node herunterladen.ts "<Ort>" [Radius_km] [maxzoom]      oder      node herunterladen.ts "<lat>,<lon>" ...
// Der Server ruft es bei «Lager holen» selbst auf (lager-holen/auffrischen.ts); der Ort ist Text von aussen und wird nur
// geprüft und URL-codiert verwendet. Gedrosselt und der Reihe nach, damit es kein Massenabruf wird (swisstopo, Nutzungsbedingungen).
import { renameSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const KACHEL = "https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857";
const SUCHE = "https://api3.geo.admin.ch/rest/services/ech/SearchServer";
// Kein Personenbezug: nur, was das ist
const KOPF = { "User-Agent": "Outpost-Karten/1.0 (einmaliger Abruf fuer ein Lagergebiet)" };
// Mittelwert aus Stichproben (JPEG, 18 bis 32 KB); nur für die Anzeige vorab
const BYTES_JE_KACHEL = 26_000;
const GRENZE = 20_000;

export type Gebiet = { lat: number; lon: number; radiusKm: number; minzoom: number; maxzoom: number };
type Kachel = { z: number; x: number; y: number };

const klemme = (wert: number, z: number) => Math.min(Math.max(wert, 0), 2 ** z - 1);
export const kachelX = (lon: number, z: number) => klemme(Math.floor(((lon + 180) / 360) * 2 ** z), z);
export const kachelY = (lat: number, z: number) =>
  klemme(Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z), z);
// MBTiles zählt die Zeilen von unten (TMS), die Kachel-URL von oben
export const tmsZeile = (z: number, y: number) => 2 ** z - 1 - y;

// [West, Süd, Ost, Nord]; 111,32 km je Breitengrad, die Längengrade werden nach Norden enger
export function umriss({ lat, lon, radiusKm }: Gebiet) {
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat] as const;
}

export function* kacheln(g: Gebiet): Generator<Kachel> {
  const [west, sued, ost, nord] = umriss(g);
  for (let z = g.minzoom; z <= g.maxzoom; z++) {
    // Norden hat die kleinere Zeile
    for (let y = kachelY(nord, z); y <= kachelY(sued, z); y++) {
      for (let x = kachelX(west, z); x <= kachelX(ost, z); x++) yield { z, x, y };
    }
  }
}

export const anzahl = (g: Gebiet) => {
  const [west, sued, ost, nord] = umriss(g);
  let n = 0;
  for (let z = g.minzoom; z <= g.maxzoom; z++) {
    n += (kachelX(ost, z) - kachelX(west, z) + 1) * (kachelY(sued, z) - kachelY(nord, z) + 1);
  }
  return n;
};
export const schaetzMegabyte = (n: number) => Math.round((n * BYTES_JE_KACHEL) / 1e5) / 10;

export function pruefen(g: Gebiet) {
  const ok =
    Number.isFinite(g.lat) && Number.isFinite(g.lon) && Number.isFinite(g.radiusKm) &&
    // Schweiz mit Rand; die Kacheln gibt es nur dort
    g.lat > 45 && g.lat < 48.5 && g.lon > 5 && g.lon < 11 &&
    g.radiusKm >= 1 && g.radiusKm <= 25 &&
    Number.isInteger(g.minzoom) && Number.isInteger(g.maxzoom) && g.minzoom >= 6 && g.minzoom <= g.maxzoom && g.maxzoom <= 17;
  if (!ok) throw new Error("Ungültiges Gebiet: Ort in der Schweiz, Radius 1 bis 25 km, Zoom 6 bis 17");
  if (anzahl(g) > GRENZE) throw new Error(`Zu viele Kacheln (${anzahl(g)}, höchstens ${GRENZE}): Radius oder Zoom verkleinern`);
}

type Holen = typeof fetch;

// Ein Aufruf je Lager. Der Text wird gekürzt und URL-codiert, nie in eine Adresse gesetzt, wie er ist.
export async function ortFinden(text: string, holen: Holen = fetch) {
  // eslint-disable-next-line no-control-regex
  const ort = text.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 100);
  if (!ort) throw new Error("Kein Ort angegeben");
  const adresse = new URL(SUCHE);
  adresse.search = new URLSearchParams({ searchText: ort, type: "locations", origins: "address,gg25", limit: "1", sr: "4326" }).toString();
  const antwort = await holen(adresse, { headers: KOPF, signal: AbortSignal.timeout(20_000) });
  if (!antwort.ok) throw new Error(`Ortssuche: Antwort ${antwort.status}`);
  const attrs = ((await antwort.json()) as { results?: { attrs?: { lat?: unknown; lon?: unknown } }[] }).results?.[0]?.attrs;
  if (typeof attrs?.lat !== "number" || typeof attrs.lon !== "number") throw new Error("Ort nicht gefunden");
  return { lat: attrs.lat, lon: attrs.lon };
}

export type Optionen = {
  ziel: string;
  holen?: Holen;
  signal?: AbortSignal;
  // Zeit zwischen zwei Abrufen; 200 ms ergeben höchstens 5 pro Sekunde
  pauseMs?: number;
  // Wartezeit vor dem einen zweiten Versuch einer Kachel
  wiederholenMs?: number;
  fortschritt?: (fertig: number, gesamt: number) => void;
};

const schlafen = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const jpeg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8;

// Schreibt erst «<ziel>.part» und benennt am Ende um: Eine halbe Karte liegt nie unter dem richtigen Namen.
export async function herunterladen(g: Gebiet, { ziel, holen = fetch, signal, pauseMs = 200, wiederholenMs = 2000, fortschritt }: Optionen) {
  pruefen(g);
  const gesamt = anzahl(g);
  const teil = `${ziel}.part`;
  rmSync(teil, { force: true });
  const db = new DatabaseSync(teil);
  let fertig = false;
  try {
    // Kein WAL: Der Dienst liest die Datei nur und darf keine -shm anlegen
    db.exec("PRAGMA journal_mode = DELETE");
    db.exec(`CREATE TABLE metadata (name TEXT, value TEXT);
      CREATE TABLE tiles (zoom_level INTEGER, tile_column INTEGER, tile_row INTEGER, tile_data BLOB);
      CREATE UNIQUE INDEX tile_index ON tiles (zoom_level, tile_column, tile_row)`);
    const einfuegen = db.prepare("INSERT INTO tiles VALUES (?, ?, ?, ?)");
    let nr = 0;
    let fehlend = 0;
    // Fehler hintereinander: Wer gesperrt ist oder offline, soll nicht weiterfragen
    let hintereinander = 0;
    let gesperrt = 0;
    db.exec("BEGIN");
    for (const { z, x, y } of kacheln(g)) {
      if (signal?.aborted) throw new Error("Abgebrochen");
      if (nr) await schlafen(pauseMs);
      let bild: Uint8Array | null = null;
      for (let versuch = 0; versuch < 2 && !bild; versuch++) {
        if (versuch) await schlafen(wiederholenMs);
        try {
          const antwort = await holen(`${KACHEL}/${z}/${x}/${y}.jpeg`, {
            headers: KOPF,
            signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(20_000)]),
          });
          if (antwort.status === 404) break;
          if (antwort.status === 429 || antwort.status === 403) {
            gesperrt++;
            break;
          }
          const daten = new Uint8Array(await antwort.arrayBuffer());
          if (antwort.ok && jpeg(daten)) bild = daten;
        } catch {
          if (signal?.aborted) throw new Error("Abgebrochen");
        }
      }
      if (gesperrt >= 2) throw new Error("swisstopo bremst (429 oder 403): Abbruch, später nochmals versuchen");
      if (bild) {
        einfuegen.run(z, x, tmsZeile(z, y), bild);
        hintereinander = 0;
        gesperrt = 0;
      } else {
        fehlend++;
        if (++hintereinander >= 5) throw new Error("Fünf Kacheln hintereinander nicht erhalten: Abbruch, Internet prüfen");
      }
      fortschritt?.(++nr, gesamt);
      if (nr % 200 === 0) db.exec("COMMIT; BEGIN");
    }
    db.exec("COMMIT");
    const [west, sued, ost, nord] = umriss(g);
    const meta = db.prepare("INSERT INTO metadata VALUES (?, ?)");
    for (const [name, wert] of [
      ["name", "Lagergebiet"],
      ["type", "baselayer"],
      ["version", "1"],
      ["format", "jpg"],
      ["bounds", [west, sued, ost, nord].map((w) => w.toFixed(5)).join(",")],
      ["minzoom", String(g.minzoom)],
      ["maxzoom", String(g.maxzoom)],
      ["attribution", "© swisstopo"],
    ]) meta.run(name, wert);
    db.close();
    renameSync(teil, ziel);
    fertig = true;
    return { kacheln: gesamt - fehlend, fehlend };
  } finally {
    if (!fertig) {
      try {
        db.close();
      } catch {
        // schon zu
      }
      rmSync(teil, { force: true });
    }
  }
}

async function aufruf(argv: string[]) {
  const [ort = "", radius = "10", maxzoom = "16"] = argv;
  const g = { lat: NaN, lon: NaN, radiusKm: Number(radius), minzoom: 10, maxzoom: Number(maxzoom) };
  const koordinaten = /^(\d{1,2}(?:\.\d+)?),\s*(\d{1,2}(?:\.\d+)?)$/.exec(ort.trim());
  if (koordinaten) [g.lat, g.lon] = [Number(koordinaten[1]), Number(koordinaten[2])];
  else Object.assign(g, await ortFinden(ort));
  pruefen(g);
  const n = anzahl(g);
  const ziel = process.env.OUTPOST_KARTEN_ZIEL ?? "/opt/outpost/daten/karte.mbtiles";
  console.log(`Gebiet: ${g.radiusKm} km um den Ort, Zoom ${g.minzoom} bis ${g.maxzoom}`);
  console.log(`${n} Kacheln, rund ${schaetzMegabyte(n)} MB, mindestens ${Math.ceil((n * 0.2) / 60)} min.`);
  console.log("Start in 5 Sekunden, Abbruch mit Strg+C.");
  const stopp = new AbortController();
  for (const sig of ["SIGINT", "SIGTERM"] as const) process.once(sig, () => stopp.abort());
  await schlafen(5000);
  let letzte = -1;
  const r = await herunterladen(g, {
    ziel,
    signal: stopp.signal,
    fortschritt(fertig, gesamt) {
      const prozent = Math.floor((fertig / gesamt) * 10) * 10;
      if (prozent !== letzte) console.log(`${prozent} % (${fertig} von ${gesamt})`);
      letzte = prozent;
    },
  });
  console.log(`Fertig: ${r.kacheln} Kacheln${r.fehlend ? `, ${r.fehlend} nicht erhalten` : ""}. Quelle: © swisstopo`);
}

if (import.meta.main) {
  aufruf(process.argv.slice(2)).catch((e: Error) => {
    console.error(`Karten holen fehlgeschlagen: ${e.message}`);
    process.exit(1);
  });
}
