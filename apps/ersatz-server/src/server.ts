import { serve } from "@hono/node-server";
import { app } from "./app.ts";

const port = Number(process.env.PORT ?? 8080);

// Nur 127.0.0.1: Die Simulation hat keine Anmeldung und darf nicht im Netz stehen
serve({ fetch: app().fetch, port, hostname: "127.0.0.1" }, () => {
  console.log(`Oberfläche: http://127.0.0.1:${port}/  Simulation: http://127.0.0.1:${port}/sim`);
});
