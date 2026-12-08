#!/bin/sh
# Liest nur: was auf dem Gerät für den Start wichtig ist. Aufruf: sudo sh pruefen.sh
# Gibt keine Adressen, Namen oder Schlüssel aus.
export PATH="$PATH:/usr/sbin:/sbin"
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo ausführen." >&2; exit 1; }
zeile() { printf '\n== %s\n' "$1"; }
kern=$(uname -r)

zeile "System"
# shellcheck source=/dev/null
. /etc/os-release
echo "$PRETTY_NAME, Kernel $kern"

zeile "Bootloader"
dpkg-query -W -f='${db:Status-Abbrev} ${Package}\n' 'grub-efi*' 'systemd-boot*' shim-signed 2>/dev/null | grep '^ii'
[ -f /boot/grub/grub.cfg ] && echo "/boot/grub/grub.cfg vorhanden"
grep -s '^GRUB_' /etc/default/grub
echo "Kernelzeile: $(sed -E 's/(root|resume)=[^ ]+//g; s/BOOT_IMAGE=//' /proc/cmdline)"

zeile "Secure Boot"
od -An -tu1 /sys/firmware/efi/efivars/SecureBoot-* 2>/dev/null | awk '{ print ($NF == 1 ? "an" : "aus") }'

zeile "Platz in /boot (MB)"
df -m /boot | awk 'NR == 2 { print "frei " $4 " von " $2 }'
du -m "/boot/initrd.img-$kern" | awk '{ print "initramfs " $1 }'

zeile "Entsperren"
for d in $(blkid -t TYPE=crypto_LUKS -o device); do
  echo "$d"
  clevis luks list -d "$d" 2>/dev/null | cut -d' ' -f1,2
done
if lsinitramfs "/boot/initrd.img-$kern" | grep 'scripts/local-top/clevis' >/dev/null; then
  echo "Clevis ist im initramfs"
else
  echo "Clevis FEHLT im initramfs"
fi

zeile "TPM"
for t in /sys/class/tpm/tpm*; do
  [ -e "$t" ] && echo "${t##*/}: $(basename "$(readlink -f "$t/device/driver")")"
done
grep -o 'tpm[a-z_]*\.ko' "/lib/modules/$kern/modules.builtin" | tr '\n' ' '
echo

zeile "Grafik und Bildschirm"
for a in /sys/class/drm/card*-*; do
  [ "$(cat "$a/status" 2>/dev/null)" = connected ] && echo "${a##*/}: $(head -n 1 "$a/modes")"
done
[ -d /sys/module/amdgpu ] && echo "Treiber amdgpu geladen"

zeile "Tastatur"
grep -s '^XKB' /etc/default/keyboard
grep -s '^KEYMAP' /etc/initramfs-tools/initramfs.conf

zeile "Dienste"
for d in lightdm outpost-server outpost-kiosk plymouth-start; do
  stand=$(systemctl is-enabled "$d" 2>/dev/null)
  echo "$d: ${stand:--}"
done
dpkg-query -W -f='${db:Status-Abbrev} ${Package}\n' plymouth plymouth-themes 2>/dev/null | grep '^ii'
echo
