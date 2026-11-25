import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "provider-core",
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
