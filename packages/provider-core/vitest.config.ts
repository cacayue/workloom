import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "provider-core",
    retry: 0,
    setupFiles: ["../../scripts/testing/vitest-env-setup.mts"],
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
