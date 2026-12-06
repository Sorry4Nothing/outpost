// Hält openapi.yaml und Server gleich: jede Route der Datei wird bedient, jede Antwort passt zu ihrem Schema,
// und der Server hat keine /api-Route, die in der Datei fehlt.
import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { app } from "../src/app.ts";
import { PERSONEN } from "../src/beispiellager.ts";
import { RECHTE, rechteVon } from "../src/rechte.ts";
import { simulation } from "../src/simulation.ts";
import { anmelden, JSON_KOPF } from "./helfer.ts";

const vertrag = parse(readFileSync(new URL("../../../openapi.yaml", import.meta.url), "utf8"));
const ajv = new Ajv2020({ strict: false });
ajv.addSchema(vertrag, "vertrag");

type Operation = {
  "x-recht"?: string;
  responses: Record<string, { content: Record<string, { schema: { $ref: string } }> }>;
};
const routen = Object.entries(vertrag.paths as Record<string, Record<string, Operation>>).flatMap(([pfad, methoden]) =>
  Object.entries(methoden).map(([methode, op]) => ({ methode: methode.toUpperCase(), pfad, op })),
);

async function pruefen(a: ReturnType<typeof app>, methode: string, pfad: string, op: Operation, cookie = "") {
  const antwort = await a.request(pfad, { method: methode, headers: { ...JSON_KOPF, Cookie: cookie } });
  const beschrieben = op.responses[antwort.status];
  expect(beschrieben, `Status ${antwort.status} steht nicht im Vertrag`).toBeDefined();
  const ref = beschrieben.content["application/json"].schema.$ref;
  const gueltig = ajv.validate(`vertrag${ref}`, await antwort.json());
  expect(gueltig, ajv.errorsText()).toBe(true);
  return antwort.status;
}

// Was vor einem erfolgreichen Aufruf passiert sein muss
const VORHER: Record<string, (sim: ReturnType<typeof simulation>) => void> = {
  "POST /api/koffer/finger": (sim) => sim.ausfuehren({ art: "finger", person: "dachs" }),
};

describe("Vertrag", () => {
  it("kennt dieselben Rechte wie der Server", () => {
    expect(vertrag.components.schemas.Recht.enum).toEqual(RECHTE);
  });

  it.each(routen)("$methode $pfad", async ({ methode, pfad, op }) => {
    const recht = op["x-recht"];
    expect(["offen", ...RECHTE]).toContain(recht);

    // Ohne Anmeldung: geschützte Routen verweigern mit 401, offene nicht
    const status = await pruefen(app(), methode, pfad, op);
    expect(status === 401).toBe(recht !== "offen");

    // Jede Person, mit und ohne Lager: ohne das Recht 403, mit dem Recht Erfolg
    for (const geladen of [true, false]) {
      for (const p of PERSONEN) {
        const sim = simulation();
        sim.ausfuehren({ art: "lager", geladen });
        const a = app(sim);
        const cookie = await anmelden(a, sim, p.id);
        if (!cookie) continue;
        VORHER[`${methode} ${pfad}`]?.(sim);
        const erhalten = await pruefen(a, methode, pfad, op, cookie);
        if (recht === "offen" || rechteVon(p, geladen).some((r) => r === recht)) expect(erhalten, p.id).toBeLessThan(300);
        else expect(erhalten, p.id).toBe(403);
      }
    }
  });

  it.each([["unbekannt", 401], ["biber", 403]])("POST /api/koffer/finger mit %s", async (person, status) => {
    const sim = simulation();
    sim.ausfuehren({ art: "finger", person });
    const route = routen.find((r) => r.pfad === "/api/koffer/finger")!;
    expect(await pruefen(app(sim), route.methode, route.pfad, route.op)).toBe(status);
  });

  it("kennt jede /api-Route des Servers", () => {
    const bedient = app()
      .routes.filter((r) => r.method !== "ALL" && r.path.startsWith("/api/"))
      .map((r) => `${r.method} ${r.path}`);
    expect(new Set(bedient)).toEqual(new Set(routen.map((r) => `${r.methode} ${r.pfad}`)));
  });
});
