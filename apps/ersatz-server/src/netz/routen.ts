// WLAN verbinden. Alle Routen sind offen: Der Knopf steht auf dem Sperrbildschirm.
import { z } from "zod";
import type { ModulBauen } from "../modul.ts";
import { WLAN_PASSWORT, WLANS } from "./daten.ts";

// Was die Oberfläche zum Verbinden schickt; WPA-Passwörter haben 8 bis 63 Zeichen
const zugang = z.strictObject({
  ssid: z.string().min(1).max(32),
  passwort: z.string().min(8).max(63).optional(),
});

export const netz: ModulBauen = (sim) => ({
  routen(a) {
    a.get("/api/netz", (c) => c.json(sim.netzStand()));
    a.get("/api/netz/wlans", (c) => c.json({ wlans: WLANS }));
    a.post("/api/netz/verbinden", async (c) => {
      const eingabe = zugang.safeParse(await c.req.json().catch(() => null));
      if (!eingabe.success) return c.json({ code: "EINGABE", meldung: "Ungültige Eingabe" }, 400);
      const { ssid, passwort } = eingabe.data;
      const wlan = WLANS.find((w) => w.ssid === ssid);
      if (!wlan) return c.json({ code: "UNBEKANNT", meldung: "Dieses WLAN ist nicht mehr da" }, 404);
      if (wlan.gesichert && passwort !== WLAN_PASSWORT) {
        return c.json({ code: "PASSWORT_FALSCH", meldung: "Das Passwort stimmt nicht" }, 422);
      }
      sim.setzeWlan(ssid);
      return c.json(sim.netzStand());
    });
  },
});
