#!/bin/sh
# Fingerabdrucksensor, mit Anzeige auf dem Bildschirm des Koffers. Kiosk und Server pausieren dafür.
# Erster Finger einer Entwicklerperson:  sudo sh sensor.sh erstfinger Dachs
# Sensor prüfen:                         sudo sh sensor.sh probe
# Sync-Taste und LED prüfen:             sudo sh sensor.sh taste
# Startzeit des Sensors messen:          sudo sh sensor.sh messen
set -eu
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo ausführen." >&2; exit 1; }
src=/opt/outpost/app/apps/ersatz-server/src/sensor
hier=$(cd "$(dirname "$0")" && pwd)
case ${1:-} in
  probe) set -- /opt/outpost/node/bin/node "$src/probe.ts" ;;
  taste) set -- /opt/outpost/node/bin/node "$src/tastenprobe.ts" ;;
  messen)
    # Nach der Messung startet der Pico wieder mit seinem eigenen Programm
    # shellcheck disable=SC2016  # Das Dollarzeichen gehört der inneren Shell
    set -- sh -c 'mpremote connect /dev/outpost-sensor run "$1"; mpremote connect /dev/outpost-sensor reset' sh "$hier/pico/messen.py"
    ;;
  erstfinger)
    [ -n "${2:-}" ] || { echo "Name fehlt: sudo sh sensor.sh erstfinger <Name>" >&2; exit 1; }
    # Wie der Dienst: derselbe Benutzer, dieselbe Datenbank, dieselben Einstellungen
    set -- systemd-run --quiet --pipe --wait --collect \
      -p User=outpost-server -p Group=outpost-server -p UMask=0077 \
      -p StateDirectory=outpost -p StateDirectoryMode=0700 -p EnvironmentFile=-/etc/outpost/server.env \
      /opt/outpost/node/bin/node "$src/erstfinger.ts" "$2"
    ;;
  *) echo "Aufruf: sudo sh sensor.sh probe | taste | messen | erstfinger <Name>" >&2; exit 1 ;;
esac

# Auch bei Abbruch oder getrennter Verbindung kommen Server und Sperrbildschirm zurück
trap 'systemctl start outpost-server.service outpost-kiosk.service' EXIT
trap 'exit 1' HUP INT TERM
systemctl stop outpost-kiosk.service outpost-server.service
chvt 1
# Grosse Schrift, vom Sensor aus lesbar
setfont -C /dev/tty1 -d Lat15-TerminusBold32x16 2>/dev/null || setfont -C /dev/tty1 Lat15-TerminusBold32x16 2>/dev/null || true
printf '\033c' >/dev/tty1

"$@" 2>&1 | tee /dev/tty1
echo "Der Sperrbildschirm kommt in 20 Sekunden zurück." | tee /dev/tty1
sleep 20
