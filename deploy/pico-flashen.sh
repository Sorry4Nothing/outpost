#!/bin/sh
# Bespielt den Raspberry Pi Pico H mit MicroPython und der Brücke zum Fingerabdrucksensor. Mehrfach ausführbar.
# Neuer Pico: BOOTSEL gedrückt halten und einstecken. Aufruf: sudo sh pico-flashen.sh
set -eu
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo ausführen." >&2; exit 1; }
cd "$(dirname "$0")"

# Prüfsumme beim ersten Laden selbst berechnet (micropython.org nennt keine); beim Anheben der Version beide ersetzen
UF2=RPI_PICO-20260824-v1.29.0.uf2
SUMME=e1160e602e277d85920adb5fe741435edccba9ba6ecadc85fdab75252eeff4e9

if ! dpkg -s micropython-mpremote curl >/dev/null 2>&1; then
  apt-get update
  apt-get install -y micropython-mpremote curl ca-certificates
fi

# Nur der Server darf den Pico ansprechen, als /dev/outpost-sensor. ModemManager hielte ihn sonst für ein Modem.
cat >/etc/udev/rules.d/90-outpost-sensor.rules <<'ENDE'
ATTRS{idVendor}=="2e8a", ENV{ID_MM_DEVICE_IGNORE}="1"
SUBSYSTEM=="tty", ATTRS{idVendor}=="2e8a", GROUP="outpost-server", MODE="0660", SYMLINK+="outpost-sensor"
ENDE
udevadm control --reload
# Der Dienst darf nur Geräte öffnen, deren Treiber bei seinem Start schon geladen ist
echo cdc_acm >/etc/modules-load.d/outpost-sensor.conf

bootsel=/dev/disk/by-label/RPI-RP2
if [ -e "$bootsel" ]; then
  tmp=$(mktemp -d)
  trap 'umount "$tmp/pico" 2>/dev/null || true; rm -rf "$tmp"' EXIT
  curl -fsSL --proto '=https' -o "$tmp/$UF2" "https://micropython.org/resources/firmware/$UF2"
  echo "$SUMME  $tmp/$UF2" | sha256sum -c -
  mkdir "$tmp/pico"
  mount "$bootsel" "$tmp/pico"
  # Der Pico startet neu, sobald die Datei da ist, und kann dabei schon verschwunden sein
  cp "$tmp/$UF2" "$tmp/pico/" || true
  sync
fi

warten() {
  versuche=0
  until port=$(ls /dev/serial/by-id/usb-MicroPython* 2>/dev/null); do
    versuche=$((versuche + 1))
    if [ "$versuche" -ge 20 ]; then
      echo "Kein Pico gefunden. Ausstecken, BOOTSEL gedrückt halten, einstecken, nochmals starten." >&2
      exit 1
    fi
    sleep 1
  done
}

warten
mpremote connect "$port" fs cp pico/main.py :main.py
mpremote connect "$port" reset
# Beim Neustart verschwindet der Anschluss kurz
sleep 2
warten
udevadm trigger --subsystem-match=tty
udevadm settle
echo "OK: Pico bespielt."
