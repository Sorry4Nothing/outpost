#!/bin/sh
# Holt die Landeskarte (swisstopo) für das Lagergebiet auf den Koffer. Braucht Internet; im Lager läuft alles offline.
# Aufruf auf dem Koffer:  sudo sh karten.sh "<Ort>" [Radius_km] [maxzoom]
#   Beispiel:             sudo sh karten.sh "Musterdorf" 10 16
# Radius 1 bis 25 km (Standard 10), maxzoom 10 bis 17 (Standard 16; 17 braucht rund das Vierfache an Platz und Zeit).
# Die Datei liegt in /opt/outpost/daten und überlebt Updates (installieren.sh ersetzt nur /opt/outpost/app).
set -eu
umask 022
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo ausführen." >&2; exit 1; }
[ -n "${1:-}" ] || { echo "Aufruf: sudo sh karten.sh \"<Ort>\" [Radius_km] [maxzoom]" >&2; exit 1; }
ort=$1
radius=${2:-10}
maxzoom=${3:-16}
case $radius$maxzoom in
  *[!0-9]*) echo "Radius und maxzoom müssen ganze Zahlen sein." >&2; exit 1 ;;
esac
{ [ "$radius" -ge 1 ] && [ "$radius" -le 25 ]; } || { echo "Der Radius liegt zwischen 1 und 25 km." >&2; exit 1; }
{ [ "$maxzoom" -ge 10 ] && [ "$maxzoom" -le 17 ]; } || { echo "maxzoom liegt zwischen 10 und 17." >&2; exit 1; }

node=/opt/outpost/node/bin/node
skript=/opt/outpost/app/apps/ersatz-server/src/karten/herunterladen.ts
daten=/opt/outpost/daten
ziel=$daten/karte.mbtiles
datei=/etc/outpost/server.env
[ -x "$node" ] && [ -f "$skript" ] || { echo "Outpost ist nicht installiert: zuerst sudo sh installieren.sh." >&2; exit 1; }

mkdir -p "$daten" /etc/outpost
# Der Ordner gehört dem Server-Dienst: Er erneuert Karte und Medikamente bei «Lager holen» selbst. Die Dateien darin darf jeder lesen.
if id outpost-server >/dev/null 2>&1; then chown outpost-server:outpost-server "$daten"; else chown root:root "$daten"; fi
chmod 755 "$daten"

# Der Download schreibt «karte.mbtiles.part» und benennt erst am Ende um: Bricht er ab, bleibt die alte Karte
OUTPOST_KARTEN_ZIEL=$ziel "$node" "$skript" "$ort" "$radius" "$maxzoom"

# Der Dienst läuft als eigener Benutzer und liest nur
chown root:root "$ziel"
chmod 644 "$ziel"

# Einstellung eintragen; die Datei kann den Schlüssel von Cevi OS enthalten und gehört nur root
if [ -f "$datei" ]; then
  cp -p "$datei" "$datei.vor-karten-$(date +%Y%m%d%H%M%S)"
else
  (umask 077 && : >"$datei")
fi
sed -i '/^OUTPOST_KARTEN=/d' "$datei"
printf 'OUTPOST_KARTEN=%s\n' "$ziel" >>"$datei"
chown root:root "$datei"
chmod 600 "$datei"

systemctl restart outpost-server.service
echo "Fertig: $ziel. «Karten» zeigt jetzt die Landeskarte des Lagergebiets (© swisstopo)."
