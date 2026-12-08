# Raspberry Pi Pico H: reicht Befehle zwischen Server (USB) und Fingerabdrucksensor (UART) durch.
# Vom Server:  eine Zeile Hex = Bytes an den Sensor. Antwort: "R <hex>", leer nach Ablauf der Frist.
# Von selbst:  "T 1" Finger aufgelegt, "T 0" Finger weg.
# Nur Text über USB: So unterbricht kein Byte 0x03 das Programm.
import binascii
import select
import sys
import time

from machine import UART, Pin

# GP0 an RX des Sensors (gelb), GP1 an TX (grün)
sensor = UART(0, baudrate=19200, tx=Pin(0), rx=Pin(1), rxbuf=1024)
Pin(2, Pin.OUT, value=1)  # RST: 1 = wach
wake = Pin(3, Pin.IN, Pin.PULL_DOWN)

eingang = select.poll()
eingang.register(sys.stdin, select.POLLIN)


def antwort():
    daten = b""
    ende = time.ticks_add(time.ticks_ms(), 8000)
    while time.ticks_diff(ende, time.ticks_ms()) > 0:
        if sensor.any():
            daten += sensor.read()
            # Nach dem ersten Byte nur noch auf den Rest warten
            ende = time.ticks_add(time.ticks_ms(), 200)
        time.sleep_ms(5)
    return daten


beruehrt = 0
while True:
    if wake.value() != beruehrt:
        beruehrt = wake.value()
        print("T", beruehrt)
    if eingang.poll(20):
        try:
            befehl = binascii.unhexlify(sys.stdin.readline().strip())
        except ValueError:
            continue
        if befehl:
            sensor.read()  # Reste verwerfen
            sensor.write(befehl)
            print("R", binascii.hexlify(antwort()).decode())
