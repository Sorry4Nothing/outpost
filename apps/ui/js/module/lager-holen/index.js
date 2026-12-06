// Lager holen (Bildschirme 05 bis 14). Läuft ohne Anmeldung, erreichbar nur über die Sync-Taste.
import { lagerHolen } from "./seite.js";

export default { seiten: { "/lager-holen": lagerHolen }, offen: [lagerHolen] };
