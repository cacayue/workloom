import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const serverTarget = `http://127.0.0.1:${Number(process.env.PORT ?? 3775)}`;

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    proxy: {
      "/healthz": serverTarget,
      "/api": serverTarget,
    },
  },
  test: {
    name: "desktop",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
