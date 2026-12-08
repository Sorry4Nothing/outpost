import { join } from "node:path";
import { serve } from "@hono/node-server";
import { app } from "./app.ts";
import { mitBeispielen } from "./beispiellager.ts";
import { abgleichen, personenSpeicher } from "./personen.ts";
import { simulation } from "./simulation.ts";

const port = Number(process.env.PORT ?? 8080);
const { OUTPOST_CEVI_URL: url, OUTPOST_CEVI_SCHLUESSEL: schluessel, STATE_DIRECTORY: ordner } = process.env;
const echt = Boolean(url && schluessel);

// Echte und erfundene Personen nie in derselben Datei. Ohne STATE_DIRECTORY (Entwicklung) nur im Speicher.
const speicher = personenSpeicher(ordner && join(ordner, echt ? "personen.db" : "beispiel.db"));
const abgleich = echt
  ? () =>
      void abgleichen(speicher, url!, schluessel!).then(
        (anzahl) => console.log(`Abgleich mit Cevi OS: ${anzahl} Personen`),
        (e: Error) => console.error(`Abgleich mit Cevi OS fehlgeschlagen: ${e.message}`),
      )
  : undefined;
if (!echt) mitBeispielen(speicher);
// shortcut: ein Versuch beim Start, ohne Netz bleibt der alte Stand; Wiederholen mit der echten Sync-Taste
abgleich?.();

const sim = simulation({ personen: speicher, abgleich });

// Nur 127.0.0.1: Die Simulation hat keine Anmeldung und darf nicht im Netz stehen
serve({ fetch: app(sim, !echt).fetch, port, hostname: "127.0.0.1" }, () => {
  console.log(`Oberfläche: http://127.0.0.1:${port}/${echt ? "" : `  Simulation: http://127.0.0.1:${port}/sim`}`);
});
