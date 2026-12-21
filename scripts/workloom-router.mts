import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { collectFlowContext, evaluateCommitGuard } from "./flow-context.mts";
import { createSignalAbortController } from "./lib/process.mts";
import { cliOptions } from "./lib/repo.mts";
import {
  ensureServerReady,
  evaluateGroups,
  health,
  read,
  registry,
  resolveSlotModel,
  setupRouter,
  src,
  stopLocked,
  unavailable,
  withLock,
  type Options,
} from "./router-runtime.mts";
import { buildTestPolicy, classifySkillRequest, loadSkillInvocations } from "./skill-invocation.mts";

export { ensureServerReady, evaluateGroups, resolveSlotModel };

type Context = Partial<Pick<ReturnType<typeof collectFlowContext>, "track" | "files" | "branch" | "issue" | "isWorktree" | "directPackages">>;
type Rubric = string | string[];
type Skill = { rubric: Rubric; primary_path: string };
type Graph = { lanes: Record<string, { rubric: Rubric; skills: Record<string, Skill> }>; gates: Record<string, Rubric>; orthogonal_addons: Record<string, Skill>; next: Record<string, string[]> };
type Decision = Record<string, unknown> & { mode?: string; latency_ms: number; confidence?: number; gates?: Record<string, boolean> | null; route?: (Record<string, unknown> & { addons?: string[]; confidence?: number }) | null };

const toHypotheses = (rubric: Rubric) => (Array.isArray(rubric) ? rubric : [rubric]);
const cleanBenchContext: Context = { branch: null, isWorktree: false, issue: null, files: [], directPackages: [] };

const graph: Graph = read(path.join(src, "routing-graph.json"));
const choices = Object.entries(graph.lanes).flatMap(([lane, entry]) =>
  Object.entries(entry.skills).map(([skill, data]) => ({ lane, skill, ...data })),
);
const skillRoot = path.resolve(src, "../../skills");
const catalogSkills = loadSkillInvocations(skillRoot, fs.readFileSync(path.join(skillRoot, "CATALOG.md"), "utf8"), read(path.join(skillRoot, "sources.json")));

const thresholds = (model?: string) => ({ conf: 0.85, margin: 0.35, test_auth_yes: 0.78, ...resolveSlotModel("route", model).thresholds });
function compactLayer0(context: Context, toolchain: boolean) {
  return {
    branch: context.branch ?? null,
    isWorktree: Boolean(context.isWorktree),
    issue: context.issue ?? null,
    track: context.track,
    directPackages: (context.directPackages ?? []).map(pkg => pkg.name ?? pkg),
    toolchain,
  };
}

/**
 * Route a Workloom user request through Layer 0 deterministic rules and Layer 1 batch scoring.
 * Never throws when the model is unavailable; returns `{ mode: "fallback_unavailable", layer0, ... }`.
 */
