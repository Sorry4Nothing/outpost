// Ersatz-Server: die API aus openapi.yaml, die Simulation unter /sim und die statische Oberfläche
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, setCookie } from "hono/cookie";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { OFFEN } from "./anbindung.ts";
import { SITZUNG, verlangt } from "./rechte.ts";
import { aktion, simulation } from "./simulation.ts";

const UI = fileURLToPath(new URL("../../ui", import.meta.url));
const SERVER = fileURLToPath(new URL("..", import.meta.url));

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join("; ");

const fehler = (code: string, meldung: string) => ({ code, meldung });

// «mitSimulation» ist aus, sobald echte Personen auf dem Koffer liegen: Sonst meldet ein Tastendruck jede an
export function app(sim = simulation(), mitSimulation = true) {
  const a = new Hono();

  a.onError((e, c) => {
    // csrf() und bodyLimit() bringen ihre Antwort mit
    if (e instanceof HTTPException) return e.getResponse();
    console.error(e);
    return c.json(fehler("INTERN", "Interner Fehler"), 500);
  });

  a.use(async (c, next) => {
    // Nur der Koffer selbst: schützt gegen DNS-Rebinding aus fremden Seiten
    if (!["localhost", "127.0.0.1"].includes(new URL(c.req.url).hostname)) {
      return c.json(fehler("HOST", "Unbekannter Host"), 403);
    }
    await next();
    c.header("Content-Security-Policy", CSP);
    c.header("X-Content-Type-Options", "nosniff");
    // Symbole und Schriften bleiben im Speicher: Mit «no-store» lädt Chromium die Symbole bei jedem
    // Seitenwechsel neu und zeigt sie erst nach dem Text. Alles mit Daten wird nie gespeichert.
    c.header("Cache-Control", /^\/(symbole\.svg|schrift\/)/.test(c.req.path) ? "max-age=86400" : "no-store");
  });
  a.use(csrf());
  a.use(bodyLimit({ maxSize: 16 * 1024 }));

  a.use("/api/*", async (c, next) => {
    if (sim.fehlerAn()) return c.json(fehler("SIM_FEHLER", "Simulierter Fehler"), 500);
    await next();
  });

  // Echtbetrieb: Wo es noch keine echten Daten gibt, antwortet der Server nie mit erfundenen
  a.use("/api/*", async (c, next) => {
    if (sim.offen.some((bereich) => OFFEN[bereich].test(c.req.path))) {
      return c.json(fehler("NICHT_ANGEBUNDEN", "Noch nicht angebunden"), 501);
    }
    await next();
  });

  a.get("/api/koffer/status", (c) => c.json(sim.status()));
  a.get("/api/koffer/ich", verlangt(sim, "koffer.zugang"), (c) => c.json(c.var.person));
  // Steht für den Sensor: Der Body zählt nicht, angemeldet wird nur, wessen Finger aufliegt
  a.post("/api/koffer/finger", (c) => {
    const r = sim.anmelden();
    if (r.art === "kein_finger") return c.json(fehler("KEIN_FINGER", "Kein Finger auf dem Sensor"), 409);
    if (r.art === "nicht_erkannt") return c.json(fehler("NICHT_ERKANNT", "Fingerabdruck nicht erkannt"), 401);
    if (r.art === "kein_zugang") return c.json(fehler("KEIN_ZUGANG", r.meldung), 403);
    // Ohne «Secure»: Der Koffer spricht HTTP und nur über 127.0.0.1
    setCookie(c, SITZUNG, r.kennung, { httpOnly: true, sameSite: "Strict", path: "/" });
    return c.json(r.person);
  });
  a.post("/api/koffer/abmelden", verlangt(sim, "koffer.zugang"), (c) => {
    sim.abmelden();
    deleteCookie(c, SITZUNG, { path: "/" });
    return c.json({ angenommen: true });
  });
  // Nur dieser Aufruf zählt als Eingabe; das Abfragen jede Sekunde hält keine Sitzung offen
  a.post("/api/koffer/aktiv", verlangt(sim, "koffer.zugang"), (c) => {
    sim.aktiv();
    return c.json({ angenommen: true });
  });
  // Ersatz für die Sync-Taste, bis sie eingebaut ist; nur für Entwickler
  a.post("/api/lager-holen/taste", verlangt(sim, "entwickler"), (c) => {
    sim.ausfuehren({ art: "sync" });
    return c.json({ angenommen: true });
  });
  a.post("/api/system/herunterfahren", (c) => {
    sim.herunterfahren();
    return c.json({ angenommen: true }, 202);
  });

  for (const m of sim.module) m.routen(a);

  if (mitSimulation) {
    a.get("/sim/api", (c) => c.json(sim.alles()));
    a.post("/sim/api", async (c) => {
      const eingabe = aktion.safeParse(await c.req.json().catch(() => null));
      if (!eingabe.success) return c.json(fehler("EINGABE", "Unbekannte Aktion"), 400);
      sim.ausfuehren(eingabe.data);
      return c.json(sim.alles());
    });
    a.use("/sim", serveStatic({ root: SERVER }));
    a.use("/sim/*", serveStatic({ root: SERVER }));

    // Die Tastenkürzel der Simulation hängt nur der Ersatz-Server an; in apps/ui steht davon nichts
    a.on("GET", ["/", "/index.html"], async (c) => {
      const seite = await readFile(`${UI}/index.html`, "utf8");
      return c.html(seite.replace("</head>", '<script type="module" src="/sim/tasten.js"></script>\n</head>'));
    });
  }
  a.use("*", serveStatic({ root: UI }));

  return a;
}
