import { Context } from "effect";

// Scoped to one refresh. Drivers whose catalog already describes all models ignore it.
export const probeModel = Context.Reference<string | undefined>("workloom/probe-model", {
  defaultValue: () => undefined,
});
