// WLAN verbinden. Alle Routen sind offen: Der Knopf steht auf dem Sperrbildschirm.
import { z } from "zod";
import type { ModulBauen } from "../modul.ts";
import { WLAN_PASSWORT, WLANS } from "./daten.ts";

// Was die Oberfläche zum Verbinden schickt; WPA-Passwörter haben 8 bis 63 Zeichen
const zugang = z.strictObject({
  ssid: z.string().min(1).max(32),
  passwort: z.string().min(8).max(63).optional(),
});

const FALSCH = { code: "PASSWORT_FALSCH", meldung: "Das Passwort stimmt nicht" };
// Ins Journal, was am Router schiefging; die Oberfläche sagt nur, dass es nicht geklappt hat
const ohneRouter = (e: Error) => {
  console.error(`Router: ${e.message}`);
  return { code: "ROUTER", meldung: "Der Router antwortet nicht" };
};

export const netz: ModulBauen = (sim) => ({
  routen(a) {
    a.get("/api/netz", async (c) => {
      await sim.router?.nachsehen();
      return c.json(sim.netzStand());
    });
    a.get("/api/netz/wlans", async (c) => {
      if (!sim.router) return c.json({ wlans: WLANS });
      try {
        return c.json({ wlans: await sim.router.wlans() });
      } catch (e) {
        return c.json(ohneRouter(e as Error), 502);
      }
    });
    a.post("/api/netz/verbinden", async (c) => {
      const eingabe = zugang.safeParse(await c.req.json().catch(() => null));
      if (!eingabe.success) return c.json({ code: "EINGABE", meldung: "Ungültige Eingabe" }, 400);
      const { ssid, passwort } = eingabe.data;
      if (sim.router) {
        try {
          // Der Router sagt nicht sicher, woran es lag; meist ist es das Passwort
          if ((await sim.router.verbinden(ssid, passwort)) !== "ok") return c.json(FALSCH, 422);
          return c.json(sim.netzStand());
        } catch (e) {
          return c.json(ohneRouter(e as Error), 502);
        }
      }
      const wlan = WLANS.find((w) => w.ssid === ssid);
      if (!wlan) return c.json({ code: "UNBEKANNT", meldung: "Dieses WLAN ist nicht mehr da" }, 404);
      if (wlan.gesichert && passwort !== WLAN_PASSWORT) {
        return c.json(FALSCH, 422);
      }
      sim.setzeWlan(ssid);
      return c.json(sim.netzStand());
    });
  },
});
