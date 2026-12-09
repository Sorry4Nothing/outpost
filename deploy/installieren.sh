#!/bin/sh
# Richtet Outpost auf Debian 13 ein: Node, Ersatz-Server und Kiosk. Mehrfach ausführbar, auch als Update.
# Aufruf im entpackten Paket:  sudo sh installieren.sh      (anderer Port: sudo PORT=8123 sh installieren.sh)
# Ohne Startbild und GRUB:     sudo OHNE_BOOT=1 sh installieren.sh
# Rückweg:                     sudo sh kiosk-zurueck.sh
set -eu
umask 022
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo ausführen." >&2; exit 1; }
cd "$(dirname "$0")"
[ -d app ] || { echo "Ordner app fehlt: zuerst das Paket bauen (npm run paket) und entpacken." >&2; exit 1; }

PORT=${PORT:-8080}
case $PORT in
  *[!0-9]*) echo "PORT muss eine Zahl sein." >&2; exit 1 ;;
esac
if [ "$PORT" -lt 1024 ] || [ "$PORT" -gt 65535 ]; then
  echo "PORT muss zwischen 1024 und 65535 liegen." >&2
  exit 1
fi
export PORT

# Debian 13 liefert Node 20, der Server braucht node:sqlite und TypeScript ohne Build (ab 22.18).
# Prüfsummen aus https://nodejs.org/dist/v24.23.0/SHASUMS256.txt; beim Anheben der Version beide ersetzen.
NODE_VERSION=24.23.0
case $(dpkg --print-architecture) in
  amd64) arch=x64; summe=87245483164e626bcc267117435d5642609c53df37a26cc51d9545cc9956b49a ;;
  arm64) arch=arm64; summe=bf65da170e4379961830989f2ae8e56cc537797ff836568da955ea66a267a7fd ;;
  *) echo "Nicht unterstützte Architektur." >&2; exit 1 ;;
esac

# Nur wenn etwas fehlt: ein Update braucht dann kein Internet
if ! dpkg -s ca-certificates curl cage chromium >/dev/null 2>&1; then
  apt-get update
  apt-get install -y ca-certificates curl cage chromium
fi

mkdir -p /opt/outpost /etc/outpost
node_ziel=/opt/outpost/node-v$NODE_VERSION
if [ ! -x "$node_ziel/bin/node" ]; then
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL --proto '=https' -o "$tmp/node.tar.gz" \
    "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-$arch.tar.gz"
  echo "$summe  $tmp/node.tar.gz" | sha256sum -c -
  mkdir "$tmp/node"
  tar -xzf "$tmp/node.tar.gz" -C "$tmp/node" --strip-components=1 --no-same-owner
  chmod -R u=rwX,go=rX "$tmp/node"
  rm -rf "$node_ziel"
  mv "$tmp/node" "$node_ziel"
fi
ln -sfn "$node_ziel" /opt/outpost/node

# Gehört root, der Dienst darf nur lesen
rm -rf /opt/outpost/app.neu
cp -r app /opt/outpost/app.neu
chown -R root:root /opt/outpost/app.neu
chmod -R u=rwX,go=rX /opt/outpost/app.neu
rm -rf /opt/outpost/app
mv /opt/outpost/app.neu /opt/outpost/app
# Platzhalter-Oberfläche aus dem ersten Kiosk-Paket
rm -rf /opt/outpost/ui

id outpost-server >/dev/null 2>&1 ||
  useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin outpost-server
# Karte und Medikamente: Der Server erneuert sie bei «Lager holen» selbst (ReadWritePaths im Dienst). Der Ordner gehört ihm,
# die Dateien darin liest jeder (kiwix, ollama, der Dienst). Nur den Ordner selbst, nie rekursiv: Die ZIM-Dateien bleiben root.
mkdir -p /opt/outpost/daten
chown outpost-server:outpost-server /opt/outpost/daten
chmod 755 /opt/outpost/daten

sed "s/8080/$PORT/g" outpost-server.service >/etc/systemd/system/outpost-server.service
# Der Server darf nur ins Netz, wenn Cevi OS eingetragen ist. Die Datei mit dem Schlüssel liest nur root.
rm -f /etc/systemd/system/outpost-server.service.d/cevi.conf
if [ -f /etc/outpost/server.env ]; then
  chown root:root /etc/outpost/server.env
  chmod 600 /etc/outpost/server.env
  if grep -q '^OUTPOST_CEVI_URL=' /etc/outpost/server.env; then
    mkdir -p /etc/systemd/system/outpost-server.service.d
    printf '[Service]
IPAddressAllow=any
' >/etc/systemd/system/outpost-server.service.d/cevi.conf
  fi
fi
# Pico mit dem Fingerabdrucksensor, falls einer steckt. Der Server darf den Anschluss dabei nicht halten.
if [ -e /dev/disk/by-label/RPI-RP2 ] || ls /dev/serial/by-id/usb-MicroPython* >/dev/null 2>&1; then
  systemctl stop outpost-server.service 2>/dev/null || true
  sh pico-flashen.sh
fi
systemctl daemon-reload
systemctl enable outpost-server.service
systemctl restart outpost-server.service

versuche=0
until curl -fs -o /dev/null "http://127.0.0.1:$PORT/"; do
  versuche=$((versuche + 1))
  if [ "$versuche" -ge 30 ]; then
    journalctl -u outpost-server.service -n 30 --no-pager >&2
    echo "Der Server antwortet nicht." >&2
    exit 1
  fi
  sleep 1
done
echo "OK: Server antwortet auf http://127.0.0.1:$PORT/"

sh kiosk-setup.sh
if [ -z "${OHNE_BOOT:-}" ]; then
  sh boot-setup.sh
fi
