import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    proxy: {
      // Vite 收到 /healthz 和 /api 请求时，转发给本机 Server。
      "/healthz": "http://127.0.0.1:3775",
      "/api": "http://127.0.0.1:3775",
    },
  },
  test: {
    name: "desktop",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
