import { z } from "zod";
import type { DeepReadonly } from "./primitives.ts";

const key = z.uuid();
const desktopPoint = z.strictObject({
  eventVersion: z.literal(1),
  eventId: key, requestId: key, generation: key, spanId: key,
  commandId: key.exactOptional(), threadId: key.exactOptional(),
  inputId: key.exactOptional(), runId: key.exactOptional(), delivery: z.enum(["stream", "replay", "snapshot"]).exactOptional(),
  monotonicMs: z.number().nonnegative(), sourceAtMs: z.int().nonnegative(),
  source: z.literal("desktop"), edge: z.enum(["start", "end", "point"]),
  stage: z.enum(["click", "prepare", "prepare_failed", "request", "response", "network_failure", "stream", "replay", "snapshot", "render", "visible"]),
});

export const desktopMeasurementBatch = z.array(desktopPoint).min(1).max(32);
export type DesktopMeasurementPoint = DeepReadonly<z.infer<typeof desktopPoint>>;
