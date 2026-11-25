import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["apps/server", "apps/desktop", "packages/contracts", "packages/provider-core"],
  },
});
