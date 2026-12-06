import { afterEach, describe, expect, it, vi } from "vitest";
import { rest, sensorFrei, zeitraum } from "../js/module/lager-holen/seite.js";
import { abfragen, zustand } from "../js/zustand.js";

afterEach(() => vi.unstubAllGlobals());

describe("Lager holen", () => {
  it("meldet mit einem Finger niemanden an, solange eine Seite den Sensor belegt", async () => {
    const aufrufe = [];
    vi.stubGlobal("fetch", async (pfad) => {
      aufrufe.push(pfad);
      if (pfad === "/api/koffer/status") return Response.json({ finger: true });
      return Response.json({ code: "NICHT_ANGEMELDET" }, { status: 401 });
    });
    zustand.sensorBelegt = true;
    await abfragen();
    zustand.sensorBelegt = false;
    expect(aufrufe).not.toContain("/api/koffer/finger");
  });

  it("meldet gleich nach der Sync-Taste niemanden an, bei der ersten Abfrage schon", async () => {
    let nr = 1;
    let aufrufe = [];
    vi.stubGlobal("fetch", async (pfad) => {
      aufrufe.push(pfad);
      if (pfad === "/api/koffer/status") return Response.json({ finger: true, ereignis: { nr } });
      return Response.json({ code: "KEIN_FINGER" }, { status: pfad === "/api/koffer/ich" ? 401 : 409 });
    });
    const liestSensor = async () => {
      aufrufe = [];
      await abfragen();
      return aufrufe.includes("/api/koffer/finger");
    };
    zustand.status = null;
    expect(await liestSensor()).toBe(true);
    nr = 2;
    expect(await liestSensor()).toBe(false);
    expect(await liestSensor()).toBe(true);
  });

  it("gibt den Sensor frei, sobald das Lager übergeben und das Holen zu Ende ist", () => {
    expect(sensorFrei("fertig", true)).toBe(true);
    expect(sensorFrei("abgebrochen", true)).toBe(true);
    expect(sensorFrei("abgebrochen", false)).toBe(false);
    expect(sensorFrei("laeuft", true)).toBe(false);
    expect(sensorFrei("gesperrt", false)).toBe(false);
  });

  it("schreibt Zeitraum und Restzeit wie im Entwurf", () => {
    expect(zeitraum("2027-07-03", "2027-07-12")).toBe("03.–12.07.2027");
    expect(zeitraum("2027-09-29", "2027-10-02")).toBe("29.09.–02.10.2027");
    expect(rest(20)).toBe("Noch weniger als eine Minute.");
    expect(rest(360)).toBe("Noch etwa 6 Minuten.");
  });
});
