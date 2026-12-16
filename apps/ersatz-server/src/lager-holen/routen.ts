// Lager holen und verwerfen. Die Routen unter /api/lager-holen sind offen, weil ohne Lager nur Entwickler Rechte
// haben. Beginnen lässt sich nur, nachdem jemand die Sync-Taste am Koffer gedrückt hat.
import { z } from "zod";
import { LAGER } from "../beispiellager.ts";
import type { ModulBauen } from "../modul.ts";
import { type Angebot, ANGEBOT, SCHRITTE, type SchrittId, TOUR } from "./daten.ts";
import { FREIGABE_S } from "../zeiten.ts";

// Dauer eines Schritts; «Langsam» zum Prüfen von Abmelden und schwarzem Bildschirm
export const SCHRITT_MS = 4000;
const LANGSAM_MS = 180_000;

const auftrag = z.strictObject({ lager: z.string().max(40), weglassen: z.boolean().optional() });
const anmeldung = z.strictObject({ programm: z.boolean() });

type Lauf = {
  angebot: Angebot;
  phase: "ecamp" | "laeuft" | "abgebrochen" | "fertig";
  schritte: SchrittId[];
  // So gesetzt, dass (jetzt - seit) / Dauer die Stelle in «schritte» ist
  seit: number;
  // Schritt, bei dem abgebrochen wurde
  bei: number;
  // Das Lager ist übergeben: im Koffer geladen, in der Cloud nur noch lesbar
  geladen: boolean;
  hinweise: { titel: string; text: string }[];
};

const fehler = (code: string, meldung: string) => ({ code, meldung });
const EINGABE = fehler("EINGABE", "Ungültige Eingabe");
const OHNE_TASTE = fehler("KEINE_TASTE", "Drücke zuerst die Sync-Taste am Koffer");
const GESPERRT = fehler("GESPERRT", "Es ist schon ein Lager geladen");
const KEIN_NETZ = fehler("KEIN_NETZ", "Der Koffer hat kein Netz");

