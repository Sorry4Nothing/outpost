// Alle Aufrufe gegen die eigene Herkunft. Fehler kommen immer als ApiFehler an.
export class ApiFehler extends Error {
  constructor(status, code, meldung) {
    super(meldung ?? code ?? String(status));
    this.status = status;
    this.code = code;
  }
}

export async function anfrage(methode, pfad, body, frist = 10_000) {
  let antwort;
  try {
    antwort = await fetch(pfad, {
      method: methode,
      cache: "no-store",
      signal: AbortSignal.timeout(frist),
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiFehler(0, "NETZ");
  }
  let daten = null;
  try {
    daten = await antwort.json();
  } catch {
    // Kein JSON: Der Status genügt
  }
  if (!antwort.ok) throw new ApiFehler(antwort.status, daten?.code, daten?.meldung);
  return daten;
}
