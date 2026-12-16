import { describe, expect, it } from "vitest";
import { personenSpeicher } from "../src/personen.ts";
import type { Pico } from "../src/sensor/leitung.ts";
import { antwort, BEFEHL } from "../src/sensor/protokoll.ts";
import { treiber } from "../src/sensor/treiber.ts";
import { simulation } from "../src/simulation.ts";

const wer = (id: string) => ({ id, name: id, ceviName: null, entwickler: id === "a" });
const xor = (b: number[]) => b.reduce((x, y) => x ^ y, 0);
const paket = (b: number[]) => [0xf5, ...b, xor(b), 0xf5];

// Sensor im Speicher: Plätze mit Vorlagen; «liegt» ist der Platz, dessen Finger aufliegt
function nachgestellt() {
  const sensor = { plaetze: new Map<number, Buffer>(), liegt: 0, naechste: [] as number[], pico: null as unknown as Pico };
  const senden = async (b: Buffer) => {
    const nr = b[1];
    const platz = (b[2] << 8) | b[3];
    const kopf = (q1 = 0, q2 = 0, q3 = 0) => paket([nr, q1, q2, q3, 0]);
    let roh = kopf();
    if (nr === BEFEHL.alleLoeschen) sensor.plaetze.clear();
    if (nr === BEFEHL.loeschen) sensor.plaetze.delete(platz);
    if (nr <= 3) {
      const code = sensor.naechste.shift() ?? 0;
      roh = kopf(0, 0, code);
      if (!code && nr === 3) sensor.plaetze.set(platz, Buffer.from([b[2], b[3], 1, 42]));
    }
    if (nr === BEFEHL.erkennen) {
      roh = sensor.plaetze.has(sensor.liegt) ? kopf(sensor.liegt >> 8, sensor.liegt & 0xff, 1) : kopf(0, 0, 5);
    }
    if (nr === BEFEHL.vorlageHolen) roh = [...kopf(0, 4), ...paket([...sensor.plaetze.get(platz)!])];
    if (nr === BEFEHL.vorlageSetzen) sensor.plaetze.set(b.readUInt16BE(9), Buffer.from(b.subarray(9, -2)));
    return antwort(Buffer.from(roh), nr);
  };
  sensor.pico = { senden, schlafen: async () => {}, abbrechen: () => {}, led: () => {} };
  return sensor;
}

function aufbau() {
  const speicher = personenSpeicher();
  speicher.abgleichen([wer("a"), wer("b")]);
  const sensor = nachgestellt();
  return { speicher, sensor, t: treiber(speicher, sensor.pico, { pause: 0 }) };
}
async function erfassen(t: ReturnType<typeof treiber>, person: string) {
  for (const n of [1, 2, 3]) expect(await t.aufnahme(person, n)).toBe("ok");
}

describe("Treiber des Fingerabdrucksensors", () => {
  it("speichert den Abdruck und erkennt danach die Person", async () => {
    const { speicher, sensor, t } = aufbau();
    await erfassen(t, "a");
    await erfassen(t, "b");
    expect(speicher.finden("a")!.finger).toBe(true);
    sensor.liegt = speicher.vorlage("b")!.readUInt16BE(0);
    expect(await t.erkennen()).toBe("b");
    sensor.liegt = 99;
    expect(await t.erkennen()).toBe("unbekannt");
  });

  it("füllt einen neuen Sensor aus der Datenbank", async () => {
    const { speicher, t } = aufbau();
    await erfassen(t, "a");
    const neu = nachgestellt();
    neu.plaetze.set(7, Buffer.from([0, 7, 1, 1]));
    await treiber(speicher, neu.pico).fuellen();
    expect([...neu.plaetze]).toEqual([[1, speicher.vorlage("a")]]);
  });

  it("behält den alten Abdruck, wenn das neue Erfassen scheitert", async () => {
    const { speicher, sensor, t } = aufbau();
    await erfassen(t, "a");
    const alt = speicher.vorlage("a");
    sensor.naechste = [0, 1];
    expect(await t.aufnahme("a", 1)).toBe("ok");
    expect(await t.aufnahme("a", 2)).toBe("nochmals");
    expect(speicher.vorlage("a")).toEqual(alt);
    expect(sensor.plaetze.get(1)).toEqual(alt);
  });

  it("mischt keine Personen und meldet einen schon erfassten Finger", async () => {
    const { sensor, t } = aufbau();
    await t.aufnahme("a", 1);
    expect(await t.aufnahme("b", 2)).toBe("zeit");
    sensor.naechste = [7];
    expect(await t.aufnahme("b", 1)).toBe("belegt");
  });

  it("löscht in der Datenbank und im Sensor", async () => {
    const { speicher, sensor, t } = aufbau();
    await erfassen(t, "a");
    await t.loeschen("a");
    expect(speicher.finden("a")!.finger).toBe(false);
    expect(sensor.plaetze.size).toBe(0);
  });
});

describe("Rückmeldung bei einer Berührung", () => {
  it("meldet zuerst «liest», danach den Finger oder «zu kurz»", async () => {
    const sim = simulation();
    let fertig: (person: string | null) => void = () => {};
    sim.sensor = { erkennen: () => new Promise<string | null>((r) => (fertig = r)) } as unknown as ReturnType<typeof treiber>;
    const erster = sim.beruehrt();
    expect(sim.status()).toMatchObject({ sensor: "liest", finger: false });
    fertig(null);
    await erster;
    expect(sim.status()).toMatchObject({ sensor: "zu_kurz", finger: false });
    const zweiter = sim.beruehrt();
    fertig("dachs");
    await zweiter;
    expect(sim.status()).toMatchObject({ sensor: null, finger: true });
  });
});
