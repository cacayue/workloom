import type { RunDetailsPage, RunDetailsQuery } from "@workloom/contracts";
import type { TFunction } from "i18next";

type Entry = RunDetailsPage["entries"][number];
export type Observation = Extract<Entry, { point: unknown }>;
export type Fact = Extract<Entry, { fact: unknown }>["fact"];
export type Locate = (source: { kind: "member" | "approval" | "run"; id: string }) => void;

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
  const inputId = target.by === "input" ? target.id : command && command.input_id;
  const input = facts(page, "input").find(row => inputId && row.id === inputId);
  const runs = facts(page, "run");
  const run = target.by === "run" ? runs.find(row => row.id === target.id) :
    input && (runs.find(row => row.input_id === input.id) ?? runs.find(row => row.id === input.target_run_id));
  const refusal = facts(page, "rejection")[0];
  const observations = page.entries.filter((e): e is Observation => "point" in e);
  const local = observations.filter(({ point }) => point.source === "runtime" || point.source === "provider");
  const last = local.reduce<Observation | undefined>((latest, item) =>
    !latest || latest.point.receivedAtMs <= item.point.receivedAtMs ? item : latest, undefined);
  const awaiting = run?.status === "running" && !!run.awaiting_request;
  const approval = awaiting && (run.wait_kind === "approval" || run.wait_kind === "both");
  const status = () => {
    if (!page.entries.length) return t("inspectEmpty");
    if (target.by === "thread") return t("inspectHistory");
    if (input?.delivery_mode === "steer" && input.delivery === "unknown") return t("inspectSteer");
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
    if (refusal || last?.point.stage === "rejected") return t("inspectRejected");
    return t("inspectNoRun");
  };
  const tone = run?.status === "failed" || (!run && refusal) ? "danger"
    : awaiting || !run ? "amber" : run.status === "succeeded" ? "sage" : "muted";
  return { status: status(), tone, run, input, approval, last, observations, refusal } as const;
}
