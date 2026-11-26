import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/persistence/runtime/schema.ts",
  out: "./drizzle",
});
