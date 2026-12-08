// Zustand des Koffers, regelmässig beim Server abgefragt
import { anfrage } from "./api.js";

const TAKT = 1000;
// Ohne Sitzung wartet jemand am Sensor: Die Rückmeldung soll sofort da sein
const TAKT_SPERRE = 200;
// Danach steht wieder «Finger auflegen», damit kein Name auf dem Sperrbildschirm bleibt
const FEHLER_DAUER = 20_000;

// anmeldung: letzter abgewiesener Finger ({ nr, code, meldung, bis }) oder null
// Eine Seite setzt bei Bedarf (app.js setzt beides vor jedem Bauen zurück):
// sensorBelegt: Sie liest den Finger selbst, er meldet niemanden an. seiteBleibt: Der schwarze Bildschirm führt nicht weg, eine offene Seite überlebt auch das Sitzungsende.
export const zustand = { status: null, person: null, anmeldung: null, verbunden: true, sensorBelegt: false, seiteBleibt: false };
let hoerer = () => {};
let bisher = "";
let versuche = 0;
let zuletztEingabe = Date.now();
// Seit dem letzten Abfragen gab es eine Eingabe, die der Server noch nicht kennt
let ungemeldet = false;

export function eingabe() {
  zuletztEingabe = Date.now();
  ungemeldet = true;
}
export const ruhtSeit = () => Date.now() - zuletztEingabe;

// 401 heisst «niemand angemeldet»; jeder andere Fehler zählt als fehlende Verbindung
const ich = () =>
  anfrage("GET", "/api/koffer/ich").catch((f) => {
    if (f.status === 401) return null;
    throw f;
  });

async function anmelden() {
  try {
    const person = await anfrage("POST", "/api/koffer/finger");
    zustand.anmeldung = null;
    return person;
  } catch (f) {
    // 409: Der Finger ist schon gelesen oder wieder weg
    if (f.code === "KEIN_FINGER") return null;
    if (f.code !== "NICHT_ERKANNT" && f.code !== "KEIN_ZUGANG") throw f;
    zustand.anmeldung = { nr: ++versuche, code: f.code, meldung: f.message, bis: Date.now() + FEHLER_DAUER };
    return null;
  }
}

export async function abfragen() {
  try {
    const status = await anfrage("GET", "/api/koffer/status");
    // Sensor und Sync-Taste wecken den Bildschirm wie eine Eingabe
    const neueTaste = status.ereignis?.nr !== zustand.status?.ereignis?.nr;
    if (status.finger || status.sensor || neueTaste) zuletztEingabe = Date.now();
    // Gleich nach der Sync-Taste hat noch keine Seite den Sensor belegt (nicht bei der allerersten Abfrage)
    const geradeGedrueckt = neueTaste && zustand.status !== null;
    if (ungemeldet && zustand.person) {
      ungemeldet = false;
      // Ist die Sitzung schon abgelaufen, sagt es gleich darauf ich()
      await anfrage("POST", "/api/koffer/aktiv").catch(() => {});
    }
    // Ein neuer Versuch ersetzt die letzte Fehlermeldung
    if (status.sensor === "liest") zustand.anmeldung = null;
    let person = await ich();
    // Nur ohne Sitzung liest die Oberfläche den Sensor
    if (!person && status.finger && !zustand.sensorBelegt && !geradeGedrueckt) person = await anmelden();
    Object.assign(zustand, { status, person, verbunden: true });
  } catch {
    // Ohne Antwort gilt niemand als angemeldet
    Object.assign(zustand, { person: null, verbunden: false });
  }
  if (zustand.person || Date.now() >= zustand.anmeldung?.bis) zustand.anmeldung = null;
  const jetzt = JSON.stringify(zustand);
  if (jetzt !== bisher) {
    bisher = jetzt;
    hoerer(zustand);
  }
}

export async function abmelden() {
  // Der Klick selbst muss dem Server nicht mehr gemeldet werden
  ungemeldet = false;
  // Klappt es nicht, bleibt die Seite stehen und zeigt damit: noch angemeldet
  await anfrage("POST", "/api/koffer/abmelden").catch(() => {});
  await abfragen();
}

export function beobachten(fn) {
  hoerer = fn;
  const runde = async () => {
    // Auch ein Fehler beim Zeichnen darf das Abfragen nie beenden, sonst liest niemand mehr den Sensor
    try {
      await abfragen();
    } finally {
      setTimeout(runde, zustand.person ? TAKT : TAKT_SPERRE);
    }
  };
  runde();
}
