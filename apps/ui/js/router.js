// Seiten hängen am Anker der Adresse (#/pfad). Unbekannte Pfade führen zur Startseite.
export function router(seiten, zeigen) {
  const aktuell = () => seiten[location.hash.slice(1)] ?? seiten["/"];
  window.addEventListener("hashchange", () => zeigen(aktuell(), true));
  return () => zeigen(aktuell(), false);
}

export function gehe(pfad) {
  location.hash = pfad;
}