export const lagerHolen: ModulBauen = (sim) => {
  // Zeitpunkt der letzten Sync-Taste oder Aktion im Ablauf; null: nicht offen
  let taste: number | null = null;
  let lauf: Lauf | null = null;
  // Schaltbare Fehler unter /sim
  const an = {
    // Gilt auch für «Aktualisieren» unter Lager heute
    get "eCamp schlägt fehl"() {
      return sim.ecamp.schlaegtFehl;
    },
    set "eCamp schlägt fehl"(wert: boolean) {
      sim.ecamp.schlaegtFehl = wert;
    },
    "Tour nicht öffentlich": false,
    "Verbindung bricht bei Wikipedia ab": false,
    "Keine Lager freigegeben": false,
    "Langsam holen": false,
  };
  const dauer = () => (an["Langsam holen"] ? LANGSAM_MS : SCHRITT_MS);
  const keinNetz = () => sim.netzStand().netz === "keins";
  const angebote = () => (an["Keine Lager freigegeben"] ? [] : ANGEBOT);

  function uebergeben(l: Lauf) {
    if (l.geladen) return;
    l.geladen = true;
    const { name, von, bis, teilnehmende } = l.angebot;
    sim.setzeLager({
      name,
      // Die Beispieldaten der anderen Module stehen am dritten Tag des Sommerlagers
      tag: name === LAGER.name ? LAGER.tag : 1,
      tage: (Date.parse(bis) - Date.parse(von)) / 86_400_000 + 1,
      teilnehmende: teilnehmende ?? 0,
      synchronisiert: new Date().toISOString(),
      programm: l.schritte.includes("programm"),
    });
  }

  // Der Fortschritt ergibt sich aus der Zeit und wird bei jedem Zugriff nachgeführt
  function aktuell() {
    if (lauf?.phase !== "laeuft") return lauf;
    const stelle = (Date.now() - lauf.seit) / dauer();
    const wiki = lauf.schritte.indexOf("wikipedia");
    let bei = -1;
    if (an["Verbindung bricht bei Wikipedia ab"] && wiki >= 0 && stelle >= wiki + 0.5) bei = wiki;
    else if (stelle >= lauf.schritte.length) {
      lauf.phase = "fertig";
      uebergeben(lauf);
    } else if (keinNetz()) bei = Math.floor(stelle);
    if (bei >= 0) {
      lauf.phase = "abgebrochen";
      lauf.bei = bei;
      // Fehlen nur noch Zugaben, ist das Lager vollständig
      if (SCHRITTE[lauf.schritte[bei]].inhalt) uebergeben(lauf);
    }
    return lauf;
  }

  function weiter(l: Lauf, phase: Lauf["phase"]) {
    l.phase = phase;
    l.seit = Date.now() - l.bei * dauer();
  }

  function schritt(l: Lauf, id: SchrittId, i: number, stelle: number) {
    const { titel, kurz, text } = SCHRITTE[id];
    let zustand = "wartet";
    if (i < Math.floor(stelle)) zustand = "fertig";
    else if (i === Math.floor(stelle) && l.phase !== "ecamp") zustand = l.phase === "abgebrochen" ? "fehler" : "laeuft";
    return {
      titel,
      kurz,
      text: id === "mitglieder" ? `${l.angebot.leitende} Leitende, ${l.angebot.teilnehmende ?? 0} Teilnehmende` : text,
      zustand,
      ...(zustand === "laeuft" && { anteil: stelle - i }),
    };
  }

  // Die Freigabe der Sync-Taste verfällt wie der Bildschirm; ein begonnenes Holen und sein Ergebnis bleiben
  function offen() {
    if (taste !== null && Date.now() - taste >= FREIGABE_S * 1000) {
      const phase = aktuell()?.phase;
      if (!phase || phase === "ecamp") {
        taste = null;
        lauf = null;
      }
    }
    return taste !== null;
  }

  function antwort() {
    // Zuerst: Der Verfall kann den Lauf beenden
    const frei = offen();
    const l = aktuell();
    let stelle = l?.bei ?? 0;
    if (l?.phase === "laeuft") stelle = (Date.now() - l.seit) / dauer();
    if (l?.phase === "fertig") stelle = l.schritte.length;
    const anzahl = l?.schritte.length ?? 0;
    return {
      taste: frei,
      phase: l?.phase ?? "keine",
      lager: l && { id: l.angebot.id, name: l.angebot.name },
      geladen: l?.geladen ?? false,
      prozent: anzahl ? Math.floor((stelle / anzahl) * 100) : 0,
      restSekunden: l?.phase === "laeuft" ? Math.ceil(((anzahl - stelle) * dauer()) / 1000) : 0,
      schritte: l ? l.schritte.map((id, i) => schritt(l, id, i, stelle)) : [],
      hinweise: l?.phase === "fertig" ? [...l.hinweise, ...(an["Tour nicht öffentlich"] ? [TOUR] : [])] : [],
    };
  }

  return {
    led() {
      const phase = aktuell()?.phase;
      if (phase === "laeuft") return "laeuft";
      return phase === "abgebrochen" && offen() ? "fehler" : null;
    },
    sync() {
      // Eine neue Taste beginnt von vorne; nur ein laufendes Holen bleibt stehen
      if (aktuell()?.phase !== "laeuft") lauf = null;
      taste = Date.now();
    },
    angemeldet() {
      taste = null;
    },
    heruntergefahren() {
      // Ohne Strom läuft nichts weiter; ein noch nicht übergebenes Lager bleibt in der Cloud
      aktuell();
      lauf = null;
      taste = null;
    },
    lagerWeg() {
      lauf = null;
      taste = null;
    },
    knoepfe: Object.fromEntries(
      (Object.keys(an) as (keyof typeof an)[]).map((name) => [name, () => void (an[name] = !an[name])]),
    ),
    stand() {
      const aktiv = Object.entries(an).filter(([, wert]) => wert).map(([name]) => name);
      return [`LED der Sync-Taste: ${sim.led()}`, aktiv.length && `an: ${aktiv.join(", ")}`].filter(Boolean).join(" · ");
    },
    routen(a) {
      a.get("/api/lager-holen/auswahl", (c) => {
        if (!offen()) return c.json(OHNE_TASTE, 409);
        if (sim.status().lager) return c.json(GESPERRT, 409);
        if (keinNetz()) return c.json(KEIN_NETZ, 409);
        return c.json({ lager: angebote() });
      });

      a.get("/api/lager-holen/lauf", (c) => c.json(antwort()));

      a.post("/api/lager-holen/start", async (c) => {
        const eingabe = auftrag.safeParse(await c.req.json().catch(() => null));
        if (!eingabe.success) return c.json(EINGABE, 400);
        if (!offen()) return c.json(OHNE_TASTE, 409);
        taste = Date.now();
        if (keinNetz()) return c.json(KEIN_NETZ, 409);
        const { lager, weglassen } = eingabe.data;
        const l = aktuell();
        const nochmals = l?.phase === "abgebrochen" && l.angebot.id === lager ? l : null;
        // Fortsetzen darf, wer dieses Lager schon übergeben hat; sonst muss der Koffer leer sein
        if (!nochmals?.geladen && sim.status().lager) return c.json(GESPERRT, 409);
        if (nochmals) {
          if (weglassen) {
            if (!nochmals.geladen) return c.json(fehler("PFLICHT", "Dieser Teil gehört zum Lager"), 409);
            const { titel, kurz } = SCHRITTE[nochmals.schritte.splice(nochmals.bei, 1)[0]];
            nochmals.hinweise.push({ titel, text: `${kurz} bleibt auf dem alten Stand, bis es beim nächsten Versuch klappt.` });
          }
          // Die eCamp-Anmeldung endet mit dem Programm; fehlt es noch, braucht es sie erneut
          weiter(nochmals, nochmals.schritte.indexOf("programm") >= nochmals.bei ? "ecamp" : "laeuft");
        } else {
          if (l?.phase === "laeuft") return c.json(fehler("LAEUFT", "Es wird schon ein Lager geholt"), 409);
          const angebot = angebote().find((x) => x.id === lager);
          if (!angebot) return c.json(fehler("UNBEKANNT", "Dieses Lager ist nicht mehr freigegeben"), 404);
          const schritte = Object.keys(SCHRITTE) as SchrittId[];
          lauf = { angebot, phase: "ecamp", schritte, seit: 0, bei: 0, geladen: false, hinweise: [] };
        }
        return c.json(antwort());
      });

      // Steht für die Rückkehr aus der eCamp-Seite; das echte Backend sieht die Anmeldung selbst
      a.post("/api/lager-holen/ecamp-anmeldung", async (c) => {
        const eingabe = anmeldung.safeParse(await c.req.json().catch(() => null));
        if (!eingabe.success) return c.json(EINGABE, 400);
        const frei = offen();
        const l = aktuell();
        if (!frei || l?.phase !== "ecamp") return c.json(fehler("KEIN_LAUF", "Gerade wird keine Anmeldung erwartet"), 409);
        taste = Date.now();
        if (keinNetz()) return c.json(KEIN_NETZ, 409);
        if (!eingabe.data.programm) {
          l.schritte = l.schritte.filter((s) => s !== "programm");
          l.hinweise.push({ titel: "Programm aus eCamp", text: "Nicht geholt. Am Koffer fehlt die Kachel «Lager heute»." });
        } else if (an["eCamp schlägt fehl"]) {
          return c.json(fehler("ECAMP_FEHLGESCHLAGEN", "Die Anmeldung bei eCamp hat nicht geklappt"), 422);
        }
        weiter(l, "laeuft");
        return c.json(antwort());
      });

      a.post("/api/lager-holen/abbrechen", (c) => {
        // Ein noch nicht übergebenes Lager bleibt damit in der Cloud offen, ein übergebenes bleibt geladen
        aktuell();
        lauf = null;
        taste = null;
        return c.json(antwort());
      });

      // Verwerfen: Es zählt allein der Finger auf dem Sensor, keine Sitzung
      a.delete("/api/lager", (c) => {
        const gelesen = sim.fingerLesen();
        if (!gelesen) return c.json(fehler("KEIN_FINGER", "Kein Finger auf dem Sensor"), 401);
        if (!gelesen.person) return c.json(fehler("NICHT_ERKANNT", "Fingerabdruck nicht erkannt"), 401);
        if (!gelesen.person.entwickler) {
          return c.json(fehler("KEIN_RECHT", "Dieser Finger hat kein Entwickler-Recht"), 403);
        }
        // Nur vom Bildschirm «gesperrt» aus, nie über einem laufenden oder beendeten Holen
        if (!offen() || lauf) return c.json(OHNE_TASTE, 409);
        if (!sim.status().lager) return c.json(fehler("KEIN_LAGER", "Es ist kein Lager geladen"), 409);
        sim.setzeLager(null);
        // Die Sync-Taste ist wieder frei, der Ablauf geht weiter
        taste = Date.now();
        return c.json({ angenommen: true });
      });
    },
  };
};
