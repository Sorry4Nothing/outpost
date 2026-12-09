import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { netzArt } from "../src/netz/echt.ts";
import { simulation } from "../src/simulation.ts";

const basis = mkdtempSync(join(tmpdir(), "netz-"));
afterAll(() => rmSync(basis, { recursive: true, force: true }));

function anschluss(name: string, carrier: string, ...ordner: string[]) {
  mkdirSync(join(basis, name), { recursive: true });
  for (const o of ordner) mkdirSync(join(basis, name, o), { recursive: true });
  writeFileSync(join(basis, name, "carrier"), `${carrier}\n`);
}

describe("echte Netzanzeige", () => {
  it("zählt nur echte, verbundene Anschlüsse, Kabel vor WLAN", () => {
    anschluss("lo", "1");
    expect(netzArt(basis)).toBe("keins");
    anschluss("wlan0", "1", "device", "wireless");
    expect(netzArt(basis)).toBe("wlan");
    anschluss("enp1s0", "0", "device");
    expect(netzArt(basis)).toBe("wlan");
    anschluss("enp1s0", "1", "device");
    expect(netzArt(basis)).toBe("kabel");
    expect(netzArt(join(basis, "gibtsnicht"))).toBe("keins");
  });

  it("ersetzt im Status die simulierte Anzeige", () => {
    expect(simulation({ netz: () => "kabel" }).status().netz).toBe("kabel");
    expect(simulation().status().netz).toBe("keins");
  });
});
