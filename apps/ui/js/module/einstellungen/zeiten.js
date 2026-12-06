// Zeitangaben in Worten und Zahlen, ohne Dokument und damit prüfbar
import { uhrzeit } from "../../komponenten.js";

const mitternacht = (d) => new Date(d).setHours(0, 0, 0, 0);
// Gerundet, weil ein Tag bei der Zeitumstellung 23 oder 25 Stunden hat
const tageHer = (d, jetzt) => Math.round((mitternacht(jetzt) - mitternacht(d)) / 86_400_000);
const tagMonat = (d) => d.toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit" });
const wochentag = (d, laenge) => d.toLocaleDateString("de-CH", { weekday: laenge }).replace(".", "");

// «heute 18:02», «gestern 22:15», «Mo 08:30»
export function wann(iso, jetzt = new Date()) {
  const d = new Date(iso);
  const tage = tageHer(d, jetzt);
  const tag = tage <= 0 ? "heute" : tage === 1 ? "gestern" : tage < 7 ? wochentag(d, "short") : tagMonat(d);
  return `${tag} ${uhrzeit(d)}`;
}

export function abgleichStand({ abgleich, offen }, jetzt = new Date()) {
  if (!offen) return "alles abgeglichen";
  const d = new Date(abgleich);
  const tage = tageHer(d, jetzt);
  const seit = tage <= 0 ? "heute" : tage === 1 ? "gestern" : tage < 7 ? wochentag(d, "long") : `dem ${tagMonat(d)}`;
  return `seit ${seit} nicht abgeglichen`;
}

const ganz = (iso) => iso.slice(0, 10).split("-").reverse().join(".");

// «03.–12.07.2027», über Monate hinweg beide Daten ganz
export const zeitraum = (von, bis) =>
  von.slice(0, 7) === bis.slice(0, 7) ? `${von.slice(8, 10)}.–${ganz(bis)}` : `${ganz(von)}–${ganz(bis)}`;
