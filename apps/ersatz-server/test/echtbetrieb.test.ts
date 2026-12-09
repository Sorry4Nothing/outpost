import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { ceviZugang } from "../src/cevi.ts";
import { personenSpeicher } from "../src/personen.ts";
import { simulation } from "../src/simulation.ts";
import { JSON_KOPF } from "./helfer.ts";

const LAGER = "6f1d2c3a-0000-4000-8000-000000000001";
const holen = (async (ziel: URL) =>
  Response.json(
    ziel.pathname.endsWith("/mitglieder")
      ? [{ personId: "l", rolle: "lagerleitung", sanitaet: false }]
      : [{ id: LAGER, titel: "Herbstlager", von: "2027-10-09", bis: "2027-10-15" }],
  )) as typeof fetch;

function aufbau() {
  const personen = personenSpeicher();
  personen.abgleichen(
    ["e", "l", "x"].map((id) => ({ id, name: id, ceviName: null, entwickler: id === "e" })),
  );
  for (const id of ["e", "l", "x"]) personen.fingerSpeichern(id);
  const sim = simulation({ personen, cevi: ceviZugang("https://cevi.example", "schluessel", holen), netz: () => "kabel" });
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
  it("holt ein Lager aus Cevi OS und gibt seinen Mitgliedern die Rolle", async () => {
    const { sim, ruf, anmelden } = aufbau();
    expect(sim.status().lager).toBeNull();
    expect((await anmelden("l")).status).toBe(403);
    const { cookie } = await anmelden("e");
    expect((await ruf("POST", "/api/lager-holen/taste", cookie)).status).toBe(200);
    const { lager } = await (await ruf("GET", "/api/lager-holen/auswahl")).json();
    expect(lager).toEqual([{ id: LAGER, name: "Herbstlager", von: "2027-10-09", bis: "2027-10-15", teilnehmende: null, leitende: null }]);
    expect(await (await ruf("POST", "/api/lager-holen/start", "", { lager: LAGER })).json()).toMatchObject({ phase: "fertig" });
    expect(sim.status().lager).toMatchObject({ name: "Herbstlager", tage: 7 });
    expect((await anmelden("l")).status).toBe(200);
    expect((await anmelden("x")).status).toBe(403);
  });

  it("gibt nirgends erfundene Daten heraus", async () => {
    const { sim, ruf, anmelden } = aufbau();
    const { cookie } = await anmelden("e");
    expect(sim.status().offen).toContain("wissen");
    for (const pfad of ["/api/lager/heute", "/api/wissen/erste-hilfe", "/api/karten/orte", "/api/ki/verlauf", "/api/handys", "/api/system", "/api/netz/ap", "/api/lager/notfallblatt?q=an"]) {
      expect((await ruf("GET", pfad, cookie)).status, pfad).toBe(501);
    }
    expect(await (await ruf("GET", "/api/lager/notfall", cookie)).json()).toEqual({ adresse: null, kontakte: [] });
    expect((await ruf("POST", "/api/system/herunterfahren", cookie)).status).toBe(501);
    expect(sim.status().eingeschaltet).toBe(true);
    expect(simulation().status().offen).toEqual([]);
  });

  it("schaltet die KI frei, sobald Ollama eingetragen ist, und nur sie", async () => {
    vi.stubEnv("OUTPOST_OLLAMA", "http://127.0.0.1:11434");
    const { sim, ruf, anmelden } = aufbau();
    expect(sim.status().offen).not.toContain("ki");
    expect(sim.status().offen).toContain("wissen");
    const { cookie } = await anmelden("e");
    expect((await ruf("GET", "/api/ki/verlauf", cookie)).status).toBe(200);
    expect((await ruf("GET", "/api/wissen/erste-hilfe", cookie)).status).toBe(501);
  });
});
