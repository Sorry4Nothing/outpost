// Zustand des Koffers, regelmässig beim Server abgefragt
import { anfrage } from "./api.js";

const TAKT = 1000;

export const zustand = { status: null, person: null, verbunden: true };
let hoerer = () => {};
let bisher = "";

export async function abfragen() {
  try {
    const status = await anfrage("GET", "/api/koffer/status");
    // 401 heisst «niemand angemeldet»; jeder andere Fehler zählt als fehlende Verbindung
    const person = await anfrage("GET", "/api/koffer/ich").catch((f) => {
      if (f.status === 401) return null;
      throw f;
    });
    Object.assign(zustand, { status, person, verbunden: true });
  } catch {
    // Ohne Antwort gilt niemand als angemeldet
    Object.assign(zustand, { person: null, verbunden: false });
  }
  const jetzt = JSON.stringify(zustand);
  if (jetzt !== bisher) {
    bisher = jetzt;
    hoerer(zustand);
  }
}

export function beobachten(fn) {
  hoerer = fn;
  const runde = async () => {
    await abfragen();
    setTimeout(runde, TAKT);
  };
  runde();
}
