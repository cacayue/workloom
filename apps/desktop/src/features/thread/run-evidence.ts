import type { RunDetailsPage, RunDetailsQuery } from "@workloom/contracts";
import { isRejectionCode } from "./thread-failure";
import type { TFunction } from "i18next";

type Entry = RunDetailsPage["entries"][number];
export type Observation = Extract<Entry, { point: unknown }>;
export type Fact = Extract<Entry, { fact: unknown }>["fact"];
export type InspectionSource =
  | { kind: "member"; id: string; parentId: string; delegationId: string; runId: string | null; attemptId: string | null }
  | { kind: "approval"; id: string; attemptId: string | null }
  | { kind: "run"; id: string };
export type Locate = (source: InspectionSource, button: HTMLButtonElement) => void;
export type InspectionOrigin = { target: RunDetailsQuery; button: HTMLButtonElement; offset?: number };

export function originalMessage({ target, button }: InspectionOrigin) {
  if (button.checkVisibility() && target.by !== "input") return button;
  // A queued input can become a Run, or a running row can become an answer while the panel is open.
  const attr = target.by === "run" ? "data-run-id" : "data-input-id";
  const turn = target.by === "command" ? null : document.querySelector<HTMLElement>(`[${attr}="${CSS.escape(target.id)}"]`);
  return turn?.querySelector<HTMLElement>("[data-review]") || turn ||
    (button.checkVisibility() ? button : document.getElementById("message-input"));
}

export function mergeInspectionPage(previous: RunDetailsPage | undefined, next: RunDetailsPage) {
  if (!previous || next.mode === "replace") return next;
  const entries = new Map(previous.entries.map(e => [e.key, e]));
  for (const entry of next.entries) entries.set(entry.key, entry);
  return { ...next, entries: [...entries.values()] };
}

export function facts(page: RunDetailsPage, kind: string) {
  return page.entries.flatMap(entry => "fact" in entry && entry.key.startsWith(kind + ":") ? [entry.fact] : []);
}

export function clock(time: number | string) {
  return new Date(time).toLocaleTimeString([], { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3 });
}

export function elapsed(ms: number) {
  if (ms > 0 && ms < 1) return "<1 ms";
  return ms < 1000 ? Math.round(ms) + " ms" : Number((ms / 1000).toFixed(2)) + " s";
}

const stages = {
  session_resume: "inspectResume", session_reuse: "inspectReuse", session_open: "inspectOpen",
  context: "inspectHandoff", compaction: "inspectCompaction", dispatch: "inspectDispatch",
  activity: "inspectActivity", first_text: "inspectText", first_token: "inspectFirstToken",
  tool: "inspectTool", approval: "inspectDecision", user_input: "inspectAnswer", member_wait: "inspectMemberWait",
  settlement: "inspectSettle", terminal: "inspectTerminal", admission: "inspectAdmission", accepted: "inspectAccepted",
  rejected: "inspectRejected", queued: "queued", prepare: "inspectPrepared", preflight: "inspectPreflight",
  scheduled: "inspectSchedule", dispatch_failed: "inspectFailed", backfill: "inspectBackfill", replay: "inspectReplayed",
  visible: "inspectVisible",
} as const;

export function stageName(stage: string, t: TFunction<"workbench">) {
  return Object.hasOwn(stages, stage) ? t(stages[stage as keyof typeof stages]) : t("inspectEvent");
}

