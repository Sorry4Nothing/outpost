#!/bin/sh
# initramfs-tools, local-bottom: läuft, wenn das Wurzelsystem eingehängt, die Platte also offen ist
PREREQ=""
case $1 in
  prereqs) echo "$PREREQ"; exit 0 ;;
esac
plymouth --ping && plymouth display-message --text=outpost-entsperrt
exit 0
