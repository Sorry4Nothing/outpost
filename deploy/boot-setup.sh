#!/bin/sh
# Startbild und stiller Start. Wird von installieren.sh aufgerufen (ohne: sudo OHNE_BOOT=1 sh installieren.sh).
# Jede geänderte Systemdatei wird vorher nach /var/backups/outpost gesichert; kiosk-zurueck.sh stellt sie wieder her.
# Neu gebaut wird nur, was sich geändert hat.
set -eu
umask 022
cd "$(dirname "$0")"
export PATH="$PATH:/usr/sbin:/sbin"

sicherung=/var/backups/outpost
theme=/usr/share/plymouth/themes/outpost
kern=$(uname -r)
initrd=/boot/initrd.img-$kern
mkdir -p "$sicherung"

# Nur das erste Mal, sonst überschriebe ein Update das Original
sichern() {
  [ -e "$1" ] || return 0
  [ -e "$sicherung/$(basename "$1")" ] || cp -p "$1" "$sicherung/$(basename "$1")"
}

# Schreibt nur bei Änderung; Rückgabewert 0 heisst «geändert»
ablegen() {
  cmp -s "$1" "$2" && return 1
  install -D -m "${3:-644}" "$1" "$2"
}

if ! dpkg -s plymouth >/dev/null 2>&1; then
  apt-get update
  apt-get install -y plymouth
fi

initramfs_neu=0

# ---- Theme ----
if ! diff -rq plymouth/outpost "$theme" >/dev/null 2>&1; then
  rm -rf "$theme"
  cp -R plymouth/outpost "$theme"
  chmod -R u=rwX,go=rX "$theme"
  initramfs_neu=1
fi
if [ "$(plymouth-set-default-theme)" != outpost ]; then
  plymouth-set-default-theme >"$sicherung/plymouth-theme"
  sichern /etc/plymouth/plymouthd.conf
  plymouth-set-default-theme outpost
  initramfs_neu=1
fi

# Grafiktreiber früh laden, damit die Animation ab der Entsperrung läuft
if [ -d /sys/module/amdgpu ] && ! grep -qx amdgpu /etc/initramfs-tools/modules; then
  sichern /etc/initramfs-tools/modules
  echo amdgpu >>/etc/initramfs-tools/modules
  initramfs_neu=1
fi

# Meldet dem Startbild, dass die Platte offen ist (das Passphrase-Feld verschwindet sicher)
if ablegen initramfs-entsperrt.sh /etc/initramfs-tools/scripts/local-bottom/outpost 755; then
  initramfs_neu=1
fi

if [ "$initramfs_neu" = 1 ]; then
  # Altes Startabbild behalten: im GRUB-Menü lässt es sich von Hand wählen (deploy/README.md)
  if [ ! -e "$initrd.vor-outpost" ]; then
    frei=$(df -Pk /boot | awk 'NR == 2 { print $4 }')
    braucht=$(($(du -k "$initrd" | cut -f1) * 3 + 150000))
    if [ "$frei" -lt "$braucht" ]; then
      echo "Zu wenig Platz in /boot: ${frei} kB frei, ${braucht} kB nötig. Startabbild unverändert." >&2
      exit 1
    fi
    cp -p "$initrd" "$initrd.vor-outpost"
  fi
  update-initramfs -u
  # Ohne Clevis im Startabbild bliebe die Platte beim Start zu
  if dpkg -s clevis-initramfs >/dev/null 2>&1 &&
    ! lsinitramfs "$initrd" | grep 'scripts/local-top/clevis' >/dev/null; then
    cp -p "$initrd.vor-outpost" "$initrd"
    echo "Clevis fehlt im neuen Startabbild. Das alte ist wiederhergestellt, bitte NICHT weitermachen." >&2
    exit 1
  fi
fi

# ---- Herunterfahren: warten, bis die Animation rückwärts durch ist (6.5 s) ----
for art in poweroff reboot halt; do
  ablegen plymouth-warten.conf "/etc/systemd/system/plymouth-$art.service.d/outpost.conf" || true
done

# ---- Ende der Animation, sobald der Server antwortet ----
install -D -m 644 bereit.sh /opt/outpost/bereit.sh
sed "s/8080/${PORT:-8080}/g" outpost-ready.service >/etc/systemd/system/outpost-ready.service
systemctl daemon-reload
systemctl enable outpost-ready.service
# Keine Textanmeldung hinter dem Kiosk, auch nicht für einen Augenblick
systemctl mask getty@tty1.service

# ---- GRUB: kein Menü, kein Text ----
if [ -f /etc/default/grub ] && command -v update-grub >/dev/null 2>&1; then
  sichern /etc/default/grub
  sichern /etc/grub.d/10_linux
  grub_neu=$(mktemp)
  grep -v -E '^(GRUB_TIMEOUT|GRUB_TIMEOUT_STYLE|GRUB_CMDLINE_LINUX_DEFAULT)=' /etc/default/grub |
    grep -v '^# Outpost:' >"$grub_neu"
  cat >>"$grub_neu" <<'G'
# Outpost: 1 s unsichtbar warten, mit Esc kommt das Menü
GRUB_TIMEOUT=1
GRUB_TIMEOUT_STYLE=hidden
GRUB_CMDLINE_LINUX_DEFAULT="quiet splash loglevel=3 udev.log_level=3 systemd.show_status=false vt.global_cursor_default=0"
G
  grub_geaendert=0
  ablegen "$grub_neu" /etc/default/grub && grub_geaendert=1
  rm -f "$grub_neu"
  # Debian schreibt sonst «Loading Linux …»
  if grep -q '^quiet_boot="0"' /etc/grub.d/10_linux; then
    sed -i 's/^quiet_boot="0"/quiet_boot="1"/' /etc/grub.d/10_linux
    grub_geaendert=1
  fi
  [ "$grub_geaendert" = 0 ] || update-grub
else
  echo "Kein GRUB gefunden: Bootmenü und Kernelzeile bleiben unverändert." >&2
fi

echo "OK: Startbild eingerichtet."
