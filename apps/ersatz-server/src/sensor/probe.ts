// Prüft am echten Sensor, was der Treiber braucht. Aufruf auf dem Koffer: sudo node probe.ts
// Arbeitet nur auf Platz 500 und löscht ihn am Schluss. Zeigt nie den Inhalt eines Abdrucks.
import { readdirSync } from "node:fs";
import { anschluss } from "./leitung.ts";
import { BEFEHL, befehl, mitDaten, OK } from "./protokoll.ts";

const PLATZ = [500 >> 8, 500 & 0xff] as const;

const ordner = "/dev/serial/by-id";
const name = readdirSync(ordner).find((n) => n.startsWith("usb-MicroPython"));
if (!name) throw new Error("Kein Pico gefunden. Zuerst pico-flashen.sh ausführen.");

let liegt = false;
let gemeldet = false;
let weiter = () => {};
const pico = anschluss(`${ordner}/${name}`, (an) => {
  liegt = an;
  gemeldet = true;
  weiter();
});

// Jede Anzeige sagt, was jetzt zu tun ist: Gelesen wird sie auf dem Fernseher, ohne Erklärung daneben
const BERUEHRUNGEN = 6;
let nummer = 0;
const warte = (ms: number) => new Promise((fertig) => setTimeout(fertig, ms));

// Wartet auf den gewünschten Zustand
async function finger(an: boolean) {
  console.log(an ? `\n>>> ${++nummer} von ${BERUEHRUNGEN}: FINGER AUFLEGEN und liegen lassen` : ">>> Finger abheben");
  if (liegt !== an) {
    // Beim ersten Mal Zeit, um zum Sensor zu gehen. Ohne Meldung vom Sensor reicht beim Abheben eine Pause.
    await new Promise<void>((fertig) => {
      const frist = setTimeout(fertig, an ? 90_000 : gemeldet ? 20_000 : 2000);
      weiter = () => {
        if (liegt !== an) return;
        clearTimeout(frist);
        fertig();
      };
    });
  } else if (!an && !gemeldet) await warte(2000);
  if (an && !gemeldet) console.log("    (keine Berührung gemeldet, ich frage trotzdem)");
}

const code = (q3: number) => `0x${q3.toString(16).padStart(2, "0")}`;

async function erkennen(erwartet: boolean) {
  await finger(true);
  const r = await pico.senden(befehl(BEFEHL.erkennen));
  const erkannt = r.q3 >= 1 && r.q3 <= 3 && ((r.q1 << 8) | r.q2) === 500;
  console.log(erkannt === erwartet ? "    OK" : `    FEHLER (${code(r.q3)})`);
  await finger(false);
  if (erkannt !== erwartet) process.exitCode = 1;
}

function pruefe(was: string, q3: number) {
  console.log(`    ${was}: ${q3 === OK ? "OK" : `FEHLER ${code(q3)}`}`);
  if (q3 !== OK) throw new Error(`${was} hat nicht geklappt`);
}

try {
  const stand = await pico.senden(befehl(BEFEHL.anzahl)).catch((e: Error) => {
    throw new Error(`${e.message}. Gelbe und grüne Leitung tauschen und nochmals versuchen.`);
  });
  console.log("TEST DES FINGERABDRUCKSENSORS");
  console.log(`Nimm immer denselben Finger, ${BERUEHRUNGEN}-mal. Nichts bleibt gespeichert.`);
  console.log(`Sensor antwortet. Gespeicherte Finger: ${(stand.q1 << 8) | stand.q2}`);
  // Rest eines früheren Versuchs; ist der Platz leer, meldet der Sensor einen Fehler, das ist gut
  await pico.senden(befehl(BEFEHL.loeschen, ...PLATZ));

  console.log("\nTEIL 1: Abdruck aufnehmen (3-mal)");
  for (const [i, nr] of [BEFEHL.erfassen1, BEFEHL.erfassen2, BEFEHL.erfassen3].entries()) {
    await finger(true);
    pruefe(`Aufnahme ${i + 1} von 3`, (await pico.senden(befehl(nr, ...PLATZ, 1))).q3);
    await finger(false);
  }
  console.log(`    Berührung wird gemeldet: ${gemeldet ? "ja" : "NEIN"}`);

  console.log("\nTEIL 2: Wird der Finger erkannt?");
  await erkennen(true);

  console.log("\nTEIL 3: Nach dem Löschen darf er nicht mehr erkannt werden");
  const vorlage = await pico.senden(befehl(BEFEHL.vorlageHolen, ...PLATZ));
  pruefe("Abdruck aus dem Sensor lesen", vorlage.q3);
  console.log(`    Länge: ${vorlage.daten!.length} Bytes`);
  pruefe("Löschen", (await pico.senden(befehl(BEFEHL.loeschen, ...PLATZ))).q3);
  await erkennen(false);

  console.log("\nTEIL 4: Abdruck zurückschreiben, dann muss er wieder erkannt werden");
  pruefe("Zurückschreiben", (await pico.senden(mitDaten(BEFEHL.vorlageSetzen, vorlage.daten!))).q3);
  await erkennen(true);
  console.log(process.exitCode ? "\nFERTIG, aber mit FEHLERN." : "\nFERTIG. ALLES GUT.");
} catch (e) {
  console.error(`\nABBRUCH: ${(e as Error).message}`);
  process.exitCode = 1;
} finally {
  await pico.senden(befehl(BEFEHL.loeschen, ...PLATZ)).catch(() => {});
  pico.schliessen();
}
