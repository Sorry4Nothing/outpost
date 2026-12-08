// Leitung zum Pico (deploy/pico/main.py): eine Textzeile je Nachricht
import { execFileSync } from "node:child_process";
import { constants, openSync, writeSync } from "node:fs";
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import { ReadStream } from "node:tty";
import { antwort } from "./protokoll.ts";

export function leitung(ein: Readable, schreiben: (zeile: string) => void, beruehrt: (an: boolean) => void) {
  let wartet: ((bytes: Buffer) => void) | null = null;
  let reihe: Promise<unknown> = Promise.resolve();
  createInterface({ input: ein }).on("line", (zeile) => {
    const [art, wert = ""] = zeile.trim().split(" ");
    if (art === "T") beruehrt(wert === "1");
    if (art === "R") wartet?.(Buffer.from(wert, "hex"));
  });

  // Der Sensor kennt nur einen Befehl zur Zeit
  function senden(bytes: Buffer) {
    const lauf = reihe.then(async () => {
      const roh = await new Promise<Buffer>((gut, schlecht) => {
        // Länger als der Pico auf den Finger wartet
        const frist = setTimeout(() => schlecht(new Error("Pico antwortet nicht")), 70_000);
        wartet = (r) => {
          clearTimeout(frist);
          gut(r);
        };
        schreiben(`${bytes.toString("hex")}\n`);
      });
      wartet = null;
      return antwort(roh, bytes[1]);
    });
    reihe = lauf.catch(() => {});
    return lauf;
  }
  // Schlafend meldet der Sensor Berührungen; der nächste Befehl weckt ihn
  function schlafen() {
    reihe = reihe.then(() => schreiben("S\n"));
    return reihe;
  }
  return { senden, schlafen };
}

// Öffnet den USB-Anschluss des Picos
export function anschluss(pfad: string, beruehrt: (an: boolean) => void) {
  execFileSync("stty", ["-F", pfad, "raw", "-echo"]);
  const fd = openSync(pfad, constants.O_RDWR | constants.O_NOCTTY);
  const ein = new ReadStream(fd);
  return { ...leitung(ein, (zeile) => writeSync(fd, zeile), beruehrt), schliessen: () => ein.destroy() };
}
