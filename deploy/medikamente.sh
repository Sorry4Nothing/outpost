#!/bin/sh
# Medikamentendatenbank aufbauen: Swissmedic AIPS (Fach- und Patienteninformationen) und OGD (Rezeptfreiheit, Wirkstoffe).
# Braucht Internet und dauert für alle rezeptfreien Arzneimittel rund 10 bis 15 Minuten (höchstens 5 Abrufe pro Sekunde).
# Aufruf:             sudo sh medikamente.sh <Pfad zur AIPS-Zip oder -XML>
# Nur zum Probieren:  sudo AUSWAHL=dafalgan,ibuprofen sh medikamente.sh <Pfad zur AIPS-Zip oder -XML>
# Die AIPS-Datei lädst du von refdata.ch (Bereich AIPS). Die OGD-Daten holt das Skript selbst.
# Mit OUTPOST_AIPS_BEDINGUNGEN=akzeptiert in /etc/outpost/server.env holt der Server beide Teile bei «Lager holen» selbst
# (siehe README); dieses Skript bleibt der Weg von Hand.
# Bei einem Abbruch (Netz, Dienst) startest du es nochmals: Bereits geholte Dokumente bleiben erhalten.
set -eu
umask 022
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo ausführen." >&2; exit 1; }

aips=${1:-}
[ -f "$aips" ] || { echo "Aufruf: sudo sh medikamente.sh <Pfad zur AIPS-Zip oder -XML>" >&2; exit 1; }
case $aips in
  /*) ;;
  *) aips=$PWD/$aips ;;
esac

node=/opt/outpost/node/bin/node
importer=/opt/outpost/app/apps/ersatz-server/src/wissen/import/medikamente-import.ts
daten=/opt/outpost/daten
ziel=$daten/medikamente.db
if [ ! -x "$node" ] || [ ! -f "$importer" ]; then
  echo "Outpost ist nicht installiert: zuerst sudo sh installieren.sh" >&2
  exit 1
fi

tmp=$(mktemp -d)
# Ein abgebrochener Import lässt seinen Zwischenspeicher da; der Server soll ihn beim nächsten Mal weiterverwenden dürfen
trap 'rm -rf "$tmp"; if [ -d "$ziel.cache" ]; then chown -R outpost-server:outpost-server "$ziel.cache" 2>/dev/null || true; fi' EXIT
echo "OGD-Daten von Swissmedic laden ..."
curl -fsSL --proto '=https' --max-time 600 -o "$tmp/OGD.zip" https://ogd.swissmedic.cloud/ogd-arzneimittel/Daten/OGD.zip
if [ "$(head -c 2 "$tmp/OGD.zip")" != PK ]; then
  echo "Das ist keine Zip-Datei: Hat Swissmedic die Adresse geändert?" >&2
  exit 1
fi

mkdir -p "$daten" /var/backups/outpost
# Der Ordner gehört dem Server-Dienst: Er erneuert Karte und Medikamente bei «Lager holen» selbst. Die Dateien darin darf jeder lesen.
if id outpost-server >/dev/null 2>&1; then chown outpost-server:outpost-server "$daten"; else chown root:root "$daten"; fi
chmod 755 "$daten"
# Die alte Datenbank bleibt als Sicherung; der Import ersetzt sie erst, wenn die neue fertig ist
if [ -f "$ziel" ]; then cp -p "$ziel" /var/backups/outpost/medikamente.db.alt; fi

# Die neue Datenbank ist für alle lesbar (der Dienst liest sie nur, schreibt sie bei «Lager holen» aber auch selbst)
set -- --aips "$aips" --ogd "$tmp/OGD.zip" --ziel "$ziel"
if [ -n "${AUSWAHL:-}" ]; then set -- "$@" --nur "$AUSWAHL"; fi
if [ -n "${MAX:-}" ]; then set -- "$@" --max "$MAX"; fi
"$node" "$importer" "$@"

# Der Server hält die Datei offen: erst nach dem Neustart sieht er die neue
systemctl restart outpost-server.service
sleep 2
if ! systemctl is-active --quiet outpost-server.service; then
  journalctl -u outpost-server.service -n 30 --no-pager >&2
  echo "Der Server läuft nicht mehr." >&2
  exit 1
fi
echo "OK: Medikamente aktualisiert, Server neu gestartet."