export function summary(page: RunDetailsPage, target: RunDetailsQuery, t: TFunction<"workbench">) {
  const command = target.by === "command" && facts(page, "command").find(row => row.command_id === target.id);
  const runs = facts(page, "run");
  const inputId = target.by === "input" ? target.id : target.by === "run"
    ? runs.find(row => row.id === target.id)?.input_id : command && command.input_id;
  const input = facts(page, "input").find(row => inputId && row.id === inputId);
  const run = target.by === "run" ? runs.find(row => row.id === target.id) :
    input && runs.find(row => row.input_id === input.id);
  const receipt = command || (target.by !== "command" && inputId &&
    facts(page, "command").find(row => row.input_id === inputId));
  const attempts = run ? facts(page, "attempt").filter(row => row.run_id === run.id) : [];
  const definite = (reason: unknown) => reason === "command_conflict" || isRejectionCode(reason);
  const refusal = target.by === "command" && !command && !page.hasMore
    ? facts(page, "rejection").find(row => definite(row.reason)) : undefined;
  const observations = page.entries.filter((e): e is Observation => "point" in e);
  const local = observations.filter(({ point }) => point.source === "runtime" || point.source === "provider");
  // A steer target contributes context, not the outcome of this send.
  const own = run || target.by === "thread" || target.by === "run" ? local : local.filter(({ point }) =>
    (inputId && point.inputId === inputId) || (target.by === "command" && point.commandId === target.id));
  const last = own.reduce<Observation | undefined>((latest, item) =>
    !latest || latest.point.receivedAtMs <= item.point.receivedAtMs ? item : latest, undefined);
  const awaiting = run?.status === "running" && !!run.awaiting_request;
  const approval = awaiting && (run.wait_kind === "approval" || run.wait_kind === "both");
  // Admission and provider delivery are independent. A later refused request cannot undo a receipt.
  const refused = !command && !page.hasMore && target.by === "command" && (!!refusal || local.some(({ point }) =>
    point.source === "runtime" && point.stage === "rejected" && definite(point.reason) && point.commandId === target.id));
  const rejected = input?.delivery === "rejected" || refused;
  const status = () => {
    if (!page.entries.length) return t("inspectEmpty");
    if (target.by === "thread") return t("inspectHistory");
    if (!run && input?.delivery === "unknown" && (input.target_run_id || input.delivery_mode === "steer")) return t("inspectSteer");
    if (!run && input?.delivery === "rejected") return t("inspectRejected");
    if (awaiting) return t(run.wait_kind === "approval" ? "phaseWaitingApproval" :
      run.wait_kind === "user_input" ? "phaseWaitingAnswer" : "phaseWaitingRequest");
    switch (run?.status) {
      case "succeeded": return t("completed");
      case "running": return t("running");
      case "failed": return t("runFailed");
      case "cancelled": return t("cancelled");
      case "queued": return t("queued");
    }
    if (page.hasMore) return t("inspectPartial");
    if (input?.delivery === "queued") return t("inspectQueued");
    if (input?.delivery === "withdrawn") return t("inspectWithdrawn");
    if (input?.delivery === "delivered") return t("inspectDelivered");
    if (refused) return t("inspectRejected");
    if (command) return t("inspectAccepted");
    return t("inspectNoRun");
  };
  const tone = run?.status === "failed" || (!run && rejected) ? "danger"
    : awaiting || !run ? "amber" : run.status === "succeeded" ? "sage" : "muted";
  return { status: status(), tone, run, input, approval, last, observations, refusal,
    attempts, admission: receipt ? "accepted" : refused ? "rejected" : "unknown",
    delivery: input?.delivery ?? "unknown",
  } as const;
}

// A notification can end after several independent reads and a disposition.
export function memberTimeline(history: Fact[], dispositions: Fact[]) {
  type Field = "at" | "claimed_at" | "ended_at" | "created_at";
  const rows: { fact: Fact; field: Field; time: number }[] = [];
  function add(fact: Fact, field: Field) {
    const value = fact[field];
    rows.push({ fact, field, time: typeof value === "string" ? Date.parse(value) : Infinity });
  }
  for (const fact of history) {
    add(fact, "at");
    if (fact.claimed_at) add(fact, "claimed_at");
  }
  for (const fact of dispositions) add(fact, "created_at");
  // Stable sorting puts consumption before the notification it closes at the same instant.
  for (const fact of history) if (fact.ended_at) add(fact, "ended_at");
  return rows.sort((a, b) => a.time - b.time);
}
