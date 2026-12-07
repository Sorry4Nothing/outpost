import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(js.configs.recommended, tseslint.configs.recommended, {
  files: ["apps/ui/js/**/*.js", "apps/ersatz-server/sim/**/*.js"],
  languageOptions: { globals: globals.browser },
}, {
  files: ["apps/ui/test/**/*.js", "deploy/*.mjs", "deploy/*.test.js"],
  languageOptions: { globals: globals.node },
}, {
  // Läuft in Node, die Funktionen in evaluate() im Browser
  files: ["scripts/*.mjs"],
  languageOptions: { globals: { ...globals.node, ...globals.browser } },
});
