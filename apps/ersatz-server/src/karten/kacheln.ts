// Kartenkacheln: aus einer MBTiles-Datei (swisstopo, liegt ausserhalb des Repos), sonst selbst erzeugte Beispiele
import { DatabaseSync } from "node:sqlite";
import { crc32, deflateSync } from "node:zlib";

const SEITE = 256;
// Grund, Höhenlinie, Gewässer (Farben aus den Entwürfen)
const FARBEN = Buffer.from("ece8dec9b48f7fb3d9", "hex");

function block(art: string, daten: Buffer) {
  const inhalt = Buffer.concat([Buffer.from(art), daten]);
  const aus = Buffer.alloc(inhalt.length + 8);
  aus.writeUInt32BE(daten.length, 0);
  inhalt.copy(aus, 4);
  aus.writeUInt32BE(crc32(inhalt), aus.length - 4);
  return aus;
}

// Eine Fantasie-Landschaft über den Bildpunkten der ganzen Zoomstufe, damit die Kacheln nahtlos aneinanderpassen
const hoehe = (x: number, y: number) =>
  Math.sin(x / 97) + Math.sin(y / 131) + 0.5 * Math.sin((x + y) / 59) + Math.sin((x - 2 * y) / 211);

export function beispielkachel(x: number, y: number) {
  // Je Zeile ein Filterbyte (0), dann ein Byte Farbnummer je Bildpunkt
  const bild = Buffer.alloc((SEITE + 1) * SEITE);
  for (let zeile = 0; zeile < SEITE; zeile++) {
    for (let spalte = 0; spalte < SEITE; spalte++) {
      const gx = x * SEITE + spalte;
      const gy = y * SEITE + zeile;
      const h = hoehe(gx, gy);
      const stufe = Math.floor(h * 6);
      const linie = stufe !== Math.floor(hoehe(gx + 1, gy) * 6) || stufe !== Math.floor(hoehe(gx, gy + 1) * 6);
      bild[zeile * (SEITE + 1) + 1 + spalte] = h < -2.2 ? 2 : linie ? 1 : 0;
    }
  }
  const kopf = Buffer.alloc(13);
  kopf.writeUInt32BE(SEITE, 0);
  kopf.writeUInt32BE(SEITE, 4);
  kopf[8] = 8; // Bittiefe
  kopf[9] = 3; // mit Palette
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    block("IHDR", kopf),
    block("PLTE", FARBEN),
    block("IDAT", deflateSync(bild)),
    block("IEND", Buffer.alloc(0)),
  ]);
}

// swisstopo liefert PNG oder JPEG, MBTiles erlaubt auch WebP
const typ = (b: Uint8Array) => (b[0] === 0x89 ? "image/png" : b[0] === 0xff ? "image/jpeg" : "image/webp");

const KEIN_GEBIET = { bounds: null, minzoom: null, maxzoom: null };

// Der Dateiname kommt nur aus der Umgebung des Servers, nie aus einer Anfrage
export function kartenquelle(datei: string | undefined) {
  if (datei) {
    try {
      const db = new DatabaseSync(datei, { readOnly: true });
      const suche = db.prepare("SELECT tile_data FROM tiles WHERE zoom_level = ? AND tile_column = ? AND tile_row = ?");
      const meta = (name: string) => {
        const wert = db.prepare("SELECT value FROM metadata WHERE name = ?").get(name)?.value;
        return typeof wert === "string" ? wert : null;
      };
      return {
        art: "swisstopo" as const,
        // Aus den Metadaten der Datei; fehlen sie, kennt die Karte ihr Gebiet nicht
        gebiet() {
          try {
            const bounds = meta("bounds")?.split(",").map(Number);
            const [minzoom, maxzoom] = [meta("minzoom"), meta("maxzoom")].map((w) => (w === null ? NaN : Number(w)));
            return {
              bounds: bounds?.length === 4 && bounds.every(Number.isFinite) ? bounds : null,
              minzoom: Number.isInteger(minzoom) ? minzoom : null,
              maxzoom: Number.isInteger(maxzoom) ? maxzoom : null,
            };
          } catch {
            return KEIN_GEBIET;
          }
        },
        kachel(z: number, x: number, y: number) {
          // MBTiles zählt die Zeilen von unten (TMS)
          const daten = suche.get(z, x, 2 ** z - 1 - y)?.tile_data;
          return daten instanceof Uint8Array ? { daten: new Uint8Array(daten), typ: typ(daten) } : null;
        },
      };
    } catch (e) {
      console.warn("Kartendatei nicht lesbar, es gelten Beispielkacheln:", (e as Error).message);
    }
  }
  return {
    art: "beispiel" as const,
    gebiet: () => KEIN_GEBIET,
    kachel: (_z: number, x: number, y: number) => ({ daten: new Uint8Array(beispielkachel(x, y)), typ: "image/png" }),
  };
}
