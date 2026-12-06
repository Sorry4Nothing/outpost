// Es gilt die längste eingetragene Adresse; was danach kommt, bekommt die Seite als Teile
// («#/wissen/medikamente/12» mit der Seite «/wissen» gibt ["medikamente", "12"]).
export function finde(seiten, pfad) {
  const teile = pfad.split("/").filter(Boolean);
  for (let n = teile.length; n > 0; n--) {
    const seite = seiten[`/${teile.slice(0, n).join("/")}`];
    if (seite) return { seite, teile: teile.slice(n) };
  }
  return { seite: seiten["/"], teile };
}

// Seiten hängen am Anker der Adresse (#/pfad). Unbekannte Pfade führen zur Startseite.
export function router(seiten, zeigen) {
  const aktuell = () => finde(seiten, location.hash.slice(1));
  window.addEventListener("hashchange", () => zeigen(aktuell(), true));
  return () => zeigen(aktuell(), false);
}

// Eine offene Seite mit «seiteBleibt» (laufende Rückgabe) übersteht das Ende der Sitzung, nie eine Anmeldung
export const personWechsel = (vorher, jetzt, bleibt) => vorher !== jetzt && !(jetzt === null && bleibt);

// Nach An- oder Abmeldung gilt die Startseite (gehe() wirkt erst beim hashchange).
// Die Prüfung auf die Anmeldung kommt immer zuletzt: Ohne Person gibt es nur offene Seiten.
export function seitenwahl(seite, { angemeldet, personGewechselt, start, sperre, offen }) {
  const gewollt = personGewechselt ? start : seite;
  return angemeldet || offen.has(gewollt) ? gewollt : sperre;
}

export function gehe(pfad) {
  location.hash = pfad;
}
