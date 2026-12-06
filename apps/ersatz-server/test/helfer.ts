import type { app } from "../src/app.ts";
import type { simulation } from "../src/simulation.ts";

export const JSON_KOPF = { "Content-Type": "application/json" };

// Finger auflegen und anmelden; gibt das Cookie der Sitzung zurück («» ohne Anmeldung)
export async function anmelden(a: ReturnType<typeof app>, sim: ReturnType<typeof simulation>, person: string) {
  sim.ausfuehren({ art: "finger", person });
  const antwort = await a.request("/api/koffer/finger", { method: "POST", headers: JSON_KOPF });
  return antwort.headers.get("Set-Cookie")?.split(";")[0] ?? "";
}
