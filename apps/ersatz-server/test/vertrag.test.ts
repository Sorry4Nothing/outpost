// Hält openapi.yaml und Server gleich: jede Route der Datei wird bedient, jede Antwort passt zu ihrem Schema,
// und der Server hat keine /api-Route, die in der Datei fehlt.
import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { app } from "../src/app.ts";
import { simulation } from "../src/simulation.ts";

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

async function pruefen(a: ReturnType<typeof app>, methode: string, pfad: string, op: Operation) {
  const antwort = await a.request(pfad, { method: methode, headers: { "Content-Type": "application/json" } });
  const beschrieben = op.responses[antwort.status];
  expect(beschrieben, `Status ${antwort.status} steht nicht im Vertrag`).toBeDefined();
  const ref = beschrieben.content["application/json"].schema.$ref;
  const gueltig = ajv.validate(`vertrag${ref}`, await antwort.json());
  expect(gueltig, ajv.errorsText()).toBe(true);
  return antwort.status;
}

describe("Vertrag", () => {
  it.each(routen)("$methode $pfad", async ({ methode, pfad, op }) => {
    expect(["offen", "angemeldet"]).toContain(op["x-recht"]);

    // Ohne Anmeldung: «angemeldet» verweigert, «offen» antwortet
    const status = await pruefen(app(), methode, pfad, op);
    expect(status === 401).toBe(op["x-recht"] === "angemeldet");

    // Angemeldet, mit und ohne Lager
    for (const geladen of [true, false]) {
      const sim = simulation();
      sim.ausfuehren({ art: "lager", geladen });
      sim.ausfuehren({ art: "finger", person: "dachs" });
      expect(await pruefen(app(sim), methode, pfad, op)).toBeLessThan(300);
    }
  });

  it("kennt jede /api-Route des Servers", () => {
    const bedient = app()
      .routes.filter((r) => r.method !== "ALL" && r.path.startsWith("/api/"))
      .map((r) => `${r.method} ${r.path}`);
    expect(new Set(bedient)).toEqual(new Set(routen.map((r) => `${r.methode} ${r.pfad}`)));
  });
});
