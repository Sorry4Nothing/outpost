#!/bin/sh
# Rückweg: Kiosk aus, Xfce-Desktop wieder an. Aufruf: sudo sh kiosk-zurueck.sh
set -eu
systemctl disable outpost-kiosk.service
systemctl disable --now outpost-server.service
# Sonst dürfte auch das Chromium auf dem Desktop nur den Koffer öffnen
rm -f /etc/chromium/policies/managed/outpost.json
rm -f /etc/systemd/system/display-manager.service
systemctl enable lightdm.service
echo "OK: Desktop wieder aktiv. Neustart mit: sudo reboot"
