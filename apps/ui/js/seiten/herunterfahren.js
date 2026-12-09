// Bildschirm 15: Bestätigung, dann herunterfahren
import { anfrage } from "../api.js";
import { dialog, hinweisband, knopf } from "../komponenten.js";
import { abfragen, zustand } from "../zustand.js";

export function herunterfahrenDialog(lager) {
  // Echtbetrieb: Der Server schaltet den Rechner noch nicht aus, also nichts vortäuschen
  if (zustand.status?.offen?.includes("system")) {
    const zu = knopf("Schliessen", { autofocus: true, onclick: () => hinweis.close() });
    const hinweis = dialog({
      titel: "Noch nicht angebunden",
      symbolName: "strom",
      text: "Herunterfahren ist noch nicht gebaut. Der Koffer läuft weiter.",
      knoepfe: [zu],
    });
    return;
  }
  const ja = knopf("Herunterfahren", { art: "primaer", symbolName: "strom" });
  // Fokus auf «Abbrechen»: Ein versehentliches Enter schaltet nichts aus
  const nein = knopf("Abbrechen", { autofocus: true, onclick: () => fenster.close() });
  const fenster = dialog({
    titel: "Koffer herunterfahren?",
    symbolName: "strom",
    text: [
      "Der Koffer schaltet ganz aus.",
      lager && `Das ${lager.name} bleibt auf dem Koffer und ist nach dem Einschalten wieder da.`,
      "Zum Starten den Stecker ziehen und wieder einstecken.",
    ]
      .filter(Boolean)
      .join(" "),
    knoepfe: [ja, nein],
  });

  ja.addEventListener("click", async () => {
    ja.disabled = nein.disabled = true;
    fenster.querySelector(".band")?.remove();
    try {
      await anfrage("POST", "/api/system/herunterfahren");
      fenster.close();
      await abfragen();
    } catch {
      ja.disabled = nein.disabled = false;
      fenster.append(hinweisband("Herunterfahren hat nicht geklappt. Versuche es nochmals.", "fehler"));
    }
  });
}
