import { runDetailsPageSchema, runDetailsQuerySchema, type Run, type RunDetailsPage, type RunDetailsQuery } from "@workloom/contracts";
import type { Fact, Observation } from "./run-evidence";

export type Scene = "done" | "running" | "approval" | "failed" | "rejected" | "receipt" | "queued" | "steer" | "steerRejected" | "revoked" |
  "loading" | "offline" | "empty" | "disabled" | "gaps" | "long" | "members" | "withdrawn" | "unavailable";
const base = Date.parse("2026-12-22T02:24:00.000Z");
const at = (ms: number) => new Date(base + ms).toISOString();
const key = (n: number) => "4a63a6ee-ee29-4bd3-9122-" + String(n).padStart(12, "0");
const generation = key(1);
const attemptId = key(2);
const runId = key(3);
const inputId = key(4);
const commandId = key(5);
const requestId = key(6);

export const relatedRuns = new Map<string, Run>([
  ["run-previous", { id: "run-previous", threadId: "parent", inputId: "input-previous", createdAt: at(-60000),
    status: "succeeded", startedAt: at(-60000), finishedAt: at(-10000), result: {} }],
  ["member-B", { id: "run-B", threadId: "member-B", inputId: "input-B", createdAt: at(1110),
    status: "succeeded", startedAt: at(1110), finishedAt: at(3700), result: {} }],
  ["member-C", { id: "run-C", threadId: "member-C", inputId: "input-C", createdAt: at(1300),
    status: "succeeded", startedAt: at(1300), finishedAt: at(3700), result: {} }],
]);

export const previousContext = runDetailsPageSchema.parse({
  mode: "replace", throughSeq: 11, cursor: key(9), hasMore: false, gaps: [], firstToken: [], timings: [], clickToVisible: [],
  entries: [
    { key: "input:input-previous", fact: { id: "input-previous", delivery: "delivered" } },
    { key: "continuity:8", fact: { marker_kind: "context_handoff", version: 1, seq: 8, run_id: "run-previous",
      material_mode: "rebuild", session_reused: 0, covered_through_input_id: "input-earlier", non_contiguous_count: 0 } },
  ],
});

function resultHistory(withdrawn: boolean) {
  const parent = { parent_thread_id: "parent", parent_run_id: "run-A", history_version: 1, settled_at: at(3700) };
  const entries = ["B", "C"].flatMap((member, index) => {
    const link = { bound_run_id: "run-" + member, bound_attempt_id: "attempt-" + member };
    const id = "task-" + member;
    const notification = { ...link, delegation_id: id, kind: "result", at: at(3800 + index * 100), input_id: "batch-1",
      version: 1, ...(withdrawn && index ? { reason: "invalidated", ended_at: at(5300), wait_ms: 1400 } :
        { claimed_at: at(17000), parent_run_id: "run-D", wake_run_id: "run-D",
          ...(index ? {} : { reason: "consumed", ended_at: at(18600), wait_ms: 14800 }) }) };
    return [
      { key: "delegation:" + id, fact: { ...link, ...parent, id, child_thread_id: "member-" + member,
        status: "completed", read_count: index ? 0 : 2, consume_count: index ? 0 : 1, disposition: index ? null : "pending_review" } },
      { key: "history:" + index, fact: { ...notification, seq: index } },
    ];
  });
  const actions = ["read", "read", "consume"].map((kind, i) => ({ key: "history:" + (i + 2), fact: {
    version: 1, seq: i + 2, delegation_id: "task-B", bound_run_id: "run-B", bound_attempt_id: "attempt-B",
    parent_run_id: "run-D", kind, at: at(17600 + 500 * i),
  } }));
  return [...entries, ...actions, { key: "disposition:1", fact: {
    id: "1", delegation_id: "task-B", disposition: "pending_review", created_at: at(19000), recorded_by_run_id: "run-D",
  } }, ...["A", "B", "C", "D"].map((id, i) => ({ key: "collaborationRun:run-" + id, fact: {
    id: "run-" + id, thread_id: i === 1 || i === 2 ? "member-" + id : "parent", status: "succeeded",
    elapsed_ms: [16400, 2590, 2400, 3400][i]!, total_tokens: [2048, 610, 720, 896][i]!, usage_status: "known", attempt_count: 1,
  } }))];
}

