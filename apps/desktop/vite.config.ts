import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // Vite 收到 /healthz 请求时，把它转发给本机 Server。
      "/healthz": "http://127.0.0.1:3775",
    },
  },
  test: {
    name: "desktop",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
