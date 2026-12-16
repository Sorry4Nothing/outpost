// Alle Zeiten für Ruhe und Bildschirmschutz an einer Stelle. Auf dem Koffer in /etc/outpost/server.env änderbar.
const sekunden = (name: string, standard: number) => {
  const wert = Number(process.env[name]);
  return Number.isInteger(wert) && wert >= 10 && wert <= 3600 ? wert : standard;
};

export const zeiten = () => ({
  abmeldenNach: sekunden("OUTPOST_ABMELDEN_SEKUNDEN", 120),
  schwarzNach: sekunden("OUTPOST_SCHWARZ_SEKUNDEN", 120),
  verschiebenNach: sekunden("OUTPOST_VERSCHIEBEN_SEKUNDEN", 60),
});

// Freigabe nach der Sync-Taste: länger als bis zum schwarzen Bildschirm, sonst liefe sie beim Anmelden bei eCamp ab
export const FREIGABE_S = 600;
