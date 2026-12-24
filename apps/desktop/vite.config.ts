import { buildInfo } from "../../scripts/version.mts";
import { themeStorageKey } from "./src/stores/theme-key.ts";
import { validateResources } from "./src/i18n/validate.ts";
import { resources } from "./src/i18n/resources.ts";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const serverTarget = `http://127.0.0.1:${Number(process.env.PORT ?? 3775)}`;

const info = buildInfo();
export default defineConfig({
  define: { "import.meta.env.WORKLOOM_BUILD": JSON.stringify(info) },
  plugins: [{
    name: "workloom-version",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify(info) });
    },
  }, { name: "theme-bootstrap", transformIndexHtml: html => html.replace("__THEME_STORAGE_KEY__", themeStorageKey) }, react(), tailwindcss(), { name: "validate-locale-resources", buildStart() { validateResources(resources); } }],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    proxy: {
      "/healthz": serverTarget,
      "/api": {
        target: serverTarget,
        changeOrigin: true,
        configure(proxy) {
          proxy.on("proxyRes", (upstream, _request, downstream) => {
            if (!upstream.headers["content-type"]?.startsWith("text/event-stream")) return;
            // pipe() forwards EOF, but an aborted Host stream has no EOF to wake EventSource.
            upstream.once("close", () => {
              if (!upstream.complete) downstream.destroy();
            });
          });
        },
      },
    },
  },
});
