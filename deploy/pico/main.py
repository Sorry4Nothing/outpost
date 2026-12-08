# Raspberry Pi Pico H: reicht Befehle zwischen Server (USB) und Fingerabdrucksensor (UART) durch.
# Vom Server:  eine Zeile Hex = Bytes an den Sensor, weckt ihn. Antwort: "R <hex>", leer nach Ablauf der Frist.
#              "S" legt den Sensor schlafen.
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


def antwort():
    daten = b""
    # Beim Aufnehmen und Erkennen wartet der Sensor, bis ein Finger aufliegt
    ende = time.ticks_add(time.ticks_ms(), 60000)
    while time.ticks_diff(ende, time.ticks_ms()) > 0:
        if sensor.any():
            daten += sensor.read()
            # Nach dem ersten Byte nur noch auf den Rest warten
            ende = time.ticks_add(time.ticks_ms(), 200)
        time.sleep_ms(5)
    return daten


wach = False
beruehrt = 0
while True:
    if not wach and wake.value() != beruehrt:
        beruehrt = wake.value()
        print("T", beruehrt)
    if eingang.poll(20):
        zeile = sys.stdin.readline().strip()
        if zeile == "S":
            rst.value(0)
            wach = False
            time.sleep_ms(300)
            # Liegt der Finger noch, zählt erst das nächste Auflegen
            beruehrt = wake.value()
            continue
        try:
            befehl = binascii.unhexlify(zeile)
        except ValueError:
            continue
        if befehl:
            if not wach:
                rst.value(1)
                wach = True
                time.sleep_ms(500)  # Der Sensor startet
            sensor.read()  # Reste verwerfen
            sensor.write(befehl)
            print("R", binascii.hexlify(antwort()).decode())
