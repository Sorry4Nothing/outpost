import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(js.configs.recommended, tseslint.configs.recommended, {
  files: ["apps/ui/js/**/*.js", "apps/ersatz-server/sim/**/*.js"],
  languageOptions: { globals: globals.browser },
}, {
  files: ["apps/ui/test/**/*.js", "deploy/*.mjs"],
  languageOptions: { globals: globals.node },
});
