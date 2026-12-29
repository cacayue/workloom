import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    retry: 0,
    passWithNoTests: false,
    projects: [
      "apps/server",
      "packages/contracts",
      "packages/provider-core",
      {
        test: {
          name: "scripts",
          retry: 0,
          setupFiles: ["./scripts/testing/vitest-env-setup.mts"],
          environment: "node",
          include: ["scripts/__tests__/**/*.test.mts"],
        },
      },
    ],
  },
});
