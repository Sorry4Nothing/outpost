// Recht → Rollen, die es haben. Hier ändern, sonst nirgends.
// Das ist nur Anzeige: Fehlt ein Recht, fehlt der Knopf. Durchsetzen muss es der Server.
const ENTWICKLER = ["entwickler"];
const LEITUNG = ["entwickler", "lagerleitung"];

export const RECHTE = {
  gesundheit: ["entwickler", "lagerleitung", "sonderzugriff"], // Notfallblatt, Medikamentenabgabe
  programmAktualisieren: LEITUNG,
  fingerabdruecke: LEITUNG,
  lagerZurueckgeben: LEITUNG,
  system: LEITUNG,
  neuStarten: LEITUNG,
  lagerVerwerfen: ENTWICKLER,
  fingerabdrueckeOhneLager: ENTWICKLER,
  systemupdate: ENTWICKLER,
  wlanPasswortAendern: ENTWICKLER,
  entwicklermodus: ENTWICKLER,
};

// Unbekanntes Recht, keine Person, keine Rollen: immer nein
export function darf(person, recht) {
  if (!Object.hasOwn(RECHTE, recht)) return false;
  return person?.rollen?.some((rolle) => RECHTE[recht].includes(rolle)) ?? false;
}
