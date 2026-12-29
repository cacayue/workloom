import { oc } from "@orpc/contract";
import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";
import { runtimeRequestDecisionRecordSchema } from "./runtime-request.ts";
import { threadToolCallSchema } from "./thread-read.ts";

const id = z.string().min(1);
const version = z.int().positive();
const reference = z.strictObject({ messageId: id, version });
const query = z.strictObject({
  readerThreadId: id, grantInputId: id.exactOptional(),
  projectId: id.nullable(), threadId: id, attemptId: id, message: reference.exactOptional(),
});

const binding = z.object({
  threadId: id, attemptId: id, instanceId: id, providerThreadId: id, providerSessionId: id,
});
const result = z.object({ id, at: z.iso.datetime({ offset: true }), failureReason: id.nullable() });
const point = reference.extend({ orderSeq: version });
const handoff = result.extend({
  source: binding, target: binding, mode: z.enum(["summary", "delta"]),
  sourceAttemptId: id, targetAttemptId: id, result: z.enum(["sent", "failed", "unknown"]),
  sources: z.array(point.extend({ attemptId: id, omitted: z.boolean() })),
  unavailable: z.array(id),
  receipts: z.array(result.extend({
    handoffId: id, targetAttemptId: id, providerSessionId: id,
    result: z.enum(["received", "failed", "unknown"]), received: z.array(id),
  })),
  position: z.object({
    through: point.nullable(),
    gaps: z.array(point.extend({ reason: z.enum(["missing", "unconfirmed", "revised", "omitted", "unacknowledged"]) })),
  }),
});

const message = reference.extend({
  kind: z.enum(["plan", "process", "answer", "unknown"]),
  integrity: z.enum(["partial", "confirmed", "conflict"]),
  source: z.enum(["live", "import", "weak-live", "weak-import"]),
});
const trace = z.object({
  projectId: id.nullable(), threadId: id, attemptId: id, runId: id,
  messages: z.array(message),
  resolved: message.extend({ body: id }).exactOptional(),
  execution: z.object({
    inputId: id, inputs: z.array(z.object({ inputId: id, retryOfInputId: id.nullable(), status: id })),
    tools: z.array(threadToolCallSchema), decisions: z.array(runtimeRequestDecisionRecordSchema),
    handoffs: z.array(handoff),
  }).exactOptional(),
});

export type TraceQuery = DeepReadonly<z.infer<typeof query>>;
export type AttemptTrace = DeepReadonly<z.infer<typeof trace>>;

const output: z.ZodType<AttemptTrace, AttemptTrace> = trace;
export const traceContract = oc.route({ method: "POST", inputStructure: "detailed", path: "/api/usage/trace" })
  .input(z.object({ body: query })).output(output);
