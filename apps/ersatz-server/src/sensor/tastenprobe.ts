// Prüft Sync-Taste und LED am Koffer: alle Farben nacheinander, dann ein Druck. Aufruf: sudo sh sensor.sh taste
import { anschluss, type Led } from "./leitung.ts";

let gedrueckt = () => {};
const pico = anschluss(process.env.OUTPOST_SENSOR ?? "/dev/outpost-sensor", () => {}, () => {}, () => gedrueckt());
let zustand: Led = "aus";
// Wie der Server: laufend melden, sonst geht die LED nach 10 s aus
const anzeige = setInterval(() => pico.led(zustand), 500);
const warte = (ms: number) => new Promise((fertig) => setTimeout(fertig, ms));

console.log("TEST DER SYNC-TASTE\n\nTEIL 1: Schau auf die Taste, ob die Farbe stimmt.");
const farben: [Led, string][] = [
  ["bereit", "GRÜN"],
  ["laeuft", "BLAU, blinkt"],
  ["gesperrt", "ROT, dunkel"],
  ["fehler", "ROT, blinkt schnell"],
];
for (const [name, farbe] of farben) {
  zustand = name;
  console.log(`    ${farbe}`);
  await warte(5000);
}

zustand = "bereit";
console.log("\nTEIL 2: >>> TASTE DRÜCKEN");
const ok = await new Promise<boolean>((fertig) => {
  const frist = setTimeout(() => fertig(false), 60_000);
  gedrueckt = () => {
    clearTimeout(frist);
    fertig(true);
  };
});
console.log(ok ? "    OK" : "    FEHLER: kein Druck gemeldet. Gelben und orangen Draht prüfen.");
if (!ok) process.exitCode = 1;

clearInterval(anzeige);
pico.led("aus");
pico.schliessen();
