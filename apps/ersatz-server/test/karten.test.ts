import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { inflateSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { TOUREN } from "../src/karten/daten.ts";
import { profil } from "../src/karten/routen.ts";
import { simulation } from "../src/simulation.ts";
import { anmelden } from "./helfer.ts";

async function angemeldet() {
  const sim = simulation();
  sim.ausfuehren({ art: "lager", geladen: true });
  const a = app(sim);
  const cookie = await anmelden(a, sim, "fuchs");
  return (pfad: string) => a.request(pfad, { headers: { Cookie: cookie } });
}

afterEach(() => vi.unstubAllEnvs());

describe("Kacheln", () => {
  it.each(["19/0/0", "3/8/0", "3/0/8", "3/-1/0", "3/1.5/0", "3/01/0", "3/0/0.png", "a/0/0", "3/..%2F..%2Fx/0"])(
    "weist %s ab",
    async (kachel) => {
      const hole = await angemeldet();
      expect((await hole(`/api/karten/tiles/${kachel}`)).status).toBe(400);
    },
  );

  it("erzeugt ohne Kartendatei ein PNG mit 256 x 256 Bildpunkten", async () => {
    const hole = await angemeldet();
    const antwort = await hole("/api/karten/tiles/14/8586/5762");
    expect(antwort.headers.get("Content-Type")).toBe("image/png");
    const png = Buffer.from(await antwort.arrayBuffer());
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([256, 256]);
    const start = png.indexOf("IDAT") + 4;
    const bild = inflateSync(png.subarray(start, start + png.readUInt32BE(start - 8)));
    expect(bild.length).toBe(257 * 256);
    // Grund und Höhenlinien kommen beide vor
    expect(new Set(bild)).toContain(1);
  });

  it("liest die MBTiles-Datei und dreht die Zeile", async () => {
    const ordner = mkdtempSync(join(tmpdir(), "outpost-karten-"));
    const datei = join(ordner, "test.mbtiles");
    const db = new DatabaseSync(datei);
    db.exec("CREATE TABLE tiles (zoom_level INTEGER, tile_column INTEGER, tile_row INTEGER, tile_data BLOB)");
    db.prepare("INSERT INTO tiles VALUES (3, 4, 5, ?)").run(new Uint8Array([0xff, 0xd8, 0xff]));
    db.close();
    vi.stubEnv("OUTPOST_KARTEN", datei);
    const hole = await angemeldet();

    const antwort = await hole("/api/karten/tiles/3/4/2");
    expect(antwort.headers.get("Content-Type")).toBe("image/jpeg");
    expect([...new Uint8Array(await antwort.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff]);
    expect((await hole("/api/karten/tiles/3/4/5")).status).toBe(404);
    expect((await (await hole("/api/karten/orte")).json()).karte).toBe("swisstopo");
    try {
      rmSync(ordner, { recursive: true });
    } catch {
      // Windows: Der Server hält die Datei offen
    }
  });

  it("nimmt Beispielkacheln, wenn die Datei fehlt", async () => {
    vi.stubEnv("OUTPOST_KARTEN", join(tmpdir(), "gibt-es-nicht.mbtiles"));
    const warnung = vi.spyOn(console, "warn").mockImplementation(() => {});
    const hole = await angemeldet();
    expect((await (await hole("/api/karten/orte")).json()).karte).toBe("beispiel");
    warnung.mockRestore();
  });
});

describe("Touren", () => {
  it("rechnet das Höhenprofil ab dem Start", () => {
    const { tour } = TOUREN[0];
    const werte = profil(tour);
    expect(werte[0]).toEqual([0, 1420]);
    expect(werte.every(([meter], i) => i === 0 || meter > werte[i - 1][0])).toBe(true);
    // Die angegebene Länge passt zur Linie
    expect(Math.abs(werte.at(-1)![0] - tour.properties.meta.length)).toBeLessThan(50);
  });

  it.each(TOUREN)("Beispieltour $tour.id ist in sich stimmig", ({ tour }) => {
    const hoehen = tour.geometry.coordinates.flat().map((p) => p[2]);
    const { meta } = tour.properties;
    const stufen = hoehen.slice(1).map((h, i) => h - hoehen[i]);
    expect([meta.elemin, meta.elemax]).toEqual([Math.min(...hoehen), Math.max(...hoehen)]);
    expect(meta.totalup).toBe(stufen.filter((s) => s > 0).reduce((a, b) => a + b, 0));
    expect(meta.totaldown).toBe(-stufen.filter((s) => s < 0).reduce((a, b) => a + b, 0));
    expect(Math.abs(profil(tour).at(-1)![0] - meta.length)).toBeLessThan(50);
  });

  it("kennt keine fremde Tour", async () => {
    const hole = await angemeldet();
    expect((await hole("/api/karten/touren/42")).status).toBe(404);
  });
});

describe("MapLibre", () => {
  it.each([
    ["maplibre-gl.mjs", "text/javascript"],
    ["maplibre-gl-worker.mjs", "text/javascript"],
    ["maplibre-gl.css", "text/css"],
  ])("liefert %s lokal aus, ohne die CSP zu lockern", async (name, typ) => {
    const antwort = await app().request(`/vendor/maplibre/${name}`);
    expect(antwort.status).toBe(200);
    expect(antwort.headers.get("Content-Type")).toContain(typ);
    expect(antwort.headers.get("Content-Security-Policy")).not.toMatch(/unsafe|blob:|worker-src/);
  });

  it("liefert sonst nichts aus dem Paket", async () => {
    expect((await app().request("/vendor/maplibre/maplibre-gl-dev.mjs")).status).toBe(404);
  });
});