export function inspectionFixture(scene: Scene) {
  const queued = scene === "queued" || scene === "steer";
  const rejectedSteer = scene === "steerRejected";
  const team = scene === "members" || scene === "revoked" || scene === "withdrawn";
  const target = runDetailsQuerySchema.parse(rejectedSteer || scene === "rejected" || scene === "receipt" ? { by: "command", id: commandId } :
    queued ? { by: "input", id: inputId } : { by: "run", id: team ? "run-A" : runId });
  const id = target.id;
  let reads = 0;
  let denied = scene === "unavailable" || scene === "receipt";
  async function read(query: RunDetailsQuery) {
    const { cursor } = runDetailsQuerySchema.parse(query);
    reads++;
    if (scene === "loading") return new Promise<RunDetailsPage>(() => {});
    if (scene === "offline" && reads === 1) throw new Error("offline");
    if (scene === "revoked" && cursor) denied = true;
    if (denied) return "unavailable" as const;
    const page: RunDetailsPage = { mode: cursor ? "upsert" : "replace", throughSeq: 37, entries: [], firstToken: [],
      timings: [], clickToVisible: [], hasMore: false, cursor: key(100 + reads), gaps: [] };
    const add = (key: string, fact: Fact) => page.entries.push({ key, fact });
    if (scene === "empty") return runDetailsPageSchema.parse(page);
    if (scene === "rejected") {
      add("rejection:" + key(8), { stage: "rejected", reason: "Runtime:ModelUnavailable", observed_at_ms: base + 21 });
      return runDetailsPageSchema.parse(page);
    }
    if (scene === "steer" || rejectedSteer) {
      add("command:" + commandId, { command_id: commandId, input_id: inputId });
      add("input:" + inputId, { id: inputId, target_run_id: runId,
        status: rejectedSteer ? "cancelled" : "queued", delivery_mode: rejectedSteer ? "steer" : "queue",
        delivery: rejectedSteer ? "rejected" : "unknown" });
      add("run:" + runId, { id: runId, input_id: "input-earlier", status: "succeeded" });
      return runDetailsPageSchema.parse(page);
    }
    add("input:" + inputId, { id: inputId, target_run_id: null, delivery_mode: queued ? "queue" : "auto",
      delivery: queued ? "queued" : scene === "failed" ? "rejected" : "delivered" });
    if (queued) return runDetailsPageSchema.parse(page);
    const active = scene === "approval" || scene === "running";
    add("run:" + id, { id, input_id: inputId, status: active ? "running" : scene === "failed" ? "failed" : "succeeded",
      awaiting_request: scene === "approval" ? 1 : 0, wait_kind: scene === "approval" ? "approval" : null });
    if (scene === "disabled") {
      page.gaps = ["measurement_disabled"];
      return runDetailsPageSchema.parse(page);
    }
    add("selection:" + id, { id, marker_kind: "selection_changed", previous_run_id: "run-previous" });
    add("continuity:12", { version: 1, seq: 12, run_id: id, marker_kind: "context_compaction", phase: "completed" });
    add("continuity:14", { version: 1, seq: 14, run_id: id, attempt_id: attemptId, marker_kind: "context_handoff",
      previous_run_id: "run-previous", material_mode: "delta", session_reused: 1, covered_through_input_id: "input-previous",
      non_contiguous_count: 2, compaction_seq: 12 });
    if (team) page.entries.push(...resultHistory(scene === "withdrawn"));
    if (scene === "gaps") {
      page.gaps = ["expired_or_missing", "transport_unresolved", "sync_gap"];
      return runDetailsPageSchema.parse(page);
    }
    let event = 200;
    const point = (stage: string, source: Observation["point"]["source"], ms: number,
      edge: Observation["point"]["edge"] = "point", spanId = key(event), durationMs?: number) => {
      const eventId = key(++event);
      const point = { source, stage, eventId, requestId, spanId, edge, eventVersion: 1 as const,
        generation: source === "desktop" ? key(7) : generation, runId: id,
        sourceAtMs: base + ms, receivedAtMs: base + ms + 2, monotonicMs: ms, ...(source === "desktop" ? { commandId } : { attemptId }) };
      page.entries.push({ key: "point:" + point.generation + ":" + eventId, point, evidence: "measured", ...(
        durationMs === undefined ? {} : { durationMs }) });
    };
    const span = (stage: string, start: number, end: number) => {
      const source = stage === "tool" ? "provider" : "runtime";
      const spanId = key(event + 2000);
      point(stage, source, start, "start", spanId);
      point(stage, source, end, "end", spanId, end - start);
    };
    span("session_resume", 0, 1100);
    span("compaction", 1100, 2600);
    span("dispatch", 2600, 3100);
    if (scene === "failed") {
      point("dispatch_failed", "runtime", 3110);
      return runDetailsPageSchema.parse(page);
    }
    page.firstToken = [{ attemptId, evidence: "unknown" }];
    point("activity", "provider", 3250);
    if (scene === "approval") {
      point("approval", "runtime", 4100, "start");
      const pending = page.entries.at(-1);
      if (pending && "point" in pending) { pending.gap = "missing_end"; pending.evidence = "unknown"; }
    } else if (scene !== "running") {
      span("tool", 3750, 10250);
      span("approval", 5300, 13900);
      span("tool", 8200, 11700);
      page.timings.push({ generation, runId: id, attemptId, source: "runtime", stage: "combined_wait", wallMs: 10150 });
      page.timings.push({ generation, runId: id, attemptId, source: "provider", stage: "tool", wallMs: 7950,
        workMs: scene === "long" ? 61000 : 10000 });
      point("first_text", "provider", 14500);
      point("visible", "desktop", 14700);
      page.clickToVisible = [{ generation: key(7), requestId, runId: id, commandId, durationMs: 14820, delivery: "stream" }];
      span("settlement", 15300, 16400);
    }
    if (scene === "long") {
      page.hasMore = !cursor;
      for (let i = 0; i < (cursor ? 60 : 30); i++) span("tool", 3950 + i * 85, 4800 + i * 85);
    }
    return runDetailsPageSchema.parse(page);
  }
  return { target, read, targetRunId: runId };
}
