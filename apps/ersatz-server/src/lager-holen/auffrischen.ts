// Was «Lager holen» im Echtbetrieb ausser den Mitgliedern auffrischt: Karte, Medikamente, Wikipedia-Stand.
// Jeder Schritt meldet ehrlich, was er getan hat (fertig, übersprungen mit Grund, fehlgeschlagen) und wirft nie:
// Ein Fehler lässt das Lager geladen und steht danach als Hinweis da. Bei einem Fehler bleiben die vorhandenen Daten.
// Alles, was von aussen kommt (Ort, Verzeichnislisten), gilt als nicht vertrauenswürdig und wird geprüft.
import { chmodSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { kartenPfad } from "../anbindung.ts";
import { anzahl, herunterladen, ortFinden, pruefen, schaetzMegabyte, type Gebiet } from "../karten/herunterladen.ts";
import type { GeholtesLager } from "../personen.ts";
import { medikamentePfad } from "../wissen/medikamente-db.ts";
import { importieren } from "../wissen/import/medikamente-import.ts";
import { ausgabe } from "../wissen/kiwix-echt.ts";
import { aipsErlaubt, aipsHolen, ogdHolen } from "./swissmedic.ts";

export type Ergebnis = {
  zustand: "fertig" | "uebersprungen" | "fehler";
  text: string;
  // Gehört in die Liste der Hinweise am Ende; «aktuell» zum Beispiel nicht
  hinweis?: boolean;
  // Ausführlicher als «text», falls der Hinweis mehr sagen muss
  hinweisText?: string;
};
export type Fortschritt = { anteil?: number; text?: string; restSekunden?: number };
export type Auffrischung = {
  id: "karte" | "medikamente" | "wikipedia";
  titel: string;
  kurz: string;
  lauf(lager: GeholtesLager, signal: AbortSignal, melden: (f: Fortschritt) => void): Promise<Ergebnis>;
};

type Holen = typeof fetch;
export type Optionen = {
  holen?: Holen;
  // Zum Testen: ohne Pausen
  karteTempo?: { pauseMs: number; wiederholenMs: number };
  karteGebiet?: { radiusKm: number; minzoom: number; maxzoom: number };
  importTempo?: { pause: number; wartezeit: number };
};

const TAGE_MS = 86_400_000;
// So alt dürfen die Medikamente werden, bevor «Lager holen» sie erneuert
export const MEDIKAMENTE_TAGE = 30;
// Radius und Zoom wie deploy/karten.sh
const GEBIET = { radiusKm: 10, minzoom: 10, maxzoom: 16 };
// So weit darf der Mittelpunkt einer vorhandenen Karte vom Ort abweichen und sie gilt noch als dasselbe Gebiet (rund 1,5 km)
const GRAD_TOLERANZ = 0.015;
const kurzer = (e: unknown) => String((e as Error)?.message ?? e).slice(0, 160);
const datum = (zeit: number | string) => new Date(zeit).toLocaleDateString("de-CH", { timeZone: "Europe/Zurich" });

// --- Karte ---

// Das Gebiet der vorhandenen Datei aus ihren Metadaten; null, wenn es keine gibt oder sie nichts taugt
function gebietDerDatei(pfad: string) {
  if (!pfad || !existsSync(pfad)) return null;
  try {
    const db = new DatabaseSync(pfad, { readOnly: true });
    try {
      const meta = (n: string) => String(db.prepare("SELECT value FROM metadata WHERE name = ?").get(n)?.value ?? "");
      const bounds = meta("bounds").split(",").map(Number);
      const [minzoom, maxzoom] = [Number(meta("minzoom")), Number(meta("maxzoom"))];
      return bounds.length === 4 && [...bounds, minzoom, maxzoom].every(Number.isFinite) ? { bounds, minzoom, maxzoom } : null;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

function karte({ holen = fetch, karteTempo, karteGebiet = GEBIET }: Optionen): Auffrischung {
  return {
    id: "karte",
    titel: "Karten Schweiz",
    kurz: "Karten",
    async lauf(lager, signal, melden) {
      const ort = lager.ort;
      if (!ort) return { zustand: "uebersprungen", text: "Lagerort fehlt in Cevi OS", hinweis: true };
      const ziel = kartenPfad();
      if (!ziel) return { zustand: "uebersprungen", text: "Kein Speicherort für die Karte eingerichtet", hinweis: true };
      let g: Gebiet;
      try {
        melden({ text: "Ort suchen", restSekunden: 900 });
        g = { ...(await ortFinden(ort, holen)), ...karteGebiet };
        pruefen(g);
      } catch (e) {
        if (signal.aborted) throw e;
        return { zustand: "fehler", text: `Karte nicht erneuert: ${kurzer(e)}`, hinweis: true };
      }
      const da = gebietDerDatei(ziel);
      if (
        da &&
        Math.abs((da.bounds[0] + da.bounds[2]) / 2 - g.lon) < GRAD_TOLERANZ &&
        Math.abs((da.bounds[1] + da.bounds[3]) / 2 - g.lat) < GRAD_TOLERANZ &&
        da.minzoom <= karteGebiet.minzoom &&
        da.maxzoom >= karteGebiet.maxzoom
      ) {
        return { zustand: "uebersprungen", text: "aktuell: die Karte deckt das Lagergebiet" };
      }
      const n = anzahl(g);
      melden({ anteil: 0, text: `${n} Kacheln, rund ${schaetzMegabyte(n)} MB`, restSekunden: Math.round(n * 0.3) });
      try {
        mkdirSync(dirname(ziel), { recursive: true });
        const r = await herunterladen(g, {
          ziel,
          holen,
          signal,
          ...karteTempo,
          fortschritt: (fertig, gesamt) =>
            melden({ anteil: fertig / gesamt, text: `${fertig} von ${gesamt} Kacheln`, restSekunden: Math.round((gesamt - fertig) * 0.3) }),
        });
        // Der Dienst schreibt mit UMask 0077; Kiwix, Ollama und der Dienst selbst sollen die Datei lesen können
        chmodSync(ziel, 0o644);
        return { zustand: "fertig", text: `${r.kacheln} Kacheln für das Lagergebiet${r.fehlend ? `, ${r.fehlend} nicht erhalten` : ""}` };
      } catch (e) {
        if (signal.aborted) throw e;
        return { zustand: "fehler", text: `Karte nicht erneuert, die alte bleibt: ${kurzer(e)}`, hinweis: true };
      }
    },
  };
}

// --- Medikamente ---

function medikamente({ holen = fetch, importTempo }: Optionen): Auffrischung {
  return {
    id: "medikamente",
    titel: "Medikamente (Swissmedic)",
    kurz: "Medikamente",
    async lauf(_lager, signal, melden) {
      const ziel = medikamentePfad();
      const alt = existsSync(ziel) ? statSync(ziel).mtimeMs : null;
      if (alt !== null && Date.now() - alt < MEDIKAMENTE_TAGE * TAGE_MS) {
        return { zustand: "uebersprungen", text: `aktuell: zuletzt erneuert am ${datum(alt)}` };
      }
      if (!aipsErlaubt()) {
        return {
          zustand: "uebersprungen",
          text: "AIPS-Bedingungen nicht bestätigt, Datei von Hand einspielen mit medikamente.sh",
          hinweis: true,
        };
      }
      const ogd = `${ziel}.ogd.zip`;
      const aips = `${ziel}.aips.zip`;
      try {
        mkdirSync(dirname(ziel), { recursive: true });
        melden({ anteil: 0, text: "Daten von Swissmedic laden", restSekunden: 900 });
        await ogdHolen(ogd, { holen, signal });
        await aipsHolen(aips, { holen, signal });
        const r = await importieren({
          aips,
          ogd,
          ziel,
          holen,
          signal,
          ...importTempo,
          log: () => {},
          fortschritt: (fertig, gesamt) =>
            melden({
              anteil: 0.05 + (0.95 * fertig) / Math.max(gesamt, 1),
              text: `${fertig} von ${gesamt} Medikamenten`,
              restSekunden: Math.round((gesamt - fertig) * 0.5),
            }),
        });
        chmodSync(ziel, 0o644);
        return { zustand: "fertig", text: `${r.angelegt} Medikamente, Stand ${datum(r.stand)}` };
      } catch (e) {
        if (signal.aborted) throw e;
        return { zustand: "fehler", text: `Medikamente nicht erneuert, die alten bleiben: ${kurzer(e)}`, hinweis: true };
      } finally {
        rmSync(ogd, { force: true });
        rmSync(aips, { force: true });
      }
    },
  };
}

// --- Wikipedia ---

const KIWIX_VERZEICHNIS = "https://download.kiwix.org/zim/wikipedia/";
const KIWIX_HOST = /(^|\.)download\.kiwix\.org$/;
const AUSGABE = /^(wikipedia_[a-z0-9-]{2,12}_[a-z0-9]+_[a-z0-9]+)_(\d{4}-(?:0[1-9]|1[0-2]))$/;

// Ein Abruf des Verzeichnisses; folgt Weiterleitungen nur innerhalb von download.kiwix.org
async function verzeichnis(holen: Holen, signal: AbortSignal) {
  let url = KIWIX_VERZEICHNIS;
  for (let n = 0; n < 4; n++) {
    const u = new URL(url);
    if (u.protocol !== "https:" || !KIWIX_HOST.test(u.hostname)) throw new Error("Adresse ausserhalb von Kiwix");
    const r = await holen(u, {
      headers: { "User-Agent": "Outpost-Wikipedia-Stand/1.0" },
      redirect: "manual",
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    });
    const weiter = r.status >= 300 && r.status < 400 ? r.headers.get("Location") : null;
    if (weiter) {
      await r.body?.cancel();
      url = new URL(weiter, u).href;
      continue;
    }
    if (!r.ok) throw new Error(`Antwort ${r.status}`);
    const text = await r.text();
    if (text.length > 5_000_000) throw new Error("Verzeichnis zu gross");
    return text;
  }
  throw new Error("Zu viele Weiterleitungen");
}

function wikipedia({ holen = fetch }: Optionen): Auffrischung {
  return {
    id: "wikipedia",
    titel: "Wikipedia (Deutsch)",
    kurz: "Wikipedia",
    async lauf(_lager, signal) {
      const installiert = process.env.OUTPOST_KIWIX_WIKIPEDIA;
      if (!installiert) return { zustand: "uebersprungen", text: "Wikipedia ist auf dem Koffer nicht eingerichtet" };
      const ziffern = AUSGABE.exec(installiert);
      if (!ziffern) return { zustand: "uebersprungen", text: "Ausgabe der installierten Datei unbekannt" };
      const [, reihe, monat] = ziffern;
      let neu: string;
      try {
        const html = await verzeichnis(holen, signal);
        neu = [...html.matchAll(/href="([A-Za-z0-9._-]+)\.zim"/g)]
          .map((m) => AUSGABE.exec(m[1]))
          .filter((m) => m?.[1] === reihe)
          .map((m) => m![2])
          .sort()
          .at(-1) ?? monat;
      } catch (e) {
        if (signal.aborted) throw e;
        return { zustand: "fehler", text: `Stand von Wikipedia nicht geprüft: ${kurzer(e)}`, hinweis: true };
      }
      const stand = ausgabe(installiert);
      if (neu <= monat) return { zustand: "fertig", text: `Stand ${stand}, aktuell` };
      const neuere = ausgabe(`${reihe}_${neu}`);
      return {
        zustand: "fertig",
        text: `Stand ${stand}, neuere Ausgabe vom ${neuere} verfügbar`,
        hinweis: true,
        hinweisText: `Stand ${stand}, neuere Ausgabe vom ${neuere} verfügbar. Der Koffer lädt sie nicht selbst: Ein Entwickler spielt sie mit kiwix.sh update ein.`,
      };
    },
  };
}

export const auffrischungen = (o: Optionen = {}): Auffrischung[] => [karte(o), medikamente(o), wikipedia(o)];
