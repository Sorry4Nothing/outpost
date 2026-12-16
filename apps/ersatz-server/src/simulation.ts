// Alles, was die Hardware und das Backend vorgeben würden, im Arbeitsspeicher
import { kartendatei, OFFEN } from "./anbindung.ts";
import type { Cevi } from "./cevi.ts";
import { lagerHolenEcht } from "./lager-holen/echt.ts";
import type { Router } from "./netz/router.ts";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { LAGER, mitBeispielen, MITGLIEDER } from "./beispiellager.ts";
import type { Modul } from "./modul.ts";
import { MODULE } from "./module.ts";
import { WLANS } from "./netz/daten.ts";
import { personenSpeicher, type Speicher } from "./personen.ts";
import type { Auffrischung } from "./lager-holen/auffrischen.ts";
import type { Kiwix } from "./wissen/kiwix-echt.ts";
import type { Led } from "./sensor/leitung.ts";
import type { Sensor } from "./sensor/treiber.ts";
import { zeiten } from "./zeiten.ts";
import { type Ich, type ImLager, rechteVon } from "./rechte.ts";

export const aktion = z.discriminatedUnion("art", [
  // Kennung einer Person; jede andere ist ein unbekannter Finger
  z.strictObject({ art: z.literal("finger"), person: z.string().max(64) }),
  z.strictObject({ art: z.literal("sync") }),
  z.strictObject({ art: z.literal("netz"), netz: z.enum(["kabel", "wlan", "keins"]) }),
  z.strictObject({ art: z.literal("fehler"), an: z.boolean() }),
  z.strictObject({ art: z.literal("lager"), geladen: z.boolean() }),
  z.strictObject({ art: z.literal("strom") }),
  z.strictObject({ art: z.literal("tastatur"), an: z.boolean() }),
  // Zeiten in Sekunden, zum Testen abkürzbar
  z.strictObject({ art: z.literal("zeiten"), abmelden: z.int().min(1).max(3600), schwarz: z.int().min(1).max(3600) }),
  // Knopf eines Moduls (Modul.knoepfe)
  z.strictObject({ art: z.literal("modul"), modul: z.string(), knopf: z.string() }),
]);

// So lange gilt ein aufgelegter Finger; danach meldet er niemanden mehr an
export const FINGER_MS = 5000;
// So lange steht «Zu kurz» am Sperrbildschirm
export const ZU_KURZ_MS = 3000;

// Der Kern, den auch die Module sehen
export type Kern = ReturnType<typeof simulation>;

const FUNKTION: Record<ImLager["rolle"], string> = {
  lagerleitung: "Lagerleitung",
  leitung: "Leitung",
  team: "Team",
  lesen: "Mitlesen",
};

export type Umgebung = {
  personen?: Speicher;
  // Holt die Personen aus Cevi OS; die Sync-Taste stösst ihn an
  abgleich?: () => void;
  // Auf dem Koffer: die echten Anschlüsse statt der simulierten Netzanzeige
  netz?: () => "kabel" | "wlan" | "keins";
  // Auf dem Koffer: Der Reise-Router sucht und verbindet die WLANs
  router?: Router;
  // Echtbetrieb: Lager und Rollen kommen aus Cevi OS statt aus den Beispieldaten
  cevi?: Cevi;
  // Wikipedia und Cevi-Wiki aus kiwix-serve; ohne bleiben die Beispielartikel (Simulation) oder «Noch nicht angebunden»
  kiwix?: Kiwix;
  // Echtbetrieb: Was «Lager holen» ausser den Mitgliedern auffrischt (Karte, Medikamente, Wikipedia-Stand)
  auffrischen?: Auffrischung[];
};

