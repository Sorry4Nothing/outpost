import { existsSync } from "node:fs";
import { serve } from "@hono/node-server";
import { app } from "./app.ts";
import { mitBeispielen } from "./beispiellager.ts";
import { ceviZugang } from "./cevi.ts";
import { vorwaermen } from "./ki/ollama.ts";
import { auffrischungen } from "./lager-holen/auffrischen.ts";
import { netzArt } from "./netz/echt.ts";
import { routerVerbindung } from "./netz/router.ts";
import { abgleichen, ablage, personenSpeicher } from "./personen.ts";
import { anschluss } from "./sensor/leitung.ts";
import { type Sensor, treiber } from "./sensor/treiber.ts";
import { simulation } from "./simulation.ts";
import { kiwixAusUmgebung } from "./wissen/kiwix-echt.ts";

const port = Number(process.env.PORT ?? 8080);
const { OUTPOST_CEVI_URL: url, OUTPOST_CEVI_SCHLUESSEL: schluessel } = process.env;
const { echt, datei } = ablage();
const speicher = personenSpeicher(datei);
const cevi = echt ? ceviZugang(url!, schluessel!) : undefined;
// Rollen des geladenen Lagers nachziehen: Wer in Cevi OS wegfällt, verliert sie auch hier
async function lagerAuffrischen() {
  const l = speicher.lager();
  if (l) speicher.lagerSpeichern({ ...l, mitglieder: await cevi!.mitglieder(l.id) });
}
let nochmals: NodeJS.Timeout | undefined;
const abgleich = echt
  ? () => {
      clearTimeout(nochmals);
      void abgleichen(speicher, url!, schluessel!)
        .then(async (anzahl) => {
          console.log(`Abgleich mit Cevi OS: ${anzahl} Personen`);
          await lagerAuffrischen();
        })
        .catch((e: Error & { cause?: { code?: string } }) => {
          // Nur der Fehlercode: Die Meldung dazu kann die Adresse enthalten
          console.error(`Abgleich mit Cevi OS fehlgeschlagen: ${e.message} ${e.cause?.code ?? ""}`);
          // Beim Start steht das Netz oft noch nicht
          nochmals = setTimeout(() => abgleich?.(), 60_000).unref();
        });
    }
  : undefined;
if (!echt) mitBeispielen(speicher);
abgleich?.();

// Als Dienst auf dem Koffer (STATE_DIRECTORY) gelten echtes Netz und echter Router, auch ohne Passwort:
// lieber eine Fehlermeldung als erfundene WLANs
const amKoffer = Boolean(process.env.STATE_DIRECTORY);
const router = amKoffer ? routerVerbindung({ passwort: process.env.OUTPOST_ROUTER_PASSWORT ?? "" }) : undefined;
if (router) setInterval(() => void router.nachsehen(), 20_000).unref();
// Wikipedia und Cevi-Wiki: kiwix-serve auf 127.0.0.1, eingerichtet mit deploy/kiwix.sh
const kiwix = kiwixAusUmgebung(process.env);
// Was «Lager holen» danach selbst auffrischt: Karte, Medikamente, Wikipedia-Stand
const sim = simulation({
  personen: speicher,
  abgleich,
  netz: amKoffer ? () => netzArt() : undefined,
  router,
  cevi,
  kiwix,
  auffrischen: echt ? auffrischungen() : undefined,
});

// Das Modell der KI laden, bevor die erste Frage kommt
if (process.env.OUTPOST_OLLAMA) {
  void vorwaermen(process.env.OUTPOST_OLLAMA, process.env.OUTPOST_OLLAMA_MODELL).then((ok) => console.log(`KI: Modell ${ok ? "geladen" : "nicht vorgewärmt"}`));
}

// Der Pico kann später auftauchen oder neu eingesteckt werden
const GERAET = process.env.OUTPOST_SENSOR ?? "/dev/outpost-sensor";
const spaeter = () => setTimeout(sensorSuchen, 5000).unref();
function sensorSuchen() {
  if (!existsSync(GERAET)) return void spaeter();
  try {
    let sensor: Sensor | null = null;
    const pico = anschluss(
      GERAET,
      (an) => {
        // sim.sensor ist erst gesetzt, wenn er gefüllt ist: Vorher wäre jeder Finger unbekannt
        console.log(`Sensor: Finger ${an ? "aufgelegt" : "weg"}`);
        if (an) void sim.beruehrt();
      },
      () => {
        sim.sensor = null;
        clearInterval(anzeige);
        spaeter();
      },
      () => {
        console.log("Sync-Taste gedrückt");
        sim.ausfuehren({ art: "sync" });
      },
    );
    // Laufend, nicht nur bei Änderungen: Bleibt die Meldung aus, weiss der Pico, dass der Server weg ist
    const anzeige = setInterval(() => pico.led(sim.led()), 500).unref();
    sensor = treiber(speicher, pico);
    sensor.fuellen().then(
      () => {
        sim.sensor = sensor;
        console.log("Fingerabdrucksensor bereit");
      },
      (e: Error) => {
        console.error(`Fingerabdrucksensor antwortet nicht: ${e.message}`);
        pico.schliessen();
      },
    );
  } catch (e) {
    console.error(`Fingerabdrucksensor nicht erreichbar: ${(e as Error).message}`);
    spaeter();
  }
}
sensorSuchen();

// Nur 127.0.0.1: Die Simulation hat keine Anmeldung und darf nicht im Netz stehen
serve({ fetch: app(sim, !echt).fetch, port, hostname: "127.0.0.1" }, () => {
  console.log(`Oberfläche: http://127.0.0.1:${port}/${echt ? "" : `  Simulation: http://127.0.0.1:${port}/sim`}`);
});
