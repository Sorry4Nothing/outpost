import { describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { simulation } from "../src/simulation.ts";
import { zeitpunkt } from "../src/wissen/medikamente.ts";
import { anmelden, JSON_KOPF } from "./helfer.ts";

async function angemeldet(person: string, sim = simulation()) {
  const a = app(sim);
  const Cookie = await anmelden(a, sim, person);
  const holen = (pfad: string) => a.request(pfad, { headers: { Cookie } });
  const json = async (pfad: string) => (await holen(pfad)).json();
  const eintragen = (body: object) =>
    a.request("/api/wissen/abgaben", { method: "POST", headers: { ...JSON_KOPF, Cookie }, body: JSON.stringify(body) });
  return { sim, holen, json, eintragen };
}

const ABGABE = { teilnehmer: "t2", medikament: "mustergel", menge: "wenig", uhrzeit: new Date().toTimeString().slice(0, 5), grund: "Stich" };

describe("Medikamentenabgabe", () => {
  it("trägt ein, wer eingetragen hat, bestimmt die Sitzung, und löscht bei der Rückgabe", async () => {
    const k = await angemeldet("specht");
    expect((await k.eintragen({ ...ABGABE, von: "Dachs" })).status).toBe(400);
    const r = await k.eintragen(ABGABE);
    expect(r.status).toBe(201);
    expect((await r.json()).von).toBe("Specht");
    expect((await k.json("/api/wissen/abgaben")).abgaben[0].grund).toBe("Stich");

    k.sim.setzeLager(null);
    const dachs = await angemeldet("dachs", k.sim);
    expect((await dachs.json("/api/wissen/abgaben")).abgaben).toEqual([]);
    expect((await dachs.json("/api/wissen/teilnehmende")).teilnehmende).toEqual([]);
  });

  it("nimmt den Auszug aus dem Notfallblatt und protokolliert jeden Zugriff", async () => {
    const k = await angemeldet("specht");
    expect(await k.json("/api/wissen/teilnehmende/t3/gesundheit")).toEqual({
      rezeptfrei: false,
      allergien: "Lebensmittel: Haselnüsse",
    });
    expect((await k.json("/api/lager/notfallblatt/t3")).rezeptfrei).toBe("Nur nach Rücksprache mit den Eltern");
    expect(k.sim.zugriffe.map(({ person, blatt, art }) => `${person} ${blatt} ${art}`)).toEqual([
      "specht t3 Auszug",
      "specht t3 Blatt",
    ]);
    const luchs = await angemeldet("luchs", k.sim);
    expect((await luchs.holen("/api/wissen/teilnehmende/t3/gesundheit")).status).toBe(403);
    expect(k.sim.zugriffe).toHaveLength(2);
  });

  it("weist leere Angaben und Unbekannte ab", async () => {
    const k = await angemeldet("specht");
    expect((await k.eintragen({ ...ABGABE, menge: "  " })).status).toBe(400);
    expect((await k.eintragen({ ...ABGABE, uhrzeit: "25:00" })).status).toBe(400);
    expect((await k.eintragen({ ...ABGABE, teilnehmer: "t99" })).status).toBe(404);
    expect((await k.eintragen({ ...ABGABE, medikament: "gibtsnicht" })).status).toBe(404);
  });

  it("kennt keine Zeit in der Zukunft, aber den Abend von gestern", () => {
    const jetzt = new Date(2027, 6, 5, 8, 0);
    expect(zeitpunkt("07:30", jetzt)).toEqual(new Date(2027, 6, 5, 7, 30));
    expect(zeitpunkt("09:00", jetzt)).toBeNull();
    expect(zeitpunkt("23:50", jetzt)).toEqual(new Date(2027, 6, 4, 23, 50));
  });
});

describe("Unterlagen", () => {
  it.each([
    ["fuchs", 200],
    ["luchs", 404],
    ["specht", 404],
  ])("Budget für %s: %i", async (person, status) => {
    const k = await angemeldet(person);
    expect((await k.holen("/api/wissen/dokumente/budget")).status).toBe(status);
    expect((await k.holen("/api/wissen/dokumente/budget/seiten/1")).status).toBe(status);
    for (const pfad of ["/api/wissen/unterlagen", "/api/wissen/suche?q=budget"]) {
      expect(JSON.stringify(await k.json(pfad)).includes("Budget")).toBe(status === 200);
    }
  });

  it("sind ohne Lager weg, J+S bleibt", async () => {
    const sim = simulation();
    sim.setzeLager(null);
    const k = await angemeldet("dachs", sim);
    expect((await k.json("/api/wissen/unterlagen")).gruppen).toEqual([]);
    expect((await k.holen("/api/wissen/dokumente/notfallplan")).status).toBe(404);
    expect((await k.holen("/api/wissen/dokumente/grundlagen")).status).toBe(200);
    expect((await k.holen("/api/wissen/dokumente/grundlagen/seiten/33")).status).toBe(404);
  });
});

describe("Zuletzt", () => {
  it("gehört nur der Person und ist bei der Rückgabe weg", async () => {
    const fuchs = await angemeldet("fuchs");
    await fuchs.holen("/api/wissen/erste-hilfe/blutung");
    expect((await fuchs.json("/api/wissen/zuletzt")).eintraege[0].titel).toBe("Starke Blutung");
    const luchs = await angemeldet("luchs", fuchs.sim);
    expect((await luchs.json("/api/wissen/zuletzt")).eintraege).toEqual([]);
    fuchs.sim.setzeLager(null);
    fuchs.sim.setzeLager({ name: "Neu", tag: 1, tage: 1, teilnehmende: 0, synchronisiert: "2027-07-01T00:00:00Z" });
    const wieder = await angemeldet("fuchs", fuchs.sim);
    expect((await wieder.json("/api/wissen/zuletzt")).eintraege).toEqual([]);
  });
});
