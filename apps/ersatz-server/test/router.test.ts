import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { routerVerbindung } from "../src/netz/router.ts";
import { simulation } from "../src/simulation.ts";
import { JSON_KOPF } from "./helfer.ts";

// Router im Speicher: prüft die Anmeldung wie GL.iNet und kennt zwei Netze
function nachgestellt() {
  const router = { sitzung: "", anmeldungen: 0, ziel: "", zustand: 0, schluessel: "lager-geheim", kabel: false };
  const holen = (async (_url: string, init: RequestInit) => {
    const { method, params } = JSON.parse(String(init.body));
    const antwort = (result: unknown) => Response.json({ result });
    if (method === "challenge") return antwort({ alg: 5, salt: "abc", nonce: "n1", "hash-method": "sha256" });
    if (method === "login") {
      router.anmeldungen++;
      const richtig = createHash("sha256").update("root:$5$abc$geheim:n1").digest("hex");
      if (params.hash !== richtig) return Response.json({ error: { code: -32000, message: "Access denied" } });
      router.sitzung = `s${router.anmeldungen}`;
      return antwort({ sid: router.sitzung });
    }
    const [sid, modul, was, args] = params;
    if (sid !== router.sitzung) return Response.json({ error: { code: -32000, message: "Access denied" } });
    if (modul === "system") {
      const anschluss = (name: string, online: boolean) => ({ interface: name, up: true, online });
      return antwort({ network: [anschluss("wan", router.kabel), anschluss("wwan", router.zustand === 2)] });
    }
    if (was === "scan") {
      const netz = (ssid: string, signal: number, enabled = true) => ({ ssid, signal, encryption: { enabled } });
      return antwort({ res: [netz("Lagerhaus", -80), netz("Lagerhaus", -50), netz("Gast", -70, false), netz("", -40)] });
    }
    if (was === "connect") {
      router.ziel = args.ssid;
      router.zustand = args.key && args.key !== router.schluessel ? 3 : 2;
      return antwort(null);
    }
    return antwort({ state: router.zustand, ssid: router.ziel });
  }) as typeof fetch;
  const crypt = async (alg: number, salt: string, passwort: string) => `$${alg}$${salt}$${passwort}`;
  const verbindung = (passwort = "geheim") => routerVerbindung({ passwort, holen, crypt, takt: 0 });
  return { router, verbindung };
}

describe("Reise-Router", () => {
  it("meldet sich an und zeigt jedes WLAN einmal, das stärkste zuerst", async () => {
    const { verbindung } = nachgestellt();
    expect(await verbindung().wlans()).toEqual([
      { ssid: "Lagerhaus", signal: 4, gesichert: true },
      { ssid: "Gast", signal: 2, gesichert: false },
    ]);
  });

  it("verbindet, meldet ein falsches Passwort und meldet sich nach Ablauf neu an", async () => {
    const { router, verbindung } = nachgestellt();
    const v = verbindung();
    expect(await v.verbinden("Lagerhaus", "falsch-falsch")).toBe("fehlgeschlagen");
    expect(v.ssid()).toBeNull();
    router.sitzung = "abgelaufen";
    expect(await v.verbinden("Lagerhaus", "lager-geheim")).toBe("ok");
    expect(v.ssid()).toBe("Lagerhaus");
    expect(router.anmeldungen).toBe(2);
  });

  it("weiss, womit der Router ins Internet geht", async () => {
    const { router, verbindung } = nachgestellt();
    const v = verbindung();
    expect(v.internet()).toBeNull();
    await v.nachsehen();
    expect(v.internet()).toBe("keins");
    await v.verbinden("Gast");
    expect(v.internet()).toBe("wlan");
    router.kabel = true;
    await v.nachsehen();
    expect(v.internet()).toBe("kabel");
  });

  it("versucht ein falsches Router-Passwort nicht immer wieder", async () => {
    const { router, verbindung } = nachgestellt();
    const v = verbindung("falsch");
    await expect(v.wlans()).rejects.toThrow("Access denied");
    await expect(v.wlans()).rejects.toThrow("später");
    expect(router.anmeldungen).toBe(1);
  });

  it("ersetzt am Koffer die erfundene Liste", async () => {
    const { verbindung } = nachgestellt();
    const sim = simulation({ router: verbindung() });
    const a = app(sim);
    expect((await (await a.request("/api/netz/wlans")).json()).wlans[0].ssid).toBe("Lagerhaus");
    const verbinden = (passwort: string) =>
      a.request("/api/netz/verbinden", { method: "POST", headers: JSON_KOPF, body: JSON.stringify({ ssid: "Lagerhaus", passwort }) });
    expect((await verbinden("falsch-falsch")).status).toBe(422);
    expect(await (await verbinden("lager-geheim")).json()).toMatchObject({ netz: "wlan", ssid: "Lagerhaus" });
    const ohne = app(simulation({ router: routerVerbindung({ passwort: "" }) }));
    expect((await ohne.request("/api/netz/wlans")).status).toBe(502);
  });
});
