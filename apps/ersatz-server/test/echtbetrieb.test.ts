import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Ajv2020 } from "ajv/dist/2020.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import { app } from "../src/app.ts";
import { ceviZugang } from "../src/cevi.ts";
import { personenSpeicher } from "../src/personen.ts";
import { simulation } from "../src/simulation.ts";
import { kiwixZugang } from "../src/wissen/kiwix-echt.ts";
import { JSON_KOPF } from "./helfer.ts";

afterEach(() => vi.unstubAllEnvs());

const LAGER = "6f1d2c3a-0000-4000-8000-000000000001";
const holen = (async (ziel: URL) =>
  Response.json(
    ziel.pathname.endsWith("/mitglieder")
      ? [{ personId: "l", rolle: "lagerleitung", sanitaet: false }]
      : [{ id: LAGER, titel: "Herbstlager", von: "2027-10-09", bis: "2027-10-15" }],
  )) as typeof fetch;

function aufbau(kiwix?: ReturnType<typeof kiwixZugang>) {
  vi.stubEnv("OUTPOST_KARTEN", process.env.OUTPOST_KARTEN ?? "");
  const personen = personenSpeicher();
  personen.abgleichen(
    ["e", "l", "x"].map((id) => ({ id, name: id, ceviName: null, entwickler: id === "e" })),
  );
  for (const id of ["e", "l", "x"]) personen.fingerSpeichern(id);
  const sim = simulation({ personen, cevi: ceviZugang("https://cevi.example", "schluessel", holen), netz: () => "kabel", kiwix });
  const a = app(sim, false);
  const ruf = (methode: string, pfad: string, cookie = "", body?: unknown) =>
    a.request(pfad, { method: methode, headers: { ...JSON_KOPF, Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  const anmelden = async (person: string) => {
    sim.ausfuehren({ art: "finger", person });
    const r = await ruf("POST", "/api/koffer/finger");
    return { status: r.status, cookie: r.headers.get("Set-Cookie")?.split(";")[0] ?? "" };
  };
  return { sim, ruf, anmelden };
}

afterEach(() => vi.unstubAllEnvs());

describe("Echtbetrieb", () => {
  it("lässt die Kartenkacheln frei, sobald eine Kartendatei da ist, Orte und Touren nicht", async () => {
    const ordner = mkdtempSync(join(tmpdir(), "outpost-echt-"));
    try {
      const datei = join(ordner, "karte.mbtiles");
      const db = new DatabaseSync(datei);
      db.exec("CREATE TABLE tiles (zoom_level INTEGER, tile_column INTEGER, tile_row INTEGER, tile_data BLOB)");
      db.exec("CREATE TABLE metadata (name TEXT, value TEXT)");
      db.exec("INSERT INTO metadata VALUES ('bounds', '7.3,46.9,7.5,47.0'), ('minzoom', '10'), ('maxzoom', '16')");
      db.prepare("INSERT INTO tiles VALUES (14, 8529, ?, ?)").run(2 ** 14 - 1 - 5765, new Uint8Array([0xff, 0xd8, 0xff]));
      db.close();
      vi.stubEnv("OUTPOST_KARTEN", datei);
      const { sim, ruf, anmelden } = aufbau();
      const { cookie } = await anmelden("e");
      expect(sim.status().offen).not.toContain("karten");
      expect(sim.status().offen).toContain("kartenorte");
      const kachel = await ruf("GET", "/api/karten/tiles/14/8529/5765", cookie);
      expect([kachel.status, kachel.headers.get("Content-Type")]).toEqual([200, "image/jpeg"]);
      expect((await ruf("GET", "/api/karten/tiles/14/8529/5766", cookie)).status).toBe(404);
      expect(await (await ruf("GET", "/api/karten/gebiet", cookie)).json()).toEqual({
        karte: "swisstopo",
        bounds: [7.3, 46.9, 7.5, 47],
        minzoom: 10,
        maxzoom: 16,
      });
      for (const pfad of ["/api/karten/orte", "/api/karten/touren/1000000001"]) {
        expect((await ruf("GET", pfad, cookie)).status, pfad).toBe(501);
      }
    } finally {
      try {
        rmSync(ordner, { recursive: true });
      } catch {
        // Windows: Der Server hält die Datei offen
      }
    }
  });

  it("zeigt nie Beispielkacheln, auch wenn die Kartendatei nichts taugt", async () => {
    const ordner = mkdtempSync(join(tmpdir(), "outpost-echt-"));
    try {
      const datei = join(ordner, "karte.mbtiles");
      writeFileSync(datei, "keine Datenbank");
      vi.stubEnv("OUTPOST_KARTEN", datei);
      const warnung = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { ruf, anmelden } = aufbau();
      const { cookie } = await anmelden("e");
      expect((await ruf("GET", "/api/karten/tiles/14/8529/5765", cookie)).status).toBe(404);
      expect((await (await ruf("GET", "/api/karten/gebiet", cookie)).json()).karte).toBe("beispiel");
      warnung.mockRestore();
    } finally {
      try {
        rmSync(ordner, { recursive: true, force: true });
      } catch {
        // Windows: Die Datei bleibt offen
      }
    }
  });

  it("holt ein Lager aus Cevi OS und gibt seinen Mitgliedern die Rolle", async () => {
    const { sim, ruf, anmelden } = aufbau();
    expect(sim.status().lager).toBeNull();
    expect((await anmelden("l")).status).toBe(403);
    const { cookie } = await anmelden("e");
    expect((await ruf("POST", "/api/lager-holen/taste", cookie)).status).toBe(200);
    const { lager } = await (await ruf("GET", "/api/lager-holen/auswahl")).json();
    expect(lager).toEqual([{ id: LAGER, name: "Herbstlager", von: "2027-10-09", bis: "2027-10-15", teilnehmende: null, leitende: null }]);
    expect(await (await ruf("POST", "/api/lager-holen/start", "", { lager: LAGER })).json()).toMatchObject({ phase: "fertig" });
    // Ohne Auffrischung (siehe auffrischen.test.ts) steht nur, was wirklich geholt wurde: kein fester «Noch nicht angebunden»-Hinweis
    expect(await (await ruf("GET", "/api/lager-holen/lauf")).json()).toMatchObject({
      schritte: [{ kurz: "Mitglieder", zustand: "fertig", text: "1 im Lager" }],
      hinweise: [],
    });
    expect(sim.status().lager).toMatchObject({ name: "Herbstlager", tage: 7 });
    expect((await anmelden("l")).status).toBe(200);
    expect((await anmelden("x")).status).toBe(403);
  });

  it("gibt nirgends erfundene Daten heraus", async () => {
    const { sim, ruf, anmelden } = aufbau();
    const { cookie } = await anmelden("e");
    expect(sim.status().offen).toEqual(expect.arrayContaining(["abgaben", "nachschlagen", "wissenKiwix"]));
    for (const pfad of ["/api/wissen/wikipedia", "/api/wissen/wiki", "/api/wissen/artikel/wiki/x"]) {
      expect((await ruf("GET", pfad, cookie)).status, pfad).toBe(501);
    }
    for (const pfad of ["/api/lager/heute", "/api/wissen/abgaben", "/api/wissen/sicherheit", "/api/karten/orte", "/api/karten/tiles/14/8529/5765", "/api/karten/gebiet", "/api/ki/verlauf", "/api/handys", "/api/system", "/api/netz/ap", "/api/lager/notfallblatt?q=an"]) {
      expect((await ruf("GET", pfad, cookie)).status, pfad).toBe(501);
    }
    expect((await ruf("GET", "/api/wissen/erste-hilfe", cookie)).status).toBe(200);
    expect(await (await ruf("GET", "/api/lager/notfall", cookie)).json()).toEqual({ adresse: null, kontakte: [] });
    expect((await ruf("POST", "/api/system/herunterfahren", cookie)).status).toBe(501);
    expect(sim.status().eingeschaltet).toBe(true);
    expect(simulation().status().offen).toEqual([]);
  });

  it("schaltet die KI frei, sobald Ollama eingetragen ist, und nur sie", async () => {
    vi.stubEnv("OUTPOST_OLLAMA", "http://127.0.0.1:11434");
    const { sim, ruf, anmelden } = aufbau();
    expect(sim.status().offen).not.toContain("ki");
    expect(sim.status().offen).toContain("abgaben");
    const { cookie } = await anmelden("e");
    expect((await ruf("GET", "/api/ki/verlauf", cookie)).status).toBe(200);
    expect((await ruf("GET", "/api/wissen/abgaben", cookie)).status).toBe(501);
  });
});

const yaml = (pfad: string) => parse(readFileSync(new URL(pfad, import.meta.url), "utf8"));
const schemas = { ...yaml("../../../openapi.yaml").components.schemas, ...yaml("../../../openapi/wissen.yaml").components.schemas };
const ajv = new Ajv2020({ strict: false });
ajv.addSchema({ components: { schemas } }, "v");
const passt = (schema: string, daten: unknown) => {
  expect(ajv.validate(`v#/components/schemas/${schema}`, daten), ajv.errorsText()).toBe(true);
  return daten;
};

const WIKIPEDIA = "wikipedia_de_all_maxi_2026-10";
const KIWIX: Record<string, string> = {
  [`/content/${WIKIPEDIA}/Reh`]:
    '<html><head><title>Reh</title></head><body><h1>Reh</h1><p>Das <a href="Rotfuchs">Reh</a> lebt im Wald.</p><script>alert(1)</script></body></html>',
  [`/suggest?content=${WIKIPEDIA}&term=Reh&count=3`]: JSON.stringify([{ value: "Reh", label: "Reh", kind: "path", path: "Reh" }]),
  [`/suggest?content=${WIKIPEDIA}&term=Reh&count=12`]: JSON.stringify([{ value: "Reh", label: "Reh", kind: "path", path: "Reh" }]),
};
const kiwixStub = ((ziel: URL) => {
  const u = new URL(ziel);
  const body = KIWIX[u.pathname + u.search];
  if (u.pathname === "/suggest" && body === undefined) return Promise.resolve(Response.json([]));
  const typ = u.pathname === "/suggest" ? "application/json" : "text/html";
  return Promise.resolve(body === undefined ? new Response("", { status: 404 }) : new Response(body, { headers: { "Content-Type": typ } }));
}) as typeof fetch;

describe("Echtbetrieb mit Kiwix", () => {
  it("gibt nur Wikipedia, Cevi-Wiki, Artikel, Suche und Verlauf frei", async () => {
    const { sim, ruf, anmelden } = aufbau(kiwixZugang({ url: "http://127.0.0.1:8081", wikipedia: WIKIPEDIA, holen: kiwixStub }));
    const { cookie } = await anmelden("e");
    expect(sim.status().offen).toContain("abgaben");
    expect(sim.status().offen).not.toContain("wissenKiwix");
    // Medikamente, Erste Hilfe, Dokumente und der Rest bleiben zu, auch die Gesundheitsangaben
    for (const pfad of ["/api/wissen/medikamente/mustergel", "/api/wissen/abgaben", "/api/wissen/teilnehmende", "/api/wissen/sicherheit", "/api/wissen/unterlagen", "/api/wissen/dokumente/grundlagen"]) {
      expect((await ruf("GET", pfad, cookie)).status, pfad).toBe(501);
    }

    passt("Wikipedia", await (await ruf("GET", "/api/wissen/wikipedia", cookie)).json());
    const r = await ruf("GET", "/api/wissen/artikel/wikipedia/Reh", cookie);
    expect(r.status).toBe(200);
    const artikel = passt("Artikel", await r.json()) as { abschnitte: { absaetze: { text: string }[][] }[] };
    expect(JSON.stringify(artikel)).not.toContain("alert");
    expect(artikel.abschnitte[0].absaetze[0].map((s) => s.text).join("")).toBe("Das Reh lebt im Wald.");
    expect((await ruf("GET", "/api/wissen/artikel/wikipedia/Gibtsnicht", cookie)).status).toBe(404);
    expect((await ruf("GET", "/api/wissen/artikel/buch/Reh", cookie)).status).toBe(404);
    // Das Cevi-Wiki hat hier kein ZIM
    const wiki = await ruf("GET", "/api/wissen/wiki", cookie);
    expect(wiki.status).toBe(501);
    passt("Fehler", await wiki.json());

    // Die Suche findet nur, was Kiwix kennt: nichts aus den Beispieldaten
    const suche = (await (await ruf("GET", "/api/wissen/suche?q=Reh", cookie)).json()) as { treffer: { art: string; titel: string }[] };
    passt("WissenSuche", suche);
    expect(suche.treffer).toEqual([{ art: "wikipedia", titel: "Reh", text: "Wikipedia", ziel: "/wissen/wikipedia/artikel/Reh" }]);
    // Gefunden wird nur, was echt ist: eigene Erste-Hilfe-Karten, nie Beispielartikel
    const blutung = (await (await ruf("GET", "/api/wissen/suche?q=Blutung", cookie)).json()).treffer as { art: string }[];
    expect(blutung.length).toBeGreaterThan(0);
    expect(blutung.every((t) => t.art === "erste-hilfe")).toBe(true);
    expect((await (await ruf("GET", "/api/wissen/suche?q=Blutung&in=wikipedia", cookie)).json()).treffer).toEqual([]);
    expect((await (await ruf("GET", "/api/wissen/zuletzt", cookie)).json()).eintraege).toMatchObject([{ art: "wikipedia", titel: "Reh" }]);
  });

  it("meldet 503, wenn Kiwix nicht antwortet, und lässt die Suche in allem weiterlaufen", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const tot = (() => Promise.reject(new TypeError("fetch failed"))) as unknown as typeof fetch;
    const { ruf, anmelden } = aufbau(kiwixZugang({ url: "http://127.0.0.1:8081", wikipedia: WIKIPEDIA, holen: tot }));
    const { cookie } = await anmelden("e");
    for (const pfad of ["/api/wissen/wikipedia", "/api/wissen/artikel/wikipedia/Reh", "/api/wissen/suche?q=Reh&in=wikipedia"]) {
      const r = await ruf("GET", pfad, cookie);
      expect(r.status, pfad).toBe(503);
      expect(passt("Fehler", await r.json())).toMatchObject({ code: "KIWIX" });
    }
    expect((await ruf("GET", "/api/wissen/suche?q=Reh", cookie)).status).toBe(200);
  });
});
