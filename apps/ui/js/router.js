// Seiten hängen am Anker der Adresse (#/pfad). Unbekannte Pfade führen zur Startseite.
export function router(seiten, zeigen) {
  const aktuell = () => seiten[location.hash.slice(1)] ?? seiten["/"];
  window.addEventListener("hashchange", () => zeigen(aktuell(), true));
  return () => zeigen(aktuell(), false);
}

// Nach An- oder Abmeldung gilt die Startseite (gehe() wirkt erst beim hashchange).
// Die Prüfung auf die Anmeldung kommt immer zuletzt: Ohne Person gibt es nur offene Seiten.
export function seitenwahl(seite, { angemeldet, personGewechselt, start, sperre, offen }) {
  const gewollt = personGewechselt ? start : seite;
  return angemeldet || offen.has(gewollt) ? gewollt : sperre;
}

export function gehe(pfad) {
  location.hash = pfad;
}
