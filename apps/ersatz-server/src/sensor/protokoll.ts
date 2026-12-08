// Protokoll des Waveshare-Sensors: F5 Befehl P1 P2 P3 00 Prüfsumme F5. Längere Daten folgen als zweites Paket
// F5 Daten Prüfsumme F5, ihre Länge steht im ersten.

export const BEFEHL = {
  erfassen1: 0x01,
  erfassen2: 0x02,
  erfassen3: 0x03,
  loeschen: 0x04,
  alleLoeschen: 0x05,
  anzahl: 0x09,
  erkennen: 0x0c,
  vorlageHolen: 0x31,
  vorlageSetzen: 0x41,
} as const;

export const OK = 0x00;

const pruefsumme = (bytes: Uint8Array) => bytes.reduce((a, b) => a ^ b, 0);
const paket = (inhalt: Uint8Array) => Buffer.from([0xf5, ...inhalt, pruefsumme(inhalt), 0xf5]);

export const befehl = (nr: number, p1 = 0, p2 = 0, p3 = 0) => paket(Buffer.from([nr, p1, p2, p3, 0]));

// Befehl mit angehängten Daten (Vorlage zurück in den Sensor)
export const mitDaten = (nr: number, daten: Buffer) =>
  Buffer.concat([befehl(nr, daten.length >> 8, daten.length & 0xff), paket(daten)]);

// Prüft die Antwort auf den Befehl «nr». Wirft, wenn sie nicht vollständig oder verfälscht ist.
export function antwort(bytes: Buffer, nr: number) {
  if (!bytes.length) throw new Error("keine Antwort");
  const kopf = bytes.subarray(0, 8);
  const gut = (p: Buffer) => p[0] === 0xf5 && p.at(-1) === 0xf5 && p.at(-2) === pruefsumme(p.subarray(1, -2));
  if (kopf.length < 8 || !gut(kopf) || kopf[1] !== nr) throw new Error("Antwort unverständlich");
  const [q1, q2, q3] = [kopf[2], kopf[3], kopf[4]];
  let daten: Buffer | undefined;
  // Nur die Vorlage kommt mit Daten; bei einem Fehler fehlen sie
  if (nr === BEFEHL.vorlageHolen && q3 === OK) {
    const laenge = (q1 << 8) | q2;
    const zweites = bytes.subarray(8, 8 + laenge + 3);
    if (zweites.length !== laenge + 3 || !gut(zweites)) throw new Error("Antwort unvollständig");
    daten = zweites.subarray(1, -2);
  }
  return { q1, q2, q3, daten };
}
