import { themeStorageKey } from "./src/stores/theme-key.ts";
import { validateResources } from "./src/i18n/validate.ts";
import { resources } from "./src/i18n/resources.ts";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const serverTarget = `http://127.0.0.1:${Number(process.env.PORT ?? 3775)}`;

// https://vite.dev/config/
export default defineConfig({
  plugins: [{ name: "theme-bootstrap", transformIndexHtml: html => html.replace("__THEME_STORAGE_KEY__", themeStorageKey) }, react(), tailwindcss(), { name: "validate-locale-resources", buildStart() { validateResources(resources); } }],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    proxy: {
      "/healthz": serverTarget,
      "/api": serverTarget,
    },
  },
});
