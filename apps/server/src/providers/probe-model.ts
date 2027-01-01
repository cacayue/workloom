import { Context } from "effect";

// Scoped to one refresh. Drivers whose catalog already describes all models ignore it.
export const probeModel = Context.Reference<string | undefined>("workloom/probe-model", {
  defaultValue: () => undefined,
});

// A dispatch needs authorization and the model catalog, not management metadata.
export const dispatchProbe = Context.Reference<boolean>("workloom/dispatch-probe", {
  defaultValue: () => false,
});