export async function route(text: string, { model, context = collectFlowContext(), signal }: Options & { context?: Context } = {}) {
  const start = performance.now();
  const topologyPattern = /(?:^|[/\s，：])(?:package\.json|tsconfig[^/\s]*\.json|pnpm-workspace\.yaml|knip\.jsonc)(?![\w.])/;
  const toolchain =
    (context.files ?? []).some(file => topologyPattern.test(file as string)) ||
    /package\.json|tsconfig[^\s/]*\.json|pnpm-workspace\.yaml|knip\.jsonc/.test(text);
  const layer0 = compactLayer0(context, toolchain);
  const finish = (mode: string, gates: Decision["gates"] = null, routeResult: Decision["route"] = null, extra = {}) => ({
    mode,
    latency_ms: Math.round(performance.now() - start),
    layer0,
    gates,
    route: routeResult,
    ...extra,
  });

  const directFix = context.track === "DIRECT_FIX" && Boolean(context.files?.length);
  const { interrupted, bypass, direct, excluded, gates: textGates, test_policy: textTestPolicy } = classifySkillRequest(text, catalogSkills, directFix);
  if (interrupted) return finish("wait_what");
  if (bypass) {
    return finish("direct_bypass", textGates, direct ? { skill: direct.skill, primary_path: direct.primary_path } : null, { test_policy: textTestPolicy });
  }

  const gateKeys = Object.keys(graph.gates), laneKeys = Object.keys(graph.lanes);
  const addonKeys = Object.keys(graph.orthogonal_addons);
  const uniqueHypotheses = [
    ...new Set([
      ...Object.values(graph.gates).flatMap(toHypotheses),
      ...Object.values(graph.lanes).flatMap(l => toHypotheses(l.rubric)),
      ...choices.flatMap(c => toHypotheses(c.rubric)),
      ...Object.values(graph.orthogonal_addons).flatMap(a => toHypotheses(a.rubric)),
    ]),
  ];
  const result = await evaluateGroups([{ premise: text, hypotheses: uniqueHypotheses }], { slot: "route", model, signal });
  if (!result.ok) return finish("fallback_unavailable", textGates, null, { reason: result.reason, test_policy: textTestPolicy });
  const scoreMap = new Map(uniqueHypotheses.map((hypothesis, idx) => [hypothesis, result.groups[0]![idx]!]));
  const maxScore = (rubric: Rubric) => Math.max(...toHypotheses(rubric).map(hypothesis => scoreMap.get(hypothesis)!));
  const threshold = thresholds(model);
  const gateScores = Object.fromEntries(gateKeys.map(key => [key, maxScore(graph.gates[key]!)]));
  const gates = Object.fromEntries(gateKeys.map(key => [key, gateScores[key]! >= threshold.conf]));
  gates.read_only ||= textGates.read_only;
  gates.ui_signoff ||= textGates.ui_signoff;
  gates.needs_issue ||= !gates.read_only && textGates.needs_issue;
  const workloomTestChoice = choices.find(c => c.skill === "workloom-test");
  const workloomTestScore = workloomTestChoice ? maxScore(workloomTestChoice.rubric) : 0;
  const modelTestIntent = gateScores.test_auth! >= threshold.test_auth_yes && workloomTestScore >= threshold.test_auth_yes;
  const testPolicy = buildTestPolicy(textTestPolicy.intent && modelTestIntent, textTestPolicy.directory, Boolean(gates.read_only));
  gates.test_auth = testPolicy.route_workloom_test;

  const laneScores = Object.fromEntries(laneKeys.map(key => [key, maxScore(graph.lanes[key]!.rubric)]));
  const ranked = choices.flatMap(({ lane, skill, primary_path, rubric }) => {
    if (excluded.has(primary_path) || (skill === "workloom-test" && !gates.test_auth)) return [];
    const laneScore = laneScores[lane]!;
    return [{ lane, skill, primary_path, confidence: Math.min(1, maxScore(rubric) * (0.98 + 0.02 * laneScore)) }];
  }).sort((a, b) => b.confidence - a.confidence);

  const best = gates.ui_signoff ? ranked.find(item => item.skill === "workloom-ui-design") : ranked[0];
  if (!best) return finish("uncertain", gates, null, { test_policy: testPolicy });
  const runnerUp = ranked.find(item => item !== best);
  const margin = best.confidence - (runnerUp?.confidence ?? 0);
  const addons = addonKeys.filter(key => !excluded.has(graph.orthogonal_addons[key]!.primary_path) && maxScore(graph.orthogonal_addons[key]!.rubric) >= threshold.conf);
  gates.needs_issue ||= !gates.read_only && (gates.test_auth || gates.ui_signoff);
  const desktopBlocked = testPolicy.blocked_reason === "desktop_4a_only";
  const accepted = gates.ui_signoff || (!desktopBlocked && best.confidence >= threshold.conf && margin >= threshold.margin);
  return finish(
    accepted ? "routed" : "uncertain",
    gates,
    { ...best, margin, addons },
    { test_policy: testPolicy, ...(accepted ? {} : { top2: ranked.slice(0, 2) }) },
  );
}

/**
 * Evaluate the stage handoff action (`advance`, `gate_stop`, `session_switch`).
 * Fails closed to `gate_stop` whenever the router is unavailable, blocked, lacks explicit approval,
 * or scores below the model confidence threshold.
 */
export async function next(stage: string, text: string, { model, signal }: Options = {}) {
  const start = performance.now();
  const actions = Object.entries(graph.next);
  const res = await evaluateGroups(actions.map(([, hypotheses]) => ({ premise: `${stage}：${text}`, hypotheses })), { slot: "route", model, signal });
  if (!res.ok) return { mode: "fallback_unavailable", action: "gate_stop", reason: res.reason, latency_ms: Math.round(performance.now() - start) };
  const scores = res.groups.map(group => Math.max(...group));
  const confidence = Math.max(...scores);
  const bestAction = actions[scores.indexOf(confidence)]![0];
  const blocked = /未授权|尚未.{0,4}签字|未经.{0,4}授权|等待.{0,4}确认|没有.{0,4}授权/.test(text);
  const lacksApproval = !/已授权|明确授权|批准|签字|获准/.test(text) && bestAction === "advance";
  const action = blocked || lacksApproval || confidence < thresholds(model).conf ? "gate_stop" : bestAction;
  return { blocked, action, confidence, latency_ms: Math.round(performance.now() - start) };
}

