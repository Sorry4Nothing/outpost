import { accessSync, constants } from "node:fs";

// Was im Echtbetrieb (Cevi OS eingetragen) noch keine echte Quelle hat. Diese Routen antworten mit 501, die
// Oberfläche zeigt «Noch nicht angebunden». Ist etwas angebunden, verschwindet hier seine Zeile.
export const OFFEN: Record<string, RegExp> = {
  heute: /^\/api\/lager\/(vorschau|heute|programm)/,
  notfallblatt: /^\/api\/lager\/notfallblatt/,
  wissen: /^\/api\/wissen\/(?!(wiki|wikipedia|artikel|suche|zuletzt)(\/|$))/,
  // Nachschlagen über kiwix-serve (OUTPOST_KIWIX); frei, sobald es eingerichtet ist
  wissenKiwix: /^\/api\/wissen\/(wiki|wikipedia|artikel|suche|zuletzt)(\/|$)/,
  // Kacheln und Gebiet kommen aus der Kartendatei (OUTPOST_KARTEN); Orte und Touren sind noch erfunden
  karten: /^\/api\/karten\/(tiles|gebiet)/,
  kartenorte: /^\/api\/karten\/(orte|touren)/,
  ki: /^\/api\/ki\//,
  rueckgabe: /^\/api\/lager\/zurueckgeben/,
  uebergabe: /^\/api\/einstellungen\/lager/,
  handys: /^\/api\/handys/,
  ap: /^\/api\/netz\/ap/,
  system: /^\/api\/system(\/(neustart|update|entwicklermodus|herunterfahren))?$/,
};

// Gibt es eine Kartendatei, ist «karten» angebunden: Der Dateiname kommt nur aus der Umgebung des Servers
export const kartendatei = () => {
  try {
    accessSync(process.env.OUTPOST_KARTEN ?? "", constants.R_OK);
    return true;
  } catch {
    return false;
  }
};
