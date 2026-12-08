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

// Wartet auf den gewünschten Zustand, höchstens 20 s
async function finger(an: boolean) {
  console.log(an ? "-> Finger auflegen und liegen lassen" : "-> Finger abheben");
  if (liegt !== an) {
    // Ohne Meldung vom Sensor bleibt beim Abheben nur eine kurze Pause
    await new Promise<void>((fertig) => {
      const frist = setTimeout(fertig, an || gemeldet ? 20_000 : 2000);
      weiter = () => {
        if (liegt !== an) return;
        clearTimeout(frist);
        fertig();
      };
    });
  } else if (!an && !gemeldet) await new Promise((fertig) => setTimeout(fertig, 2000));
  if (an && !gemeldet) console.log("   (keine Berührung gemeldet, ich frage trotzdem)");
}

const code = (q3: number) => `0x${q3.toString(16).padStart(2, "0")}`;

async function erkennen() {
  await finger(true);
  const r = await pico.senden(befehl(BEFEHL.erkennen));
  const platz = (r.q1 << 8) | r.q2;
  console.log(r.q3 >= 1 && r.q3 <= 3 ? `   erkannt: Platz ${platz}` : `   nicht erkannt (${code(r.q3)})`);
  await finger(false);
  return r.q3 >= 1 && r.q3 <= 3 ? platz : 0;
}

function pruefe(was: string, q3: number) {
  console.log(`${was}: ${q3 === OK ? "ok" : `Fehler ${code(q3)}`}`);
  if (q3 !== OK) throw new Error(`${was} hat nicht geklappt`);
}

try {
  const stand = await pico.senden(befehl(BEFEHL.anzahl)).catch((e: Error) => {
    throw new Error(`${e.message}. Gelbe und grüne Leitung tauschen und nochmals versuchen.`);
  });
  console.log(`Sensor antwortet. Gespeicherte Finger: ${(stand.q1 << 8) | stand.q2}`);
  // Rest eines früheren Versuchs; ist der Platz leer, meldet der Sensor einen Fehler, das ist gut
  await pico.senden(befehl(BEFEHL.loeschen, ...PLATZ));

  for (const [i, nr] of [BEFEHL.erfassen1, BEFEHL.erfassen2, BEFEHL.erfassen3].entries()) {
    await finger(true);
    pruefe(`Aufnahme ${i + 1} von 3`, (await pico.senden(befehl(nr, ...PLATZ, 1))).q3);
    await finger(false);
  }
  console.log(`Berührung wird gemeldet: ${gemeldet ? "ja" : "NEIN"}`);
  console.log(`Erkennen: ${(await erkennen()) === 500 ? "ok" : "FEHLER"}`);

  const vorlage = await pico.senden(befehl(BEFEHL.vorlageHolen, ...PLATZ));
  pruefe("Abdruck aus dem Sensor lesen", vorlage.q3);
  console.log(`   Länge: ${vorlage.daten!.length} Bytes`);
  pruefe("Platz 500 löschen", (await pico.senden(befehl(BEFEHL.loeschen, ...PLATZ))).q3);
  console.log(`Nach dem Löschen unbekannt: ${(await erkennen()) === 500 ? "FEHLER" : "ok"}`);
  const zurueck = await pico.senden(mitDaten(BEFEHL.vorlageSetzen, vorlage.daten!));
  pruefe("Abdruck zurückschreiben", zurueck.q3);
  console.log(`Wieder erkannt: ${(await erkennen()) === 500 ? "ok" : "FEHLER"}`);
} catch (e) {
  console.error(`ABBRUCH: ${(e as Error).message}`);
  process.exitCode = 1;
} finally {
  await pico.senden(befehl(BEFEHL.loeschen, ...PLATZ)).catch(() => {});
  pico.schliessen();
}
