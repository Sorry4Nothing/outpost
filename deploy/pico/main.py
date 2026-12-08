# Raspberry Pi Pico H: reicht Befehle zwischen Server (USB) und Fingerabdrucksensor (UART) durch.
# Vom Server:  "<hex> <ms>" = Bytes an den Sensor, weckt ihn. Antwort: "R <hex>", leer nach <ms> ohne Antwort.
#              "S" legt den Sensor schlafen. Jede Zeile bricht ein laufendes Warten ab.
# Von selbst:  "T 1" Finger aufgelegt, "T 0" Finger weg. Das meldet der Sensor nur, solange er schläft.
# Nur Text über USB: So unterbricht kein Byte 0x03 das Programm.
import binascii
import select
import sys
import time

from machine import UART, Pin

# GP0 an RX des Sensors (gelb), GP1 an TX (grün)
sensor = UART(0, baudrate=19200, tx=Pin(0), rx=Pin(1), rxbuf=1024)
rst = Pin(2, Pin.OUT, value=0)  # 0 = schläft, 1 = wach
wake = Pin(3, Pin.IN, Pin.PULL_DOWN)

eingang = select.poll()
eingang.register(sys.stdin, select.POLLIN)


# Ist der Sensor nach dem Wecken bereit, meldet er sich von selbst mit 8 Byte (gemessen: nach 50 bis 80 ms).
# Erst danach fragen, sonst gilt diese Meldung als Antwort. Bleibt sie aus, wie bisher 500 ms warten.
def wecken():
    sensor.read()
    rst.value(1)
    gruss = b""
    ende = time.ticks_add(time.ticks_ms(), 500)
    while len(gruss) < 8 and time.ticks_diff(ende, time.ticks_ms()) > 0:
        if sensor.any():
            gruss += sensor.read()
        time.sleep_ms(2)
    time.sleep_ms(20)


# Eine Antwort hat 8 Byte; nur beim Holen einer Vorlage (0x31) folgt ein Datenpaket
def vollstaendig(befehl, daten):
    if len(daten) < 8:
        return False
    if befehl[1] != 0x31 or daten[4] != 0:
        return True
    return len(daten) >= 11 + (daten[2] << 8 | daten[3])


def antwort(befehl, frist_ms):
    daten = b""
    # Beim Aufnehmen und Erkennen wartet der Sensor, bis ein Finger aufliegt
    ende = time.ticks_add(time.ticks_ms(), frist_ms)
    while time.ticks_diff(ende, time.ticks_ms()) > 0:
        if not daten and eingang.poll(0):
            break
        if sensor.any():
            daten += sensor.read()
            # Nach dem ersten Byte nur noch auf den Rest warten
            ende = time.ticks_add(time.ticks_ms(), 200)
            if vollstaendig(befehl, daten):
                break
        time.sleep_ms(5)
    return daten


wach = False
beruehrt = 0
while True:
    if not wach and wake.value() != beruehrt:
        beruehrt = wake.value()
        print("T", beruehrt)
    if eingang.poll(20):
        zeile = sys.stdin.readline().split()
        if zeile == ["S"]:
            rst.value(0)
            wach = False
            time.sleep_ms(300)
            # Liegt der Finger noch, zählt erst das nächste Auflegen
            beruehrt = wake.value()
            continue
        try:
            befehl = binascii.unhexlify(zeile[0])
            frist = int(zeile[1])
        except (ValueError, IndexError):
            continue
        if befehl:
            if not wach:
                wecken()
                wach = True
            sensor.read()  # Reste verwerfen
            sensor.write(befehl)
            print("R", binascii.hexlify(antwort(befehl, frist)).decode())
