// Erster Finger einer Entwicklerperson. Nur mit Root-Rechten am Gerät (deploy/sensor.sh): So kann sich am
// leeren Koffer niemand über die Oberfläche selbst zur Entwicklerperson machen.
import { mitBeispielen } from "../beispiellager.ts";
import { ablage, personenSpeicher } from "../personen.ts";
import { anschluss } from "./leitung.ts";
import { AUFNAHMEN, treiber } from "./treiber.ts";

const gesucht = (process.argv[2] ?? "").toLocaleLowerCase("de-CH");
const { echt, datei } = ablage();
const speicher = personenSpeicher(datei);
if (!echt) mitBeispielen(speicher);

const entwickler = speicher.alle().filter((p) => p.entwickler);
const person = entwickler.find((p) => [p.name, p.ceviName].some((n) => n?.toLocaleLowerCase("de-CH") === gesucht));
if (!person) {
  const namen = entwickler.map((p) => p.ceviName ?? p.name).join(", ") || "niemand, zuerst mit Cevi OS abgleichen";
  console.error(`Keine Entwicklerperson mit diesem Namen. Möglich: ${namen}`);
  process.exit(1);
}

const pico = anschluss(process.env.OUTPOST_SENSOR ?? "/dev/outpost-sensor", () => {});
const sensor = treiber(speicher, pico, { pause: 2500 });
try {
  await sensor.fuellen();
  console.log(`FINGER ERFASSEN FÜR ${person.ceviName ?? person.name}`);
  console.log(`Immer derselbe Finger, flach und mittig, ${AUFNAHMEN}-mal.`);
  let fertig = false;
  for (let versuch = 1; versuch <= 3 && !fertig; versuch++) {
    for (let nummer = 1; nummer <= AUFNAHMEN; nummer++) {
      console.log(`\n>>> ${nummer} von ${AUFNAHMEN}: FINGER AUFLEGEN und liegen lassen`);
      const stand = await sensor.aufnahme(person.id, nummer);
      if (stand !== "ok") {
        console.log(`    Nicht geklappt (${stand}). Nochmals von vorne.`);
        break;
      }
      console.log("    OK. >>> Finger abheben");
      fertig = nummer === AUFNAHMEN;
    }
  }
  if (!fertig) throw new Error("Der Sensor bringt keinen Abdruck zustande");
  console.log("\nGESPEICHERT. Jetzt am Sperrbildschirm den Finger auflegen.");
} catch (e) {
  console.error(`\nABBRUCH: ${(e as Error).message}`);
  process.exitCode = 1;
} finally {
  await sensor.abbrechen();
  pico.schliessen();
}
