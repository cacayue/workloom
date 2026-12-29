import { oc } from "@orpc/contract";
import { conversationInsightsPageSchema, conversationInsightsQuerySchema } from "./conversation-insights.ts";
import { z } from "zod";

export const runDetailsQuerySchema = z.strictObject({
  by: z.enum(["command", "thread", "input", "run"]),
  id: z.string().trim().min(1),
  cursor: z.string().min(1).exactOptional(),
  limit: z.int().min(1).max(500).exactOptional(),
});

const link = z.string().exactOptional();
const duration = z.number().nonnegative().exactOptional();
const fact = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]));
const point = z.strictObject({
  eventVersion: z.literal(1), eventId: z.uuid(), generation: z.uuid(), requestId: z.uuid(), spanId: z.uuid(),
  source: z.enum(["desktop", "host", "runtime", "provider", "persistence"]),
  stage: z.string(), edge: z.enum(["point", "start", "end"]),
  monotonicMs: z.number(), receivedAtMs: z.number(), sourceAtMs: z.number().exactOptional(),
  commandId: link, threadId: link, inputId: link, runId: link, attemptId: link,
  operation: link, reason: link, delivery: link,
});
export const runDetailsPageSchema = z.strictObject({
  mode: z.enum(["replace", "upsert"]), throughSeq: z.int().nonnegative(),
  cursor: z.string().min(1), hasMore: z.boolean(), gaps: z.array(z.string()),
  entries: z.array(z.union([
    z.strictObject({ key: z.string(), fact }),
    z.strictObject({ key: z.string(), point, evidence: z.enum(["measured", "unknown", "backfill"]),
      durationMs: duration, gap: link }),
  ])).max(500),
  timings: z.array(z.strictObject({
    generation: z.string(), runId: link, attemptId: link, source: z.string(), stage: z.string(),
    wallMs: z.number().nonnegative(), workMs: duration,
  })),
  clickToVisible: z.array(z.strictObject({
    requestId: z.string(), commandId: link, generation: z.string(), runId: link,
    delivery: link, gap: link, durationMs: duration,
  })),
  firstToken: z.array(z.strictObject({ attemptId: z.string(), evidence: z.enum(["measured", "unknown"]) })),
});
export type RunDetailsPage = z.infer<typeof runDetailsPageSchema>;
export type RunDetailsQuery = z.infer<typeof runDetailsQuerySchema>;

export const runDetailsContract = {
  insights: oc.route({ method: "POST", path: "/api/run-details/insights", inputStructure: "detailed" })
    .input(z.object({ body: conversationInsightsQuerySchema })).output(conversationInsightsPageSchema),
  query: oc.route({ method: "POST", path: "/api/run-details/query", inputStructure: "detailed" })
    .input(z.object({ body: runDetailsQuerySchema })).output(runDetailsPageSchema),
};
