// Prüft am echten Sensor, was der Treiber braucht. Aufruf auf dem Koffer: sudo node probe.ts
// Arbeitet nur auf Platz 500 und löscht ihn am Schluss. Zeigt nie den Inhalt eines Abdrucks.
import { readdirSync } from "node:fs";
import { anschluss } from "./leitung.ts";
import { BEFEHL, befehl, mitDaten, OK } from "./protokoll.ts";

const PLATZ = [500 >> 8, 500 & 0xff] as const;

const ordner = "/dev/serial/by-id";
const name = readdirSync(ordner).find((n) => n.startsWith("usb-MicroPython"));
if (!name) throw new Error("Kein Pico gefunden. Zuerst pico-flashen.sh ausführen.");

let gemeldet = () => {};
const pico = anschluss(`${ordner}/${name}`, (an) => {
  if (an) gemeldet();
});

// Jede Anzeige sagt, was jetzt zu tun ist: Gelesen wird sie auf dem Fernseher, ohne Erklärung daneben
const BERUEHRUNGEN = 7;
const OHNE_FINGER = 0x08;
let nummer = 0;
const warte = (ms: number) => new Promise((fertig) => setTimeout(fertig, ms));
const auflegen = () => console.log(`\n>>> ${++nummer} von ${BERUEHRUNGEN}: FINGER AUFLEGEN und liegen lassen`);
async function abheben() {
  console.log(">>> Finger abheben");
  await warte(2500);
}

// Der Sensor wartet selbst auf den Finger; gibt er auf, fragen wir nochmals
async function mitFinger(bytes: Buffer) {
  auflegen();
  let r = await pico.senden(bytes, 60_000);
  for (let n = 0; n < 5 && r.q3 === OHNE_FINGER; n++) r = await pico.senden(bytes, 60_000);
  return r;
}

const code = (q3: number) => `0x${q3.toString(16).padStart(2, "0")}`;

async function erkennen(erwartet: boolean) {
  const r = await mitFinger(befehl(BEFEHL.erkennen));
  const erkannt = r.q3 >= 1 && r.q3 <= 3 && ((r.q1 << 8) | r.q2) === 500;
  console.log(erkannt === erwartet ? "    OK" : `    FEHLER (${code(r.q3)})`);
  await abheben();
  if (erkannt !== erwartet) process.exitCode = 1;
}

// Drei Aufnahmen ergeben einen Abdruck; passen sie nicht zusammen, scheitert eine davon
async function aufnehmen() {
  for (const [i, nr] of [BEFEHL.erfassen1, BEFEHL.erfassen2, BEFEHL.erfassen3].entries()) {
    const r = await mitFinger(befehl(nr, ...PLATZ, 1));
    console.log(`    Aufnahme ${i + 1} von 3: ${r.q3 === OK ? "OK" : `FEHLER ${code(r.q3)}`}`);
    await abheben();
    if (r.q3 !== OK) return false;
  }
  return true;
}

function pruefe(was: string, q3: number) {
  console.log(`    ${was}: ${q3 === OK ? "OK" : `FEHLER ${code(q3)}`}`);
  if (q3 !== OK) throw new Error(`${was} hat nicht geklappt`);
}

try {
  console.log("TEST DES FINGERABDRUCKSENSORS");
  console.log(`Nimm immer denselben Finger, ${BERUEHRUNGEN}-mal. Nichts bleibt gespeichert.`);

  console.log("\nTEIL 1: Meldet der Sensor eine Berührung?");
  await pico.schlafen();
  await warte(500);
  auflegen();
  const beruehrt = await new Promise<boolean>((fertig) => {
    const frist = setTimeout(() => fertig(false), 60_000);
    gemeldet = () => {
      clearTimeout(frist);
      fertig(true);
    };
  });
  console.log(beruehrt ? "    OK" : "    FEHLER: keine Meldung. Weissen und blauen Draht prüfen.");
  if (!beruehrt) process.exitCode = 1;
  await abheben();

  const stand = await pico.senden(befehl(BEFEHL.anzahl)).catch((e: Error) => {
    throw new Error(`${e.message}. Gelbe und grüne Leitung tauschen und nochmals versuchen.`);
  });
  console.log(`Sensor antwortet. Gespeicherte Finger: ${(stand.q1 << 8) | stand.q2}`);
  // Rest eines früheren Versuchs; ist der Platz leer, meldet der Sensor einen Fehler, das ist gut
  await pico.senden(befehl(BEFEHL.loeschen, ...PLATZ));

  console.log("\nTEIL 2: Abdruck aufnehmen (3-mal)");
  for (let versuch = 1; !(await aufnehmen()); versuch++) {
    if (versuch === 3) throw new Error("Der Sensor bringt keinen Abdruck zustande");
    console.log("\nNochmals ab der ersten Aufnahme. Finger flach und mittig, jedes Mal gleich.");
    await pico.senden(befehl(BEFEHL.loeschen, ...PLATZ));
    nummer = 1;
  }

  console.log("\nTEIL 3: Wird der Finger erkannt?");
  await erkennen(true);

  console.log("\nTEIL 4: Nach dem Löschen darf er nicht mehr erkannt werden");
  const vorlage = await pico.senden(befehl(BEFEHL.vorlageHolen, ...PLATZ));
  pruefe("Abdruck aus dem Sensor lesen", vorlage.q3);
  console.log(`    Länge: ${vorlage.daten!.length} Bytes`);
  pruefe("Löschen", (await pico.senden(befehl(BEFEHL.loeschen, ...PLATZ))).q3);
  await erkennen(false);

  console.log("\nTEIL 5: Abdruck zurückschreiben, dann muss er wieder erkannt werden");
  pruefe("Zurückschreiben", (await pico.senden(mitDaten(BEFEHL.vorlageSetzen, vorlage.daten!))).q3);
  await erkennen(true);
  console.log(process.exitCode ? "\nFERTIG, aber mit FEHLERN." : "\nFERTIG. ALLES GUT.");
} catch (e) {
  console.error(`\nABBRUCH: ${(e as Error).message}`);
  process.exitCode = 1;
} finally {
  await pico.senden(befehl(BEFEHL.loeschen, ...PLATZ)).catch(() => {});
  await pico.schlafen();
  pico.schliessen();
}
