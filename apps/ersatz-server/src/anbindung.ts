// Was im Echtbetrieb (Cevi OS eingetragen) noch keine echte Quelle hat. Diese Routen antworten mit 501, die
// Oberfläche zeigt «Noch nicht angebunden». Ist etwas angebunden, verschwindet hier seine Zeile.
export const OFFEN: Record<string, RegExp> = {
  heute: /^\/api\/lager\/(vorschau|heute|programm)/,
  notfallblatt: /^\/api\/lager\/notfallblatt/,
  // Wissen: Erste Hilfe und Medikamente sind angebunden (Medikamente nur mit Datenbank, sonst antwortet die Route selbst mit 501)
  abgaben: /^\/api\/wissen\/(abgaben|teilnehmende)/,
  nachschlagen: /^\/api\/wissen\/(wiki|wikipedia|artikel|sicherheit|unterlagen|dokumente)/,
  karten: /^\/api\/karten\//,
  ki: /^\/api\/ki\//,
  rueckgabe: /^\/api\/lager\/zurueckgeben/,
  uebergabe: /^\/api\/einstellungen\/lager/,
  handys: /^\/api\/handys/,
  ap: /^\/api\/netz\/ap/,
  system: /^\/api\/system(\/(neustart|update|entwicklermodus|herunterfahren))?$/,
};
