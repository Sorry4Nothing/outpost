// Baut dist/outpost-paket.tar.gz: Laufzeitdateien, Produktions-Abhängigkeiten und die Installationsskripte.
// Aufruf: npm run paket. Das Paket enthält nur JavaScript und läuft darum auf jedem System, auch von Windows aus gebaut.
import { execFileSync, execSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const wurzel = fileURLToPath(new URL("..", import.meta.url));
const lager = mkdtempSync(join(tmpdir(), "outpost-paket-"));
const paket = join(lager, "outpost-paket");
const app = join(paket, "app");
const kopieren = (von, nach, filter) => cpSync(join(wurzel, von), nach, { recursive: true, filter });

try {
  for (const datei of ["package.json", "package-lock.json", "apps/ersatz-server/package.json"]) {
    kopieren(datei, join(app, datei));
  }
  execSync("npm ci --omit=dev --ignore-scripts --no-audit --no-fund", { cwd: app, stdio: "inherit" });
  // Verweis auf den Arbeitsbereich und Startskripte: zur Laufzeit unnötig und je nach System anders
  for (const weg of ["@outpost", ".bin"]) rmSync(join(app, "node_modules", weg), { recursive: true, force: true });
  const gebaut = readdirSync(join(app, "node_modules"), { recursive: true }).filter((d) => d.endsWith(".node"));
  if (gebaut.length) throw new Error(`Abhängigkeit mit Maschinencode, Paket wäre nicht übertragbar: ${gebaut[0]}`);

  kopieren("apps/ui", join(app, "apps/ui"), (d) => !/[\\/]ui[\\/]test$/.test(d));
  for (const ordner of ["src", "sim"]) kopieren(`apps/ersatz-server/${ordner}`, join(app, "apps/ersatz-server", ordner));
  for (const datei of readdirSync(join(wurzel, "deploy"))) {
    if (/\.(sh|service|json|conf|html)$/.test(datei)) kopieren(`deploy/${datei}`, join(paket, datei));
  }
  kopieren("deploy/plymouth", join(paket, "plymouth"), (d) => !d.endsWith(".test.js"));
  kopieren("deploy/pico", join(paket, "pico"));

  const ziel = join(wurzel, "dist");
  mkdirSync(ziel, { recursive: true });
  // Relativer Name, sonst liest GNU tar «C:» als fremden Rechner
  execFileSync("tar", ["-czf", "outpost-paket.tar.gz", "-C", lager, "outpost-paket"], { cwd: ziel, stdio: "inherit" });
  console.log(`Fertig: ${join(ziel, "outpost-paket.tar.gz")}`);
} finally {
  rmSync(lager, { recursive: true, force: true });
}
