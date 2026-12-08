#!/bin/sh
# Probe des Fingerabdrucksensors mit Anzeige auf dem Bildschirm des Koffers. Der Kiosk pausiert dafür.
# Aufruf: sudo sh sensor-probe.sh
set -eu
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo ausführen." >&2; exit 1; }
cd "$(dirname "$0")"

# Auch bei Abbruch oder getrennter Verbindung kommt der Sperrbildschirm zurück
trap 'systemctl start outpost-kiosk.service' EXIT
trap 'exit 1' HUP INT TERM
systemctl stop outpost-kiosk.service
chvt 1
# Grosse Schrift, vom Sensor aus lesbar
setfont -C /dev/tty1 -d Lat15-TerminusBold32x16 2>/dev/null || setfont -C /dev/tty1 Lat15-TerminusBold32x16 2>/dev/null || true
printf '\033c' >/dev/tty1

/opt/outpost/node/bin/node app/apps/ersatz-server/src/sensor/probe.ts 2>&1 | tee /dev/tty1
echo "Der Sperrbildschirm kommt in 30 Sekunden zurück." | tee /dev/tty1
sleep 30
