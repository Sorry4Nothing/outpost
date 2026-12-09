#!/bin/sh
# Medikamentendatenbank aufbauen: Swissmedic AIPS (Fach- und Patienteninformationen) und OGD (Rezeptfreiheit, Wirkstoffe).
# Braucht Internet und dauert für alle rezeptfreien Arzneimittel rund 10 bis 15 Minuten (höchstens 5 Abrufe pro Sekunde).
# Aufruf:             sudo sh medikamente.sh <Pfad zur AIPS-Zip oder -XML>
# Nur zum Probieren:  sudo AUSWAHL=dafalgan,ibuprofen sh medikamente.sh <Pfad zur AIPS-Zip oder -XML>
# Die AIPS-Datei lädst du von refdata.ch (Bereich AIPS). Die OGD-Daten holt das Skript selbst.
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
trap 'rm -rf "$tmp"' EXIT
echo "OGD-Daten von Swissmedic laden ..."
curl -fsSL --proto '=https' --max-time 600 -o "$tmp/OGD.zip" https://ogd.swissmedic.cloud/ogd-arzneimittel/Daten/OGD.zip
if [ "$(head -c 2 "$tmp/OGD.zip")" != PK ]; then
  echo "Das ist keine Zip-Datei: Hat Swissmedic die Adresse geändert?" >&2
  exit 1
fi

mkdir -p "$daten" /var/backups/outpost
chmod 755 "$daten"
# Die alte Datenbank bleibt als Sicherung; der Import ersetzt sie erst, wenn die neue fertig ist
if [ -f "$ziel" ]; then cp -p "$ziel" /var/backups/outpost/medikamente.db.alt; fi

# Gehört danach root und ist für alle lesbar (der Dienst liest nur)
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
