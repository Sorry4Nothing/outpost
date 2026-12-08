#!/bin/sh
# Rückweg: Kiosk aus, Xfce-Desktop wieder an. Aufruf: sudo sh kiosk-zurueck.sh
set -eu
systemctl disable outpost-kiosk.service
systemctl disable --now outpost-server.service
# Sonst dürfte auch das Chromium auf dem Desktop nur den Koffer öffnen
rm -f /etc/chromium/policies/managed/outpost.json
rm -f /etc/udev/rules.d/90-outpost-ohne-maus.rules
systemctl --global unmask xfce4-notifyd.service
rm -f /etc/systemd/system/display-manager.service
systemctl enable lightdm.service

# Startbild und GRUB (boot-setup.sh), soweit eingerichtet
export PATH="$PATH:/usr/sbin:/sbin"
sicherung=/var/backups/outpost
systemctl disable outpost-ready.service 2>/dev/null || true
rm -f /etc/systemd/system/outpost-ready.service /etc/systemd/system/plymouth-poweroff.service.d/outpost.conf \
  /etc/systemd/system/plymouth-reboot.service.d/outpost.conf /etc/systemd/system/plymouth-halt.service.d/outpost.conf
systemctl unmask getty@tty1.service
systemctl daemon-reload
if [ -e "$sicherung/grub" ]; then
  cp -p "$sicherung/grub" /etc/default/grub
  sed -i 's/^quiet_boot="1"/quiet_boot="0"/' /etc/grub.d/10_linux
  update-grub
fi
if [ -d /usr/share/plymouth/themes/outpost ]; then
  rm -f /etc/initramfs-tools/scripts/local-bottom/outpost
  if [ -e "$sicherung/modules" ]; then cp -p "$sicherung/modules" /etc/initramfs-tools/modules; fi
  if [ -e "$sicherung/plymouthd.conf" ]; then cp -p "$sicherung/plymouthd.conf" /etc/plymouth/plymouthd.conf; fi
  rm -rf /usr/share/plymouth/themes/outpost
  update-initramfs -u
  rm -f "/boot/initrd.img-$(uname -r).vor-outpost"
fi
echo "OK: Desktop wieder aktiv. Neustart mit: sudo reboot"