export function simulation({ personen = mitBeispielen(personenSpeicher()), abgleich, netz: netzEcht, router, cevi, kiwix, auffrischen }: Umgebung = {}) {
  const module: (Modul & { name: string })[] = [];
  const s = {
    kabel: false,
    ssid: null as string | null,
    tastatur: true,
    ...zeiten(),
    eingeschaltet: true,
    lager: (cevi ? null : LAGER) as typeof LAGER | null,
    ereignis: null as { nr: number; art: "sync" } | null,
    fehler: false,
  };
  let finger: { person: string; bis: number } | null = null;
  // Was der echte Sensor seit der Berührung macht, für die Rückmeldung am Bildschirm
  let beruehrung: { art: "liest" | "zu_kurz"; bis: number } | null = null;
  // eCamp für Lager holen und «Aktualisieren»: Eine Anmeldung gilt für einen Abruf, der Koffer behält keine
  const ecamp = { angemeldet: false, schlaegtFehl: false };
  // Gesetzt vom Modul «rueckgabe»: Solange übertragen wird, kommen keine neuen Lagerdaten dazu
  const rueckgabe = { laeuft: false };
  // Wer wann auf wessen Gesundheitsangaben zugegriffen hat, ohne Inhalt. Überlebt das Lager: Wer es verwirft,
  // löscht damit nicht seine eigenen Spuren.
  const zugriffe: { zeit: string; person: string; blatt: string; art: "Blatt" | "Auszug" }[] = [];
  // Der Koffer hat einen Bildschirm, also höchstens eine Sitzung
  let sitzung: { kennung: string; person: string; zuletzt: number } | null = null;

  // Ein Kabel geht dem WLAN vor
  const netz = () => router?.internet() ?? netzEcht?.() ?? (s.kabel ? "kabel" : s.ssid ? "wlan" : "keins");
  // Ohne Eingabe endet die Sitzung hier im Server, auch wenn die Oberfläche hängt
  const gueltig = () => {
    if (sitzung && Date.now() - sitzung.zuletzt >= s.abmeldenNach * 1000) sitzung = null;
    return sitzung;
  };
  const fingerLiegt = () => finger !== null && Date.now() < finger.bis;
  const ich = (id: string): Ich | null => {
    const p = personen.finden(id);
    if (!p) return null;
    let imLager: ImLager | undefined;
    if (cevi) imLager = personen.lager()?.mitglieder.find((m) => m.personId === id);
    else if (s.lager) imLager = MITGLIEDER.get(id);
    const rechte = rechteVon(p.entwickler, imLager);
    if (!rechte.includes("koffer.zugang")) return null;
    const rolle = p.entwickler ? "entwickler" : imLager?.rolle === "lagerleitung" ? "lagerleitung" : "mitglied";
    let funktion = "Entwickler";
    if (!p.entwickler) funktion = imLager!.sanitaet && rolle !== "lagerleitung" ? "Lagersanität" : FUNKTION[imLager!.rolle];
    return { id, name: p.ceviName ?? p.name, funktion, rolle, rechte };
  };

  // Im Echtbetrieb steht das Lager in der Datenbank; der Lagertag ergibt sich aus dem Datum
  const lagerJetzt = (): typeof LAGER | null => {
    if (!cevi) return s.lager;
    const l = personen.lager();
    if (!l) return null;
    const tagNr = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
    const tage = tagNr(l.bis) - tagNr(l.von) + 1;
    const heute = tagNr(new Date().toLocaleDateString("sv-SE"));
    const tag = Math.min(Math.max(heute - tagNr(l.von) + 1, 1), tage);
    return { name: l.titel, tag, tage, teilnehmende: 0, synchronisiert: l.geholt };
  };

  // Fällt das Lager weg, löschen die Module ihre Lagerdaten
  const setzeLager = (lager: typeof LAGER | null) => {
    s.lager = lager;
    if (!lager && cevi) personen.lagerSpeichern(null);
    if (!lager) for (const m of module) m.lagerWeg?.();
  };
  // Liest den Sensor und verbraucht den Finger; null, wenn keiner aufliegt. Der Sensor kennt nur erfasste
  // Finger: Ohne Abdruck ist auch eine bekannte Person nicht erkannt.
  const fingerLesen = () => {
    if (!fingerLiegt()) return null;
    const p = personen.finden(finger!.person);
    finger = null;
    return { person: p?.finger ? p : undefined };
  };

  // Was noch keine echten Daten hat; in der Simulation nichts. Angebunden sind: Wikipedia/Cevi-Wiki (Kiwix), KI (OUTPOST_OLLAMA), Kacheln (Kartendatei)
  const offenBerechnen = () =>
    cevi
      ? Object.keys(OFFEN).filter(
          (k) => !((k === "wissenKiwix" && kiwix) || (k === "ki" && process.env.OUTPOST_OLLAMA) || (k === "karten" && kartendatei())),
        )
      : [];

  const kern = {
    module,
    personen,
    ich,
    cevi,
    offen: offenBerechnen(),
    kiwix,
    auffrischen,
    // Module tragen hier ein, wie sie eine vom Server neu geschriebene Datei neu öffnen («karte», «medikamente»)
    neuGeladen: {} as Record<string, () => void>,
    nachgeladen(id: string) {
      kern.offen = offenBerechnen();
      kern.neuGeladen[id]?.();
    },
    // Der echte Fingerabdrucksensor, solange er verbunden ist
    sensor: null as Sensor | null,
    setzeLager,
    fingerLesen,
    ecamp,
    rueckgabe,
    zugriffe,
    protokollieren(person: string, blatt: string, art: "Blatt" | "Auszug") {
      zugriffe.push({ zeit: new Date().toISOString(), person, blatt, art });
    },
    status: () => ({
      netz: netz(),
      tastatur: s.tastatur,
      schwarzNach: s.schwarzNach,
      verschiebenNach: s.verschiebenNach,
      eingeschaltet: s.eingeschaltet,
      lager: lagerJetzt(),
      offen: kern.offen,
      ereignis: s.ereignis,
      finger: fingerLiegt(),
      sensor: beruehrung && Date.now() < beruehrung.bis ? beruehrung.art : null,
    }),
    // Finger auf dem echten Sensor: lesen und das Ergebnis melden
    async beruehrt() {
      if (!kern.sensor) return;
      beruehrung = { art: "liest", bis: Date.now() + 8000 };
      // performance.now: Die Uhr des Koffers springt, sobald er im Netz die Zeit abgleicht
      const von = performance.now();
      const person = await kern.sensor.erkennen();
      // Ohne Namen: nur, was herauskam und wie lange es dauerte
      const ergebnis = !person ? "ohne Ergebnis" : person === "unbekannt" ? "unbekannt" : "erkannt";
      console.log(`Sensor: ${ergebnis} nach ${Math.round(performance.now() - von)} ms`);
      beruehrung = person ? null : { art: "zu_kurz", bis: Date.now() + ZU_KURZ_MS };
      if (person) kern.ausfuehren({ art: "finger", person });
    },
    // Für das Simulationsfenster; die Sitzungskennung verlässt den Server nur als Cookie
    alles: () => ({
      ...s,
      netz: netz(),
      finger: fingerLiegt(),
      angemeldet: gueltig()?.person ?? null,
      module: module
        .filter((m) => m.knoepfe)
        .map((m) => ({ name: m.name, knoepfe: Object.keys(m.knoepfe!), stand: m.stand?.() ?? "" })),
      personen: personen.alle().map((p) => ({ id: p.id, name: p.ceviName ?? p.name, funktion: ich(p.id)?.funktion ?? "" })),
    }),
    fehlerAn: () => s.fehler,
    person: (kennung?: string) => (gueltig() && sitzung!.kennung === kennung ? ich(sitzung!.person) : null),
    // Nur nach verlangt() aufrufen: gilt für die laufende Sitzung
    aktiv() {
      if (sitzung) sitzung.zuletzt = Date.now();
    },
    // LED der Sync-Taste: Läuft etwas, zählt das zuerst; ein geladenes Lager sperrt die Taste
    led(): Led {
      if (!s.eingeschaltet) return "aus";
      const gemeldet = module.map((m) => m.led?.());
      if (gemeldet.includes("laeuft")) return "laeuft";
      if (gemeldet.includes("fehler")) return "fehler";
      return lagerJetzt() ? "gesperrt" : "bereit";
    },
    abmelden() {
      sitzung = null;
      void kern.sensor?.abbrechen();
    },
    netzStand: () => ({ netz: netz(), ssid: router ? router.ssid() : s.ssid }),
    router,
    setzeWlan(ssid: string) {
      s.ssid = ssid;
    },

    // Liest den Sensor. Wer es ist, bestimmt allein der aufgelegte Finger, nie der Aufrufer.
    anmelden() {
      const gelesen = fingerLesen();
      if (!gelesen) return { art: "kein_finger" } as const;
      sitzung = null;
      const p = gelesen.person;
      if (!p) return { art: "nicht_erkannt" } as const;
      const person = ich(p.id);
      if (!person) {
        const name = p.ceviName ?? p.name;
        const meldung = s.lager
          ? `${name}, du hast im ${s.lager.name} keinen Zugang zum Koffer.`
          : `${name}, ohne geladenes Lager können sich nur Entwickler anmelden.`;
        return { art: "kein_zugang", meldung } as const;
      }
      sitzung = { kennung: randomUUID(), person: p.id, zuletzt: Date.now() };
      for (const m of module) m.angemeldet?.();
      return { art: "ok", kennung: sitzung.kennung, person } as const;
    },

    herunterfahren() {
      for (const m of module) m.heruntergefahren?.();
      s.eingeschaltet = false;
      sitzung = null;
      void kern.sensor?.abbrechen();
      finger = null;
    },
    ausfuehren(a: z.infer<typeof aktion>) {
      if (a.art === "netz") {
        s.kabel = a.netz === "kabel";
        if (a.netz === "keins") s.ssid = null;
        if (a.netz === "wlan") s.ssid ??= WLANS[0].ssid;
      }
      if (a.art === "tastatur") s.tastatur = a.an;
      if (a.art === "zeiten") {
        s.abmeldenNach = a.abmelden;
        s.schwarzNach = a.schwarz;
      }
      if (a.art === "fehler") s.fehler = a.an;
      if (a.art === "strom") s.eingeschaltet = true;
      if (a.art === "lager") {
        setzeLager(a.geladen ? LAGER : null);
        sitzung = null;
      }
      if (a.art === "modul") {
        const knoepfe = module.find((m) => m.name === a.modul)?.knoepfe;
        if (knoepfe && Object.hasOwn(knoepfe, a.knopf)) knoepfe[a.knopf]();
      }
      // Ohne Strom reagieren Sensor und Taste nicht
      if (!s.eingeschaltet) return;
      if (a.art === "sync") {
        s.ereignis = { nr: (s.ereignis?.nr ?? 0) + 1, art: "sync" };
        // Lager holen läuft ohne Anmeldung; niemand bleibt dabei angemeldet
        sitzung = null;
        void kern.sensor?.abbrechen();
        for (const m of module) m.sync?.();
        abgleich?.();
      }
      if (a.art === "finger") finger = { person: a.person, bis: Date.now() + FINGER_MS };
    },
  };
  module.push(...Object.entries(cevi ? { ...MODULE, "lager-holen": lagerHolenEcht } : MODULE).map(([name, bauen]) => ({ name, ...bauen(kern) })));
  return kern;
}
