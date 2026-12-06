import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { simulation } from "../src/simulation.ts";
import { anmelden } from "./helfer.ts";

afterEach(() => vi.useRealTimers());

async function als(person: string) {
  const sim = simulation();
  const a = app(sim);
  const cookie = await anmelden(a, sim, person);
  const hole = (pfad: string) => a.request(`/api/lager/notfallblatt${pfad}`, { headers: { Cookie: cookie } });
  const protokoll = () => sim.module.find((m) => m.name === "notfall")!.stand!();
  return { sim, hole, protokoll };
}

describe("Notfallblatt-Suche", () => {
  it("gibt ohne Suchwort oder mit einem Zeichen nichts her", async () => {
    const { hole } = await als("specht");
    for (const pfad of ["", "?q=", "?q=m", "?q=%20m%20", `?q=${"a".repeat(61)}`]) expect((await hole(pfad)).status, pfad).toBe(400);
  });

  it("liefert nur Name und Gruppe der Treffer, auch über den Cevi-Namen", async () => {
    const { hole } = await als("specht");
    const { treffer, mehr } = await (await hole("?q=MI")).json();
    expect(treffer.map((t: { name: string }) => t.name)).toEqual(["Mila Keller", "Mia Steiner", "Emil Widmer", "Jamila Frei"]);
    expect(Object.keys(treffer[0])).toEqual(["id", "name", "gruppe"]);
    expect(mehr).toBe(false);
    expect((await (await hole("?q=möwe")).json()).treffer).toHaveLength(1);
  });

  it("kappt lange Trefferlisten", async () => {
    const { hole } = await als("specht");
    const { treffer, mehr } = await (await hole("?q=er")).json();
    expect(treffer).toHaveLength(6);
    expect(mehr).toBe(true);
  });
});

describe("Notfallblatt öffnen", () => {
  it("protokolliert jedes Öffnen mit Person und Blatt, ohne Inhalt", async () => {
    const { hole, protokoll } = await als("specht");
    await hole("?q=mi");
    expect(protokoll()).toBe("Zugriffe auf Gesundheitsangaben: 0");
    await hole("/t1");
    await hole("/t1");
    expect(protokoll()).toMatch(/^Zugriffe auf Gesundheitsangaben: 2 · \S+ specht t1 Blatt · \S+ specht t1 Blatt$/);
  });

  it("verweigert ohne Recht und protokolliert dann kein Öffnen", async () => {
    const { hole, protokoll } = await als("luchs");
    const antwort = await hole("/t1");
    expect(antwort.status).toBe(403);
    expect(await antwort.text()).not.toContain("Mila");
    expect((await hole("?q=mi")).status).toBe(403);
    expect(protokoll()).toBe("Zugriffe auf Gesundheitsangaben: 0");
  });

  it("endet mit der Sitzung nach Leerlauf", async () => {
    vi.useFakeTimers();
    const { hole } = await als("specht");
    expect((await hole("/t1")).status).toBe(200);
    vi.advanceTimersByTime(300_000);
    expect((await hole("/t1")).status).toBe(401);
  });

  it("gibt ohne Lager nichts heraus, das Protokoll bleibt", async () => {
    const { sim, hole, protokoll } = await als("dachs");
    await hole("/t1");
    sim.setzeLager(null);
    expect((await hole("/t1")).status).toBe(404);
    expect(await (await hole("?q=mi")).json()).toEqual({ treffer: [], mehr: false });
    expect(protokoll()).toContain("Gesundheitsangaben: 1");
  });
});
