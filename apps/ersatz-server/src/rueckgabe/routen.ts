// Lager zurückgeben. Gelöscht wird erst, wenn die Cloud alles bestätigt hat; bis dahin bleibt das Lager vollständig.
// Der Ablauf läuft im Server weiter, auch ohne Anmeldung und bei schwarzem Bildschirm.
import { UEBERGABE } from "../einstellungen/daten.ts";
import type { ModulBauen } from "../modul.ts";
import { verlangt } from "../rechte.ts";

export const SCHRITT_MS = 3000;
// Zum Prüfen von Abmelden und schwarzem Bildschirm
const LANGSAM_MS = 180_000;

const AENDERUNGEN = UEBERGABE.aenderungen;
const zahl = (n: number) => n.toLocaleString("de-CH");

const SCHRITTE = [
  { titel: "Änderungen zusammenstellen", text: `${zahl(AENDERUNGEN)} Änderungen seit der Übergabe` },
  { titel: "An Cevi OS übertragen", text: "" },
  { titel: "Cloud prüft und übernimmt", text: "alles oder nichts" },
  { titel: "Lager in der Cloud freigeben", text: "danach wieder bearbeitbar" },
  { titel: "Koffer aufräumen", text: "Lagerdaten und KI-Verläufe löschen" },
];
const UEBERTRAGEN = 1;
// So viele Schritte brauchen das Internet; danach hat die Cloud bestätigt
const BIS_BESTAETIGT = 3;

type Lauf = {
  lager: string;
  phase: "laeuft" | "unterbrochen" | "fertig";
  seit: number;
  // Schritt, bei dem unterbrochen wurde
  bei: number;
  bestaetigt: boolean;
};

const fehler = (code: string, meldung: string) => ({ code, meldung });

export const rueckgabe: ModulBauen = (sim) => {
  let lauf: Lauf | null = null;
  let takt: NodeJS.Timeout | undefined;
  let langsam = false;
  const dauer = () => (langsam ? LANGSAM_MS : SCHRITT_MS);
  const keinNetz = () => sim.netzStand().netz === "keins";

  function ende() {
    clearInterval(takt);
    lauf = null;
    sim.rueckgabe.laeuft = false;
  }

  // Erst «fertig», dann löschen: lagerWeg() räumt sonst auch das Ergebnis weg
  function aufraeumen(l: Lauf) {
    clearInterval(takt);
    l.phase = "fertig";
    sim.rueckgabe.laeuft = false;
    sim.setzeLager(null);
    sim.abmelden();
  }

  function weiter() {
    // Das Ergebnis gilt, bis wieder ein Lager geladen ist
    if (lauf?.phase === "fertig" && sim.status().lager) lauf = null;
    if (!lauf || lauf.phase === "fertig") return;
    if (lauf.phase === "unterbrochen") {
      if (keinNetz()) return;
      // Die Cloud hat nichts übernommen: von vorne, damit auch Neues mitkommt
      lauf.phase = "laeuft";
      lauf.seit = Date.now();
    }
    const stelle = (Date.now() - lauf.seit) / dauer();
    if (!lauf.bestaetigt) {
      if (keinNetz()) {
        lauf.phase = "unterbrochen";
        lauf.bei = Math.min(Math.floor(stelle), BIS_BESTAETIGT - 1);
      } else lauf.bestaetigt = stelle >= BIS_BESTAETIGT;
    }
    // Während der Übertragung darf nichts Neues entstehen, das dann ungesehen gelöscht würde
    sim.rueckgabe.laeuft = lauf.phase === "laeuft";
    if (lauf.bestaetigt && stelle >= SCHRITTE.length) aufraeumen(lauf);
  }

  // Wird der Koffer wieder benutzt, darf sich das Lager nicht später von selbst löschen: wie «Später»
  function nichtMehrVersuchen() {
    if (lauf?.phase === "unterbrochen") ende();
  }

  function antwort() {
    weiter();
    const l = lauf;
    let stelle = l?.bei ?? 0;
    if (l?.phase === "laeuft") stelle = (Date.now() - l.seit) / dauer();
    if (l?.phase === "fertig") stelle = SCHRITTE.length;
    return {
      phase: l?.phase ?? "keine",
      lager: l?.lager ?? null,
      aenderungen: l ? AENDERUNGEN : 0,
      prozent: Math.floor((stelle / SCHRITTE.length) * 100),
      schritte: !l
        ? []
        : SCHRITTE.map(({ titel, text }, i) => {
            let zustand = "wartet";
            if (i < Math.floor(stelle)) zustand = "fertig";
            else if (i === Math.floor(stelle)) zustand = l.phase === "unterbrochen" ? "fehler" : "laeuft";
            const anteil = Math.min(Math.max(stelle - i, 0), 1);
            return {
              titel,
              text: i === UEBERTRAGEN ? `${zahl(Math.floor(anteil * AENDERUNGEN))} von ${zahl(AENDERUNGEN)}` : text,
              zustand,
              ...(zustand === "laeuft" && { anteil }),
            };
          }),
    };
  }

  return {
    angemeldet: nichtMehrVersuchen,
    sync: nichtMehrVersuchen,
    led: () => (lauf?.phase === "laeuft" ? "laeuft" : lauf?.phase === "unterbrochen" ? "fehler" : null),
    // Verwerfen oder «Lager weg» unter /sim beendet auch eine offene Rückgabe
    lagerWeg() {
      if (lauf?.phase !== "fertig") ende();
    },
    heruntergefahren() {
      weiter();
      // Nach der Bestätigung wird noch aufgeräumt, vorher bleibt das Lager vollständig auf dem Koffer
      if (lauf?.phase === "laeuft" && lauf.bestaetigt) aufraeumen(lauf);
      ende();
    },
    knoepfe: {
      "Langsam zurückgeben": () => {
        langsam = !langsam;
      },
    },
    stand: () => [lauf && `Rückgabe: ${lauf.phase}`, langsam && "langsam"].filter(Boolean).join(" · "),
    routen(a) {
      a.post("/api/lager/zurueckgeben", verlangt(sim, "lager.zurueckgeben"), (c) => {
        weiter();
        const lager = sim.status().lager;
        if (!lager) return c.json(fehler("KEIN_LAGER", "Es ist kein Lager geladen"), 409);
        if (lauf?.phase === "laeuft") return c.json(fehler("LAEUFT", "Die Rückgabe läuft schon"), 409);
        if (keinNetz()) return c.json(fehler("KEIN_NETZ", "Der Koffer hat kein Netz"), 409);
        ende();
        lauf = { lager: lager.name, phase: "laeuft", seit: Date.now(), bei: 0, bestaetigt: false };
        sim.rueckgabe.laeuft = true;
        takt = setInterval(weiter, 500);
        takt.unref();
        return c.json(antwort(), 202);
      });

      // Offen: Die Sitzung endet während des Ablaufs oder mit dem Lager. Nennt nur Lagername und Fortschritt.
      a.get("/api/lager/zurueckgeben/lauf", (c) => c.json(antwort()));

      // «Später» oder das Ergebnis schliessen. Löscht nie etwas; eine laufende Rückgabe bleibt.
      a.post("/api/lager/zurueckgeben/abbrechen", (c) => {
        weiter();
        if (lauf?.phase === "laeuft") return c.json(fehler("LAEUFT", "Die Rückgabe läuft gerade"), 409);
        ende();
        return c.json(antwort());
      });
    },
  };
};
