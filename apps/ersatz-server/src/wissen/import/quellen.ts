// Liest die grossen XML-Dateien von Swissmedic (AIPS, OGD) als Datenstrom: aus einer Zip-Datei, einem Ordner oder einer Datei.
// Keine Abhängigkeit: Zip lesen geht mit node:zlib, XML-Datensätze mit indexOf.
import { closeSync, createReadStream, fstatSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import type { Readable } from "node:stream";
import { createInflateRaw } from "node:zlib";

const ENTITAETEN: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

// Nur die fünf XML-Entitäten und Zahlen; alles andere bleibt stehen, wie es ist
export const entitaeten = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (ganz, n: string) => {
    if (n[0] !== "#") return ENTITAETEN[n] ?? ganz;
    const code = n[1].toLowerCase() === "x" ? parseInt(n.slice(2), 16) : Number(n.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ganz;
  });

// Inhalt des ersten <name>…</name>, ohne Tags; null, wenn es fehlt oder leer ist
export function feld(xml: string, name: string): string | null {
  const m = new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml);
  const wert = m && entitaeten(m[1]).trim();
  return wert || null;
}

// Jeder Datensatz <tag>…</tag> als Text, ohne den Datei im Ganzen zu laden
export async function* datensaetze(strom: AsyncIterable<string>, tag: string): AsyncGenerator<string> {
  const auf = `<${tag}>`;
  const zu = `</${tag}>`;
  let puffer = "";
  for await (const stueck of strom) {
    puffer += stueck;
    for (;;) {
      const von = puffer.indexOf(auf);
      if (von < 0) {
        // Der Anfang des Tags kann am Ende des Stücks abgeschnitten sein
        puffer = puffer.slice(Math.max(0, puffer.length - auf.length));
        break;
      }
      const bis = puffer.indexOf(zu, von);
      if (bis < 0) {
        puffer = puffer.slice(von);
        break;
      }
      yield puffer.slice(von + auf.length, bis);
      puffer = puffer.slice(bis + zu.length);
    }
  }
}

// Ein Eintrag einer Zip-Datei, aufgeschnürt als Text-Strom. Kein ZIP64: Die Dateien sind kleiner als 4 GB.
function zipEintrag(pfad: string, passt: (name: string) => boolean): Readable {
  const fd = openSync(pfad, "r");
  try {
    const gesamt = fstatSync(fd).size;
    const ende = Buffer.alloc(Math.min(gesamt, 65_557));
    readSync(fd, ende, 0, ende.length, gesamt - ende.length);
    const eocd = ende.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (eocd < 0) throw new Error(`${pfad} ist keine Zip-Datei`);
    const anzahl = ende.readUInt16LE(eocd + 10);
    const verzeichnis = Buffer.alloc(ende.readUInt32LE(eocd + 12));
    readSync(fd, verzeichnis, 0, verzeichnis.length, ende.readUInt32LE(eocd + 16));
    let p = 0;
    for (let i = 0; i < anzahl; i++) {
      if (verzeichnis.readUInt32LE(p) !== 0x02014b50) break;
      const methode = verzeichnis.readUInt16LE(p + 10);
      const gepackt = verzeichnis.readUInt32LE(p + 20);
      const laenge = verzeichnis.readUInt16LE(p + 28);
      const rest = verzeichnis.readUInt16LE(p + 30) + verzeichnis.readUInt16LE(p + 32);
      const kopf = verzeichnis.readUInt32LE(p + 42);
      const name = verzeichnis.toString("utf8", p + 46, p + 46 + laenge);
      p += 46 + laenge + rest;
      if (!passt(basename(name))) continue;
      if (gepackt === 0xffffffff || kopf === 0xffffffff) throw new Error("Zip64 wird nicht gelesen");
      const lokal = Buffer.alloc(30);
      readSync(fd, lokal, 0, 30, kopf);
      const start = kopf + 30 + lokal.readUInt16LE(26) + lokal.readUInt16LE(28);
      const roh = createReadStream(pfad, { start, end: start + gepackt - 1 });
      if (methode !== 0 && methode !== 8) throw new Error(`Zip-Verfahren ${methode} wird nicht gelesen`);
      const aus = methode === 8 ? roh.pipe(createInflateRaw()) : roh;
      roh.on("error", (e) => aus.destroy(e));
      return aus.setEncoding("utf8");
    }
  } finally {
    closeSync(fd);
  }
  throw new Error(`In ${pfad} fehlt die gesuchte Datei`);
}

// «pfad» ist eine Zip-Datei, ein Ordner mit den Dateien oder (bei einer einzelnen Datei) die Datei selbst.
// «name»: Dateiname ohne Beachtung der Gross-/Kleinschreibung.
export function oeffnen(pfad: string, name: string): Readable {
  const gleich = (n: string) => n.toLowerCase() === name.toLowerCase();
  if (statSync(pfad).isDirectory()) {
    const datei = readdirSync(pfad).find(gleich);
    if (!datei) throw new Error(`In ${pfad} fehlt ${name}`);
    return createReadStream(join(pfad, datei), "utf8");
  }
  return /\.zip$/i.test(pfad) ? zipEintrag(pfad, gleich) : createReadStream(pfad, "utf8");
}

// Die AIPS-Zip enthält eine XML-Datei, deren Name das Datum trägt
export function aipsOeffnen(pfad: string): Readable {
  return /\.zip$/i.test(pfad) ? zipEintrag(pfad, (n) => /\.xml$/i.test(n)) : createReadStream(pfad, "utf8");
}
