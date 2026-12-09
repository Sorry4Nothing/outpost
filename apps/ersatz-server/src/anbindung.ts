import { accessSync, constants } from "node:fs";

// Was im Echtbetrieb (Cevi OS eingetragen) noch keine echte Quelle hat. Diese Routen antworten mit 501, die
// Oberfläche zeigt «Noch nicht angebunden». Ist etwas angebunden, verschwindet hier seine Zeile.
export const OFFEN: Record<string, RegExp> = {
  heute: /^\/api\/lager\/(vorschau|heute|programm)/,
  notfallblatt: /^\/api\/lager\/notfallblatt/,
  // Gesundheitsangaben und Beispielunterlagen: noch keine echte Quelle
  abgaben: /^\/api\/wissen\/(abgaben|teilnehmende)/,
  nachschlagen: /^\/api\/wissen\/(sicherheit|unterlagen|dokumente?)/,
  // Cevi-Wiki, Wikipedia und ihre Artikel über kiwix-serve (OUTPOST_KIWIX); frei, sobald es eingerichtet ist. Erste Hilfe und Medikamente haben eigene Quellen (Medikamente nur mit Datenbank, sonst antwortet die Route selbst mit 501)
  wissenKiwix: /^\/api\/wissen\/(wiki|wikipedia|artikel)(\/|$)/,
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

// Ist der Bereich hinter diesem API-Pfad im Echtbetrieb noch nicht angebunden? «offen» ist Kern.offen.
export const istOffen = (offen: string[], pfad: string) => offen.some((k) => OFFEN[k].test(pfad));

// Die Kartendatei: Der Name kommt nur aus der Umgebung des Servers. Als Dienst auf dem Koffer (STATE_DIRECTORY) gilt
// ohne Eintrag der Standardort von deploy/karten.sh, damit auch eine vom Server geholte Karte gefunden wird.
export const KARTE_STANDARD = "/opt/outpost/daten/karte.mbtiles";
export const kartenPfad = () => process.env.OUTPOST_KARTEN || (process.env.STATE_DIRECTORY ? KARTE_STANDARD : "");

// Gibt es eine Kartendatei, ist «karten» angebunden
export const kartendatei = () => {
  try {
    accessSync(kartenPfad(), constants.R_OK);
    return true;
  } catch {
    return false;
  }
};
