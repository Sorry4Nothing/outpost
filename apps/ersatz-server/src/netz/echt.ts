// Womit der Koffer am Netz ist, direkt von seinen Anschlüssen (Linux)
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function netzArt(basis = "/sys/class/net"): "kabel" | "wlan" | "keins" {
  let namen: string[];
  try {
    namen = readdirSync(basis);
  } catch {
    return "keins";
  }
  const verbunden = namen.filter((name) => {
    // Ohne «device» ist es kein echter Anschluss (lo, virtuelle Brücken)
    if (!existsSync(join(basis, name, "device"))) return false;
    try {
      return readFileSync(join(basis, name, "carrier"), "utf8").trim() === "1";
    } catch {
      // Abgeschaltete Anschlüsse lassen sich nicht lesen
      return false;
    }
  });
  // Ein Kabel geht dem WLAN vor
  if (verbunden.some((name) => !existsSync(join(basis, name, "wireless")))) return "kabel";
  return verbunden.length ? "wlan" : "keins";
}
