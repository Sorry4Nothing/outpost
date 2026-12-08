import { describe, expect, it } from "vitest";
import { app } from "../src/app.ts";

const JSON_KOPF = { "Content-Type": "application/json" };
const aktion = (a: ReturnType<typeof app>, body: unknown) =>
  a.request("/sim/api", { method: "POST", headers: JSON_KOPF, body: JSON.stringify(body) });

describe("Simulation", () => {
  it("weist unbekannte Aktionen und Felder ab", async () => {
    const a = app();
    expect((await aktion(a, { art: "finger", person: "x".repeat(65) })).status).toBe(400);
    expect((await aktion(a, { art: "sync", extra: 1 })).status).toBe(400);
    expect((await aktion(a, null)).status).toBe(400);
  });

  it("fehlt samt Tastenkürzeln, sobald echte Personen auf dem Koffer liegen", async () => {
    const a = app(undefined, false);
    expect((await aktion(a, { art: "finger", person: "dachs" })).status).toBe(404);
    expect((await a.request("/sim/sim.js")).status).toBe(404);
    expect(await (await a.request("/")).text()).not.toContain("/sim/");
  });

  it("simuliert Fehler der API", async () => {
    const a = app();
    await aktion(a, { art: "fehler", an: true });
    expect((await a.request("/api/koffer/status")).status).toBe(500);
    await aktion(a, { art: "fehler", an: false });
    expect((await a.request("/api/koffer/status")).status).toBe(200);
  });
});

describe("Schutz und Auslieferung", () => {
  it("weist fremde Hosts und fremde Formulare ab", async () => {
    const a = app();
    expect((await a.request("http://boese.example/api/koffer/status")).status).toBe(403);
    const formular = await a.request("/api/system/herunterfahren", {
      method: "POST",
      headers: { "Content-Type": "text/plain", Origin: "http://boese.example" },
    });
    expect(formular.status).toBe(403);
  });

  it("liefert die Oberfläche mit strenger CSP aus", async () => {
    const a = app();
    const seite = await a.request("/");
    expect(seite.headers.get("Content-Security-Policy")).toContain("script-src 'self';");
    expect(await seite.text()).toContain("/sim/tasten.js");
    for (const pfad of ["/js/app.js", "/css/tokens.css", "/symbole.svg", "/sim", "/sim/sim.js"]) {
      expect((await a.request(pfad)).status, pfad).toBe(200);
    }
  });

  it("gibt keine Dateien ausserhalb von Oberfläche und Simulation heraus", async () => {
    for (const pfad of ["/src/app.ts", "/package.json", "/sim/../src/app.ts", "/..%2fersatz-server%2fsrc%2fapp.ts"]) {
      expect((await app().request(pfad)).status, pfad).toBe(404);
    }
  });
});
