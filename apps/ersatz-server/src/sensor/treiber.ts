// Fingerabdrucksensor: Die Abdrücke liegen in der Datenbank, der Sensor bekommt eine Kopie zum Vergleichen
import type { Speicher } from "../personen.ts";
import type { Pico } from "./leitung.ts";
import { BEFEHL, befehl, mitDaten, OK } from "./protokoll.ts";

// So oft muss der Finger aufliegen, bis der Abdruck gespeichert ist
export const AUFNAHMEN = 3;
const PLAETZE = 500;
const KEIN_TREFFER = 0x05;
const SCHON_ERFASST = 0x07;

export type Aufnahme = "ok" | "zeit" | "nochmals" | "belegt";
export type Sensor = ReturnType<typeof treiber>;

const bytes = (platz: number) => [platz >> 8, platz & 0xff] as const;
// Eine Vorlage beginnt mit der Nummer ihres Platzes
const platzVon = (vorlage: Buffer) => vorlage.readUInt16BE(0);
const warte = (ms: number) => new Promise((fertig) => setTimeout(fertig, ms));

export function treiber(speicher: Speicher, pico: Pico, { pause = 1500, geduld = 90_000 } = {}) {
  let erfassung: { person: string; platz: number; alt: Buffer | null; frist?: NodeJS.Timeout } | null = null;

  const loeschenImSensor = (platz: number) => pico.senden(befehl(BEFEHL.loeschen, ...bytes(platz)));

  async function setzen(vorlage: Buffer) {
    const r = await pico.senden(mitDaten(BEFEHL.vorlageSetzen, vorlage));
    if (r.q3 !== OK) console.error(`Sensor nimmt Platz ${platzVon(vorlage)} nicht an`);
  }

  function freierPlatz() {
    const belegt = new Set(speicher.vorlagen().map((v) => platzVon(v.vorlage)));
    for (let platz = 1; platz <= PLAETZE; platz++) if (!belegt.has(platz)) return platz;
    throw new Error("Der Sensor ist voll");
  }

  // Bricht das Erfassen ab; wer neu erfasst wurde, behält den bisherigen Abdruck
  async function abbrechen() {
    const e = erfassung;
    if (!e) return;
    erfassung = null;
    clearTimeout(e.frist);
    pico.abbrechen();
    await loeschenImSensor(e.platz).catch(() => {});
    if (e.alt) await setzen(e.alt).catch(() => {});
    await pico.schlafen();
  }

  return {
    abbrechen,

    // shortcut: bei jedem Verbinden ganz neu füllen, rund 30 s je 150 Personen; sonst Plätze vergleichen
    async fuellen() {
      await pico.senden(befehl(BEFEHL.alleLoeschen));
      for (const { vorlage } of speicher.vorlagen()) await setzen(vorlage);
      await pico.schlafen();
    },

    // Nach einer Berührung: Kennung der Person, «unbekannt», oder null, wenn der Finger schon wieder weg ist
    async erkennen(): Promise<string | null> {
      if (erfassung) return null;
      try {
        const r = await pico.senden(befehl(BEFEHL.erkennen), 2500);
        if (r.q3 === KEIN_TREFFER) return "unbekannt";
        if (r.q3 < 1 || r.q3 > 3) return null;
        const platz = (r.q1 << 8) | r.q2;
        return speicher.vorlagen().find((v) => platzVon(v.vorlage) === platz)?.id ?? "unbekannt";
      } catch (e) {
        console.error(`Sensor liest nicht: ${(e as Error).message}`);
        return null;
      } finally {
        await pico.schlafen();
      }
    },

    // Wartet, bis der Finger aufliegt. «nummer» 1 beginnt von vorne.
    async aufnahme(person: string, nummer: number): Promise<Aufnahme> {
      try {
        if (nummer === 1) {
          await abbrechen();
          const alt = speicher.vorlage(person);
          erfassung = { person, platz: alt ? platzVon(alt) : freierPlatz(), alt };
          await loeschenImSensor(erfassung.platz);
        }
        const meine = erfassung;
        if (meine?.person !== person) return "zeit";
        clearTimeout(meine.frist);
        // Zeit, den Finger abzuheben
        if (nummer > 1) await warte(pause);
        const nr = [BEFEHL.erfassen1, BEFEHL.erfassen2, BEFEHL.erfassen3][nummer - 1];
        const r = await pico.senden(befehl(nr, ...bytes(meine.platz), 1), 20_000);
        if (erfassung !== meine) return "zeit";
        if (r.q3 !== OK) {
          await abbrechen();
          return r.q3 === SCHON_ERFASST ? "belegt" : "nochmals";
        }
        if (nummer < AUFNAHMEN) {
          meine.frist = setTimeout(() => void abbrechen(), geduld);
          meine.frist.unref();
          return "ok";
        }
        const v = await pico.senden(befehl(BEFEHL.vorlageHolen, ...bytes(meine.platz)));
        if (!v.daten) throw new Error("Abdruck nicht lesbar");
        if (erfassung !== meine) return "zeit";
        speicher.fingerSpeichern(person, v.daten);
        erfassung = null;
        await pico.schlafen();
        return "ok";
      } catch (e) {
        console.error(`Erfassen abgebrochen: ${(e as Error).message}`);
        await abbrechen();
        return "zeit";
      }
    },

    // Zuerst in der Datenbank: Was dort fehlt, erkennt auch ein voller Sensor nicht mehr
    async loeschen(person: string) {
      await abbrechen();
      const vorlage = speicher.vorlage(person);
      speicher.fingerLoeschen(person);
      if (!vorlage) return;
      await loeschenImSensor(platzVon(vorlage)).catch(() => {});
      await pico.schlafen();
    },
  };
}
