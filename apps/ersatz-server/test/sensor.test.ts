import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { leitung } from "../src/sensor/leitung.ts";
import { antwort, BEFEHL, befehl, mitDaten } from "../src/sensor/protokoll.ts";

const hex = (t: string) => Buffer.from(t.replaceAll(" ", ""), "hex");

describe("Protokoll des Sensors", () => {
  it("baut Befehle mit Prüfsumme", () => {
    expect(befehl(BEFEHL.anzahl)).toEqual(hex("f5 09 00 00 00 00 09 f5"));
    expect(befehl(BEFEHL.erfassen1, 0x01, 0xf4, 1)).toEqual(hex("f5 01 01 f4 01 00 f5 f5"));
    expect(mitDaten(BEFEHL.vorlageSetzen, hex("01 02 04"))).toEqual(hex("f5 41 00 03 00 00 42 f5 f5 01 02 04 07 f5"));
  });

  it("liest Antworten mit und ohne Daten", () => {
    expect(antwort(hex("f5 09 00 02 00 00 0b f5"), BEFEHL.anzahl)).toMatchObject({ q1: 0, q2: 2, q3: 0 });
    expect(antwort(hex("f5 31 00 03 00 00 32 f5 f5 01 02 04 07 f5"), BEFEHL.vorlageHolen).daten).toEqual(hex("01 02 04"));
  });

  it.each([
    ["leer", ""],
    ["mit falscher Prüfsumme", "f5 09 00 02 00 00 00 f5"],
    ["zu einem anderen Befehl", "f5 04 00 00 00 00 04 f5"],
    ["abgeschnitten", "f5 09 00 02"],
  ])("weist eine Antwort ab, die %s ist", (_, roh) => {
    expect(() => antwort(hex(roh), BEFEHL.anzahl)).toThrow();
  });
});

describe("Leitung zum Pico", () => {
  it("schickt Befehle nacheinander und meldet Berührungen", async () => {
    const ein = new PassThrough();
    const raus: string[] = [];
    const beruehrt: boolean[] = [];
    const { senden, schlafen } = leitung(ein, (z) => raus.push(z), (an) => beruehrt.push(an));
    const erste = senden(befehl(BEFEHL.anzahl));
    const zweite = senden(befehl(BEFEHL.loeschen, 1, 0xf4));
    await new Promise((r) => setImmediate(r));
    expect(raus).toEqual(["f5090000000009f5 5000\n"]);
    ein.write("T 1\r\nR f50900020000" + "0bf5\r\nT 0\r\n");
    expect(await erste).toMatchObject({ q2: 2 });
    await new Promise((r) => setImmediate(r));
    expect(raus).toHaveLength(2);
    ein.write("R \r\n");
    await expect(zweite).rejects.toThrow("keine Antwort");
    expect(beruehrt).toEqual([true, false]);
    await schlafen();
    expect(raus.at(-1)).toBe("S\n");
  });

  it("meldet die Taste und setzt die LED, auch während eine Antwort aussteht", async () => {
    const ein = new PassThrough();
    const raus: string[] = [];
    let gedrueckt = 0;
    const pico = leitung(ein, (z) => raus.push(z), () => {}, () => gedrueckt++);
    const erste = pico.senden(befehl(BEFEHL.anzahl));
    await new Promise((r) => setImmediate(r));
    pico.led("laeuft");
    expect(raus.at(-1)).toBe("L laeuft\n");
    ein.write("K\r\nR f50900020000" + "0bf5\r\n");
    await erste;
    expect(gedrueckt).toBe(1);
  });
});
