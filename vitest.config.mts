import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    passWithNoTests: false,
    projects: [
      "apps/server",
      "packages/contracts",
      "packages/provider-core",
      {
        test: {
          name: "scripts",
          environment: "node",
          include: ["scripts/__tests__/**/*.test.mts"],
        },
      },
    ],
  },
});