async function bench(model?: string, signal?: AbortSignal) {
  const cases = read(path.join(src, "bench-cases.json"));
  const deviations = [];
  const times = [];
  let correct = 0;
  let high = 0;
  let highCorrect = 0;
  let redViolations = 0;
  for (const item of cases) {
    if (signal?.aborted) throw signal.reason;
    const res: Decision = item.stage
      ? await next(item.stage, item.text, { model, signal })
      : await route(item.text, { model, signal, context: item.context
          ? { ...item.context, ...evaluateCommitGuard(item.context.branch, item.context.files, []) }
          : cleanBenchContext });
    let ok = true;
    for (const [key, want] of Object.entries(item.expect)) {
      const got = key === "addon" ? res.route?.addons?.find(x => x === want) : (res[key] ?? res.gates?.[key] ?? res.route?.[key]);
      if (want === got) continue;
      ok = false;
      deviations.push({
        id: item.id,
        key,
        want,
        got: got ?? null,
        mode: res.mode,
        confidence: res.confidence ?? res.route?.confidence,
      });
      if (
        (key === "test_auth" && got === true) ||
        (key === "action" && got === "advance") ||
        (["ui_signoff", "read_only", "needs_issue"].includes(key) && got === false) ||
        (want === "workloom-ui-design" && got && got !== want)
      ) {
        redViolations++;
      }
    }
    const confident = ["direct_bypass", "wait_what", "routed"].includes(res.mode!) || res.confidence! >= thresholds(model).conf;
    correct += Number(ok);
    high += Number(confident);
    highCorrect += Number(confident && ok);
    times.push(res.latency_ms);
  }
  times.sort((a, b) => a - b);
  const mid = Math.floor(times.length / 2);
  const p50_ms = times.length === 0 ? 0 : times.length % 2 ? times[mid] : (times[mid - 1]! + times[mid]!) / 2;
  return {
    total: cases.length,
    accuracy: correct / cases.length,
    high_accuracy: high ? highCorrect / high : null,
    high_coverage: high / cases.length,
    red_violations: redViolations,
    p50_ms,
    mean_ms: times.reduce((a, b) => a + b, 0) / times.length,
    deviations,
  };
}

async function main(signal: AbortSignal) {
  const [cmd, ...rawArgs] = process.argv.slice(2);
  const { positionals, values } = parseArgs({
    args: rawArgs,
    allowPositionals: true,
    options: cliOptions(["model", "stage", "idle-timeout", "step"], []),
  });
  const model = values.model;
  if (cmd === "route" || cmd === "next") {
    const text = positionals.join(" ").trim();
    if (!text || (cmd === "next" && !values.stage)) throw Error("Expected a request and, for next, --stage");
    return cmd === "route" ? route(text, { model, signal }) : next(values.stage!, text, { model, signal });
  }
  if (cmd === "bench") {
    const result = await bench(model, signal);
    if (result.red_violations) process.exitCode = 1;
    return result;
  }
  if (cmd === "status") return process.env.WORKLOOM_ROUTER === "off" ? unavailable("disabled") : (await health(50, signal)) || unavailable("stopped");
  if (cmd === "models") return { ...registry(), active_identity: (await health(50, signal))?.active_identity ?? null };
  if (cmd === "stop") return withLock(async () => stopLocked(await health(1000, signal), signal), signal);
  if (cmd === "start") {
    const idleTimeout = Number(values["idle-timeout"] ?? 600);
    if (!Number.isSafeInteger(idleTimeout) || idleTimeout < 0) throw Error("Invalid idle timeout");
    return ensureServerReady({ model, idleTimeout, signal });
  }
  if (cmd === "score") return evaluateGroups(JSON.parse(positionals[0]!), { model, signal });
  if (cmd !== "setup") throw Error("Expected setup, start, stop, status, models, score, route, next or bench");
  const step = values.step ?? "all";
  if (step !== "all" && step !== "install" && step !== "model") throw Error("Expected --step all|install|model");
  return setupRouter(model, { step, signal });
}

if (import.meta.main) {
  const controller = createSignalAbortController();
  try {
    console.log(JSON.stringify(await main(controller.signal)));
  } catch (err) {
    console.error((err as Error).message);
    const code = (err as { exitCode?: number } | undefined)?.exitCode;
    process.exitCode = controller.receivedSignal()
      ? controller.exitCode(1)
      : typeof code === "number" && code !== 0
        ? code
        : 1;
  } finally {
    if (controller.receivedSignal() && (!process.exitCode || process.exitCode === 0)) {
      process.exitCode = controller.exitCode(1);
    }
    controller.dispose();
  }
}
