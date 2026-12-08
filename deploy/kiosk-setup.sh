#!/bin/sh
# Kiosk statt Desktop (cage + Chromium). Wird von installieren.sh aufgerufen.
set -eu
umask 022
cd "$(dirname "$0")"
PORT=${PORT:-8080}

# Benutzer ohne Login für den Kiosk
id outpost >/dev/null 2>&1 || useradd -m -s /usr/sbin/nologin -G video,render,input outpost

# PAM für die Kiosk-Sitzung
cat >/etc/pam.d/cage <<'P'
auth     required pam_unix.so nullok
account  required pam_unix.so
session  required pam_unix.so
session  required pam_systemd.so
P

# Richtlinien gelten für jedes Chromium auf diesem Rechner; kiosk-zurueck.sh entfernt sie wieder
mkdir -p /etc/chromium/policies/managed
sed "s/8080/$PORT/g" chromium-richtlinien.json >/etc/chromium/policies/managed/outpost.json

# Zusätzliche Chromium-Schalter. In einer VM ohne Grafikkarte braucht die Karte (WebGL) SwiftShader.
mkdir -p /etc/outpost
if [ ! -e /etc/outpost/kiosk.env ]; then
  if systemd-detect-virt -q; then
    echo 'OUTPOST_CHROMIUM=--enable-unsafe-swiftshader' >/etc/outpost/kiosk.env
  else
    echo 'OUTPOST_CHROMIUM=' >/etc/outpost/kiosk.env
  fi
  cat >>/etc/outpost/kiosk.env <<'E'
# Skalierung fest statt aus der Auflösung (deploy/README.md), z. B. OUTPOST_SKALIERUNG=1
# Bewegung aus: --force-prefers-reduced-motion bei OUTPOST_CHROMIUM anhängen
E
fi

mkdir -p /opt/outpost
install -m 644 kiosk-start.sh /opt/outpost/kiosk-start.sh
install -m 644 fehler.html /opt/outpost/fehler.html

sed "s/8080/$PORT/g" outpost-kiosk.service >/etc/systemd/system/outpost-kiosk.service

# Desktop-Anmeldung aus, Kiosk an
systemctl disable lightdm.service 2>/dev/null || true
rm -f /etc/systemd/system/display-manager.service
systemctl daemon-reload
systemctl enable outpost-kiosk.service
systemctl set-default graphical.target
# Läuft der Kiosk schon (Update), lädt er die neue Oberfläche
systemctl try-restart outpost-kiosk.service
echo "OK: Kiosk eingerichtet. Beim ersten Mal neu starten: sudo reboot"
