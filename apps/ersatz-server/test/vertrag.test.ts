// Hält openapi.yaml und Server gleich: jede Route der Datei wird bedient, jede Antwort passt zu ihrem Schema,
// und der Server hat keine /api-Route, die in der Datei fehlt.
import { readdirSync, readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { app } from "../src/app.ts";
import { MITGLIEDER, PERSONEN } from "../src/beispiellager.ts";
import { RECHTE, rechteVon } from "../src/rechte.ts";
import { simulation } from "../src/simulation.ts";
import { anmelden, JSON_KOPF } from "./helfer.ts";
import type { Faelle } from "./vertrag/faelle.ts";

const wurzel = new URL("../../../", import.meta.url);
const yaml = (pfad: string) => parse(readFileSync(new URL(pfad, wurzel), "utf8"));

// openapi.yaml und die Teile der Module; doppelte Namen wären ein stilles Überschreiben
const vertrag = yaml("openapi.yaml");
const doppelt: string[] = [];
for (const datei of readdirSync(new URL("openapi/", wurzel))) {
  const teil = yaml(`openapi/${datei}`);
  for (const [ziel, neu] of [[vertrag.paths, teil.paths], [vertrag.components.schemas, teil.components?.schemas]]) {
    for (const name of Object.keys(neu ?? {})) if (name in ziel) doppelt.push(`${datei}: ${name}`);
    Object.assign(ziel, neu);
  }
}
const FAELLE: Faelle = {};
for (const datei of readdirSync(new URL("vertrag/", import.meta.url))) {
  Object.assign(FAELLE, (await import(`./vertrag/${datei.replace(/\.ts$/, "")}.ts`)).default);
}

const ajv = new Ajv2020({ strict: false });
ajv.addSchema(vertrag, "vertrag");

type Operation = {
  "x-recht"?: string;
  // Ohne «content» oder mit anderem Typ (Kacheln, Antwortstrom) zählt nur Status und Typ
  responses: Record<string, { content?: Record<string, { schema?: { $ref: string } }> }>;
};
const routen = Object.entries(vertrag.paths as Record<string, Record<string, Operation>>).flatMap(([pfad, methoden]) =>
  Object.entries(methoden).map(([methode, op]) => ({ methode: methode.toUpperCase(), pfad, op })),
);

async function pruefen(a: ReturnType<typeof app>, methode: string, pfad: string, op: Operation, cookie = "") {
  const fall = FAELLE[`${methode} ${pfad}`];
  const antwort = await a.request(fall?.pfad ?? pfad, {
    method: methode,
    headers: { ...JSON_KOPF, Cookie: cookie },
    body: JSON.stringify(fall?.body),
  });
  const beschrieben = op.responses[antwort.status];
  expect(beschrieben, `Status ${antwort.status} steht nicht im Vertrag`).toBeDefined();
  const [typ, inhalt] = Object.entries(beschrieben.content ?? {})[0] ?? [];
  if (typ) expect(antwort.headers.get("Content-Type")).toContain(typ.replace("*", ""));
  if (typ === "application/json") {
    const gueltig = ajv.validate(`vertrag${inhalt.schema!.$ref}`, await antwort.json());
    expect(gueltig, ajv.errorsText()).toBe(true);
  }
  return antwort.status;
}

describe("Vertrag", () => {
  it("hat jede Route, jedes Schema und jeden Fall nur einmal und keinen Fall ohne Route", () => {
    expect(doppelt).toEqual([]);
    const bekannt = routen.map((r) => `${r.methode} ${r.pfad}`);
    expect(Object.keys(FAELLE).filter((k) => !bekannt.includes(k))).toEqual([]);
  });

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
        const fall = FAELLE[`${methode} ${pfad}`];
        await fall?.vorher?.(sim, a, cookie);
        const erhalten = await pruefen(a, methode, pfad, op, cookie);
        if (recht !== "offen" && !rechteVon(p.entwickler, geladen ? MITGLIEDER.get(p.id) : undefined).some((r) => r === recht)) expect(erhalten, p.id).toBe(403);
        else if (!geladen && fall?.ohneLager) expect(erhalten, p.id).toBe(fall.ohneLager);
        else expect(erhalten, p.id).toBeLessThan(300);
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
      // Hono schreibt «:id», der Vertrag «{id}»
      .map((r) => `${r.method} ${r.path.replace(/:(\w+)(\{[^/]+\})?/g, "{$1}")}`);
    expect(new Set(bedient)).toEqual(new Set(routen.map((r) => `${r.methode} ${r.pfad}`)));
  });
});
