// Alle Module des Ersatz-Servers. Der Schlüssel ist der Name unter /sim.
import type { ModulBauen } from "./modul.ts";
import { netz } from "./netz/routen.ts";
import { lagerHolen } from "./lager-holen/routen.ts";
import { heute } from "./heute/routen.ts";
import { notfall } from "./notfall/routen.ts";
import { wissen } from "./wissen/routen.ts";
import { karten } from "./karten/routen.ts";
import { ki } from "./ki/routen.ts";
import { einstellungen } from "./einstellungen/routen.ts";
import { rueckgabe } from "./rueckgabe/routen.ts";

export const MODULE: Record<string, ModulBauen> = {
  netz,
  "lager-holen": lagerHolen,
  heute,
  notfall,
  wissen,
  karten,
  ki,
  einstellungen,
  rueckgabe,
};
