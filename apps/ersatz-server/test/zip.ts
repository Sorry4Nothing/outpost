import { crc32, deflateRawSync } from "node:zlib";

// Zip mit einer Datei je Name, damit auch dieser Weg geprüft ist
export function zip(dateien: Record<string, string>) {
  const lokal: Buffer[] = [];
  const verzeichnis: Buffer[] = [];
  let versatz = 0;
  for (const [name, inhalt] of Object.entries(dateien)) {
    const roh = Buffer.from(inhalt);
    const gepackt = deflateRawSync(roh);
    const n = Buffer.from(name);
    const kopf = Buffer.alloc(30);
    kopf.writeUInt32LE(0x04034b50, 0);
    kopf.writeUInt16LE(8, 8);
    kopf.writeUInt32LE(crc32(roh), 14);
    kopf.writeUInt32LE(gepackt.length, 18);
    kopf.writeUInt32LE(roh.length, 22);
    kopf.writeUInt16LE(n.length, 26);
    const eintrag = Buffer.alloc(46);
    eintrag.writeUInt32LE(0x02014b50, 0);
    eintrag.writeUInt16LE(8, 10);
    eintrag.writeUInt32LE(crc32(roh), 16);
    eintrag.writeUInt32LE(gepackt.length, 20);
    eintrag.writeUInt32LE(roh.length, 24);
    eintrag.writeUInt16LE(n.length, 28);
    eintrag.writeUInt32LE(versatz, 42);
    lokal.push(kopf, n, gepackt);
    verzeichnis.push(eintrag, n);
    versatz += 30 + n.length + gepackt.length;
  }
  const dir = Buffer.concat(verzeichnis);
  const ende = Buffer.alloc(22);
  ende.writeUInt32LE(0x06054b50, 0);
  ende.writeUInt16LE(Object.keys(dateien).length, 10);
  ende.writeUInt32LE(dir.length, 12);
  ende.writeUInt32LE(versatz, 16);
  return Buffer.concat([...lokal, dir, ende]);
}
