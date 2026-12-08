import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { MITGLIEDER, PERSONEN } from "../src/beispiellager.ts";
import { RECHTE, rechteVon, verlangt } from "../src/rechte.ts";
import { FINGER_MS, simulation } from "../src/simulation.ts";
import { anmelden, JSON_KOPF } from "./helfer.ts";

const finger = (a: ReturnType<typeof app>, body?: string) =>
  a.request("/api/koffer/finger", { method: "POST", headers: JSON_KOPF, body });
const ich = (a: ReturnType<typeof app>, cookie: string) => a.request("/api/koffer/ich", { headers: { Cookie: cookie } });
const von = (id: string, mitLager = true) =>
  rechteVon(PERSONEN.find((p) => p.id === id)!.entwickler, mitLager ? MITGLIEDER.get(id) : undefined);

afterEach(() => vi.useRealTimers());

describe("Rechte", () => {
  it("folgt der Matrix", () => {
    expect(von("dachs")).toEqual(RECHTE);
    expect(von("fuchs")).toEqual(RECHTE.filter((r) => r !== "entwickler"));
    expect(von("specht")).toEqual(["koffer.zugang", "gesundheit.lesen"]);
    expect(von("luchs")).toEqual(["koffer.zugang"]);
    expect(von("biber")).toEqual([]);
  });

  it("gibt Leitung und Mitlesen ohne Sanität nur den Zugang", () => {
    for (const rolle of ["leitung", "team", "lesen"] as const) {
      expect(rechteVon(false, { rolle, sanitaet: false })).toEqual(["koffer.zugang"]);
      expect(rechteVon(false, { rolle, sanitaet: true })).toEqual(["koffer.zugang", "gesundheit.lesen"]);
    }
  });

  it("lässt ohne Lager nur dem Entwickler Rechte", () => {
    for (const p of PERSONEN) expect(von(p.id, false), p.id).toEqual(p.id === "dachs" ? RECHTE : []);
  });

  it("verweigert ohne Sitzung mit 401 und ohne Recht mit 403", async () => {
    const sim = simulation();
    const probe = new Hono().get("/", verlangt(sim, "gesundheit.lesen"), (c) => c.json({ name: c.var.person.name }));
    const mit = async (person: string) => (await probe.request("/", { headers: { Cookie: await anmelden(app(sim), sim, person) } })).status;
    expect((await probe.request("/")).status).toBe(401);
    expect(await mit("luchs")).toBe(403);
    expect(await mit("specht")).toBe(200);
  });
});

describe("Anmeldung", () => {
  it("setzt ein httpOnly-Cookie mit SameSite=Strict und jedes Mal eine neue Kennung", async () => {
    const sim = simulation();
    const a = app(sim);
    sim.ausfuehren({ art: "finger", person: "fuchs" });
    const antwort = await finger(a);
    const kopf = antwort.headers.get("Set-Cookie")!;
    expect(kopf).toMatch(/^sitzung=[0-9a-f-]{36}; Path=\/; HttpOnly; SameSite=Strict$/);
    expect(await antwort.json()).toMatchObject({ name: "Fuchs", rolle: "lagerleitung" });

    const alt = kopf.split(";")[0];
    const neu = await anmelden(a, sim, "fuchs");
    expect(neu).not.toBe(alt);
    expect((await ich(a, alt)).status).toBe(401);
    expect((await ich(a, neu)).status).toBe(200);
    expect(JSON.stringify(sim.alles())).not.toContain(neu.split("=")[1]);
  });

  it("erkennt eine Person erst, wenn ihr Finger erfasst ist", async () => {
    const sim = simulation();
    const a = app(sim);
    sim.ausfuehren({ art: "finger", person: "reh" });
    expect((await (await finger(a)).json()).code).toBe("NICHT_ERKANNT");
    sim.personen.fingerSpeichern("reh");
    expect(await anmelden(a, sim, "reh")).not.toBe("");
  });

  it("nimmt die Person nie aus dem Aufruf, sondern nur vom Sensor", async () => {
    const sim = simulation();
    const a = app(sim);
    expect((await finger(a, '{"person":"dachs"}')).status).toBe(409);
    sim.ausfuehren({ art: "finger", person: "luchs" });
    expect(await (await finger(a, '{"person":"dachs"}')).json()).toMatchObject({ name: "Luchs" });
  });

  it("liest jeden Finger nur einmal und nur kurz", async () => {
    vi.useFakeTimers();
    const sim = simulation();
    const a = app(sim);
    sim.ausfuehren({ art: "finger", person: "dachs" });
    expect(sim.status().finger).toBe(true);
    expect((await finger(a)).status).toBe(200);
    expect((await finger(a)).status).toBe(409);
    sim.ausfuehren({ art: "finger", person: "dachs" });
    vi.advanceTimersByTime(FINGER_MS);
    expect(sim.status().finger).toBe(false);
    expect((await finger(a)).status).toBe(409);
  });

  it("meldet nicht erkannt und kein Zugang und beendet die alte Sitzung", async () => {
    const sim = simulation();
    const a = app(sim);
    for (const [person, status, code] of [["unbekannt", 401, "NICHT_ERKANNT"], ["biber", 403, "KEIN_ZUGANG"]] as const) {
      const cookie = await anmelden(a, sim, "fuchs");
      sim.ausfuehren({ art: "finger", person });
      const antwort = await finger(a);
      expect(antwort.status).toBe(status);
      expect(antwort.headers.get("Set-Cookie")).toBeNull();
      expect((await antwort.json()).code).toBe(code);
      expect((await ich(a, cookie)).status).toBe(401);
    }
  });

  it("lässt ohne Lager nur Entwickler hinein und sagt warum", async () => {
    const sim = simulation();
    const a = app(sim);
    sim.ausfuehren({ art: "lager", geladen: false });
    sim.ausfuehren({ art: "finger", person: "fuchs" });
    expect((await (await finger(a)).json()).meldung).toBe("Fuchs, ohne geladenes Lager können sich nur Entwickler anmelden.");
    expect(await anmelden(a, sim, "dachs")).not.toBe("");
  });

  it("beendet die Sitzung beim Herunterfahren und reagiert ausgeschaltet nicht", async () => {
    const sim = simulation();
    const a = app(sim);
    const cookie = await anmelden(a, sim, "dachs");
    await a.request("/api/system/herunterfahren", { method: "POST", headers: JSON_KOPF });
    expect((await ich(a, cookie)).status).toBe(401);
    expect(await anmelden(a, sim, "dachs")).toBe("");
  });
});
