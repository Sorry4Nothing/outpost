// Leitung zum Pico (deploy/pico/main.py): eine Textzeile je Nachricht
import { execFileSync } from "node:child_process";
import { constants, openSync, writeSync } from "node:fs";
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import { ReadStream } from "node:tty";
import { antwort } from "./protokoll.ts";

// Was die LED der Sync-Taste zeigt
export type Led = "aus" | "bereit" | "laeuft" | "gesperrt" | "fehler";

export function leitung(ein: Readable, schreiben: (zeile: string) => void, beruehrt: (an: boolean) => void, taste: () => void = () => {}) {
  let wartet: ((bytes: Buffer) => void) | null = null;
  let reihe: Promise<unknown> = Promise.resolve();
  createInterface({ input: ein })
    .on("line", (zeile) => {
      const [art, wert = ""] = zeile.trim().split(" ");
      if (art === "T") beruehrt(wert === "1");
      if (art === "K") taste();
      if (art === "R") wartet?.(Buffer.from(wert, "hex"));
      // Alles andere ist eine Fehlermeldung vom Pico selbst, etwa ein Absturz seines Programms
      if (art && art !== "T" && art !== "R" && art !== "K") console.error(`Pico: ${zeile}`);
    })
    // Pico ausgesteckt: Das meldet «close» am Anschluss
    .on("error", () => {});

  // Der Sensor kennt nur einen Befehl zur Zeit. «ms»: so lange wartet der Pico auf die Antwort.
  function senden(bytes: Buffer, ms = 5000) {
    const lauf = reihe.then(async () => {
      const roh = await new Promise<Buffer>((gut, schlecht) => {
        const frist = setTimeout(() => schlecht(new Error("Pico antwortet nicht")), ms + 5000);
        wartet = (r) => {
          clearTimeout(frist);
          wartet = null;
          gut(r);
        };
        schreiben(`${bytes.toString("hex")} ${ms}\n`);
      });
      return antwort(roh, bytes[1]);
    });
    reihe = lauf.catch(() => {});
    return lauf;
  }
  // Schlafend meldet der Sensor Berührungen; der nächste Befehl weckt ihn
  function schlafen() {
    const lauf = reihe.then(() => schreiben("S\n"));
    reihe = lauf.catch(() => {});
    return reihe;
  }
  // Drängt sich vor: Der Pico bricht sein Warten ab und setzt den Sensor zurück
  function abbrechen() {
    try {
      schreiben("S\n");
    } catch {
      // Pico ausgesteckt
    }
  }
  // Am Sensor vorbei: Der Pico nimmt das auch an, während er auf einen Finger wartet
  function led(zustand: Led) {
    try {
      schreiben(`L ${zustand}\n`);
    } catch {
      // Pico ausgesteckt
    }
  }
  return { senden, schlafen, abbrechen, led };
}

export type Pico = ReturnType<typeof leitung>;

// Öffnet den USB-Anschluss des Picos; «weg» meldet, dass er verschwunden ist
export function anschluss(pfad: string, beruehrt: (an: boolean) => void, weg: () => void = () => {}, taste: () => void = () => {}) {
  execFileSync("stty", ["-F", pfad, "raw", "-echo"]);
  const fd = openSync(pfad, constants.O_RDWR | constants.O_NOCTTY);
  const ein = new ReadStream(fd);
  ein.on("error", () => {});
  ein.on("close", weg);
  return { ...leitung(ein, (zeile) => writeSync(fd, zeile), beruehrt, taste), schliessen: () => ein.destroy() };
}
