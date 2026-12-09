// Was eine Frage verlangt, ohne Modell: Schlüsselwörter und Suchwörter. Die Module der Daten entscheiden damit,
// ob sie etwas zum Auftrag beisteuern. Einfach gehalten und testbar; ein Fehlgriff kostet nur einen Ausschnitt.

export const PERSONEN = /person|teilnehm|leiter|leitung|team|rolle|sanit|mitglied|wie viele|anzahl|\bwer ist\b|\bwer sind\b/i;
export const PROGRAMM = /programm|heute|morgen|mittag|abend|essen|posten|dienst|wache|aktivit|\bwann\b|\buhr\b|ablauf|tagesplan/i;
export const GESUNDHEIT = /allerg|gesundheit|krank|impf|asthma|notfallblatt|vertr[äa]gt|schwimm|rezeptfrei/i;

const STOPP = new Set(
  ("ein man aber alle auch bitte dann dass dein deine diese dieser doch eine einen einem einer eines euch gibt gerade habe haben hast hier ihre " +
    "kann kannst kein keine machen mein meine mich muss noch oder sein sind sollte soll sonst über unter viel viele vom von war was " +
    "weil welche welcher wenn werden wie wird wir wissen wollen worden zum zur ist und der die das ich wer wo mir dir den dem des für mit bei auf aus nach ihr sie").split(" "),
);
// Wörter, die das Lager selbst meinen: Dafür gibt es die Lagerübersicht, die Wissenssuche braucht sie nicht
const LAGER = /^(lager|person|teilnehm|leit|team|rolle|sanit|programm|heute|morgen|gestern|mittag|abend|essen|dienst|wach|uhr|mitglied|zahl|anzahl|koffer|outpost)/;

const klein = (text: string) => text.toLocaleLowerCase("de-CH");

// Reine Zahlenfrage zu den Personen («Wie viele Personen sind im Lager?»): Das beantwortet der Server ohne Modell,
// schneller und ohne dass ein Modell die Zahl falsch liest. Kommt ein weiteres Thema vor, fragt das Modell.
const PERSONENWORT = /^(person|leute|mensch|kind|jugendlich|teilnehm|leit|team|mitglied|sanit)/;
const FUELLWORT = /^(wieviele|anzahl|zahl|lager|koffer|outpost|jetzt|aktuell|insgesamt|total|gesamt|zusammen|genau|eigentlich|momentan|derzeit|heute)/;
export function istZahlfrage(frage: string) {
  // Wer nach Namen oder Rollen fragt, bekommt sie vom Modell, nach den Rechten
  if (!/wie\s?viele|anzahl|\bzahl\b/i.test(frage) || GESUNDHEIT.test(frage) || /\b(wer|wen|wem|welche[rsmn]?|namen?|rolle[n]?)\b/i.test(frage)) return false;
  const rest = woerter(frage);
  return rest.some((w) => PERSONENWORT.test(w)) && rest.every((w) => PERSONENWORT.test(w) || FUELLWORT.test(w));
}

// Wörter der Frage, ohne Füllwörter
export function woerter(frage: string): string[] {
  const alle = klein(frage).match(/[\p{L}\d][\p{L}\d-]{2,}/gu) ?? [];
  return [...new Set(alle.filter((w) => !STOPP.has(w)))].slice(0, 12);
}

// Suchwörter für das Wissen: ohne Lagerwörter, mit einfach gekürzter Endung («Zeckenstiche» findet «Zeckenstich»)
export function suchwoerter(frage: string, max = 3): string[] {
  return woerter(frage)
    .filter((w) => !LAGER.test(w))
    .map((w) => (w.length > 5 ? w.replace(/(en|er|e|n|s)$/, "") : w))
    .slice(0, max);
}
