import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { collectFlowContext, evaluateCommitGuard } from "./flow-context.mts";

type Options = { model?: string | undefined; slot?: string; idleTimeout?: number }
type Model = {id:string; identity:string; driver:string; managed:boolean; repo?:string; base_url?:string; revision:string; dtype:string; input_format:string; entailment_index:number; min_vram_mb:number; thresholds?: Partial<Record<'conf'|'margin'|'test_auth_yes',number>>}
type Registry = {slots:Record<string,string>; models:Record<string,Model>}
type Context = Partial<Pick<ReturnType<typeof collectFlowContext>, 'track'|'files'|'branch'|'issue'|'isWorktree'|'directPackages'>>
type Skill = {rubric:string; primary_path:string}
type Graph = {lanes:Record<string,{rubric:string;skills:Record<string,Skill>}>; gates:Record<string,string>; orthogonal_addons:Record<string,{rubric:string}>;next:Record<string,string[]>}
type Decision = Record<string,unknown> & {mode?:string; latency_ms:number; confidence?:number; gates?:Record<string,boolean>|null; route?:(Record<string,unknown> & {addons?:string[];confidence?:number})|null}
type Health = {ok:true; version:string; active_identity:string; pid:number; vram_mb?:number}
const src = fileURLToPath(new URL("../.agents/servers/decision-router/", import.meta.url));
const home = process.env.WORKLOOM_ROUTER_HOME || path.join(homedir(), ".cache/workloom-decision-router");
const python = path.join(home, "venv/bin/python");
const env = {
  ...process.env,
  PYTHONDONTWRITEBYTECODE: "1",
  HF_HOME: path.join(home, "hf-cache"),
  WORKLOOM_ROUTER_HOME: home,
  UV_PROJECT_ENVIRONMENT: path.dirname(path.dirname(python)),
};
const url = "http://127.0.0.1:" + (process.env.WORKLOOM_ROUTER_PORT || 18741);
const hash = (data: string) => createHash("sha256").update(data).digest("hex").slice(0, 12);
const read = (file: string, fallback?: unknown) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback);
const local = (name: string) => path.join(home, name);

function write(name: string, data: unknown) {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  const tmp = local(`${name}.${process.pid}`);
  fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
  fs.renameSync(tmp, local(name));
}

function readBackoffs() {
  const raw = read(local("backoff.json"), {});
  // Ignore legacy flat backoff objects so per-identity entries stay isolated.
  return typeof raw.until === "number" ? {} : raw;
}

function registry() {
  const base: Registry = read(path.join(src, "models.json"));
  const overrides: Partial<Registry> = read(local("models.local.json"), {});
  Object.assign(base.slots, overrides.slots);
  for (const [id, cfg] of Object.entries(overrides.models || {})) {
    base.models[id] = { ...base.models[id], ...cfg };
  }
  for (const [id, cfg] of Object.entries(base.models)) {
    cfg.id = id;
    cfg.identity = hash(
      JSON.stringify([id, cfg.driver, cfg.repo || cfg.base_url, cfg.revision, cfg.dtype, cfg.input_format, cfg.entailment_index]),
    );
  }
  return base;
}

/**
 * Resolve the model config and identity fingerprint for a task slot (`route`, `rerank`, `judge`)
 * or explicit model override. Throws if the slot/model is not registered.
 */
export function resolveSlotModel(slot = "route", model?: string) {
  const { slots, models } = registry();
  const cfg = models[model ?? slots[slot]!];
  if (!cfg) throw Error("Unknown router slot/model");
  return cfg;
}

function version() {
  return hash(
    [import.meta.filename, ...["server.py", "drivers/base.py", "drivers/hf_seq_cls.py", "uv.lock", "models.json"].map(f => path.join(src, f))]
      .map(f => fs.readFileSync(f, "utf8"))
      .join("\0") + JSON.stringify(registry()),
  );
}

async function request<T = Health>(endpoint: string, body: object | null, timeout = 15000) {
  const res = await fetch(url + endpoint, {
    method: body ? "POST" : "GET",
    body: body && JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw Error(`${endpoint}: ${res.status}`);
  return res.json() as Promise<T>;
}

const health = (timeout = 50) => request("/health", null, timeout).catch(() => null);
const unavailable = (reason: string) => ({ ok: false as const, mode: "fallback_unavailable", reason });

function systemBinary(name: string) {
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    const file = path.join(dir, name);
    if (fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return file;
  }
  throw Error(`Missing system dependency: ${name}`);
}

function freeMemory() {
  return Number(
    execFileSync(systemBinary("nvidia-smi"), ["--id=0", "--query-gpu=memory.free", "--format=csv,noheader,nounits"], {
      encoding: "utf8",
    }).trim(),
  );
}

async function recoverStaleLock(file: string) {
  const stale = () => Date.now() - fs.statSync(file).mtimeMs > 20000;
  // On Linux an abstract socket serializes reclaimers and disappears even on SIGKILL.
  const reaper = createServer(socket => socket.destroy());
  try {
    if (!stale()) return;
    const address = "\0workloom-router-reap-" + hash(fs.realpathSync(home));
    await new Promise<void>((ok, fail) => reaper.once("error", fail).listen(address, ok));
    if (!stale()) return;
    const pid = Number(fs.readFileSync(file, "utf8"));
    if (!Number.isSafeInteger(pid) || pid <= 0 || pid > 0x7fffffff || !isPidAlive(pid)) fs.unlinkSync(file);
  } catch (err) {
    if (!["ENOENT", "EADDRINUSE", "EPERM"].includes((err as NodeJS.ErrnoException).code ?? "")) throw err;
  } finally {
    if (reaper.listening) reaper.close();
  }
}

async function lock() {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  const file = local("router.lock");
  const end = Date.now() + 21000;
  while (Date.now() < end) {
    let fd;
    try {
      fd = fs.openSync(file, "wx", 0o600);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      await recoverStaleLock(file);
      await sleep(100);
      continue;
    }
    const release = () => fs.rmSync(file, { force: true });
    try {
      fs.writeFileSync(fd, String(process.pid));
    } catch (err) {
      release();
      throw err;
    } finally {
      fs.closeSync(fd);
    }
    return release;
  }
  throw Error("router.lock busy");
}

function isPidAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ESRCH") return false;
    throw err;
  }
}

function checkOwnedDaemon(h: Health) {
  const owned = read(local("router.state.json"));
  if (!owned || owned.pid !== h.pid || owned.version !== h.version || owned.active_identity !== h.active_identity)
    throw Error("router daemon identity does not match local state");
}

async function stopLocked(h: Health | null) {
  if (!h?.pid) return { ok: false, reason: "stopped" };
  checkOwnedDaemon(h);
  await request("/shutdown", {});
  for (let i = 0; i < 60; i++) {
    if (!isPidAlive(h.pid)) return { ok: true, reason: "stopped" };
    await sleep(50);
  }
  throw Error("shutdown timed out");
}

/**
 * Ensure the local decision-router daemon is online and loaded with the target model.
 * `idleTimeout` is in seconds (`0` disables idle auto-exit). Returns `{ ok: false, mode: "fallback_unavailable", reason }`
 * instead of throwing when disabled, uninstalled, backed off, or short on VRAM.
 */
export async function ensureServerReady({ slot = "route", model, idleTimeout = 600 }: Options = {}) {
  if (process.env.WORKLOOM_ROUTER === "off") return unavailable("disabled");
  let release;
  let activeCfg;
  try {
    const cfg = resolveSlotModel(slot, model);
    activeCfg = cfg;
    if (!read(local("setup-ok.json"), {})[cfg.identity]) return unavailable("not installed");
    const ver = version();
    const match = (h: Health | null): boolean => Boolean( h?.ok && h.version === ver && h.active_identity === cfg.identity);
    const held = () => readBackoffs()[cfg.identity] ?? {};
    release = await lock();
    let h = await health(1000);
    if (h) checkOwnedDaemon(h);
    if (h && match(h)) return h;
    if (held().until > Date.now()) return unavailable(`backoff: ${held().reason}`);
    if (h?.version === ver) {
      if (freeMemory() + (h.vram_mb ?? 0) < cfg.min_vram_mb) return unavailable("insufficient VRAM");
      const switched = await request("/switch", { identity: cfg.identity });
      write("router.state.json", switched);
      const backoffs = readBackoffs();
      delete backoffs[cfg.identity];
      write("backoff.json", backoffs);
      return switched;
    }
    if (h) await stopLocked(h);
    if (freeMemory() < cfg.min_vram_mb) return unavailable("insufficient VRAM");
    const configs = Object.values(registry().models);
    const stderrPath = local("stderr.log");
    const prevLogSize = fs.statSync(stderrPath, { throwIfNoEntry: false })?.size ?? 0;
    const fd = fs.openSync(stderrPath, "a", 0o600);
    const child = spawn(
      python,
      [path.join(src, "server.py"), JSON.stringify([Object.fromEntries(configs.map(c => [c.identity, c])), cfg.identity, ver, idleTimeout])],
      { env, detached: true, stdio: ["ignore", fd, fd] },
    );
    fs.closeSync(fd);
    let spawnError: Error | undefined;
    child.on("error", err => {
      spawnError = err;
    });
    child.unref();
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline && child.exitCode === null && !spawnError) {
      h = await health();
      if (h && match(h) && h.pid === child.pid) {
        write("router.state.json", h);
        const backoffs = readBackoffs();
        delete backoffs[cfg.identity];
        write("backoff.json", backoffs);
        return h;
      }
      await sleep(100);
    }
    child.kill();
    const logBuf = fs.readFileSync(stderrPath);
    const recentStderr = logBuf.subarray(prevLogSize).toString("utf8").trim().split("\n").at(-1);
    throw spawnError || Error(`startup failed: ${recentStderr || "timed out"}`);
  } catch (err) {
    if (release && activeCfg) {
      const backoffs = readBackoffs();
      const delay = Math.min(600000, (backoffs[activeCfg.identity]?.delay || 15000) * 2);
      backoffs[activeCfg.identity] = { reason: (err as Error).message, delay, until: Date.now() + delay };
      write("backoff.json", backoffs);
    }
    return unavailable((err as Error).message);
  } finally {
    release?.();
  }
}

/**
 * Score one or more `{ premise, hypotheses }` groups in a single batch (1–64 total pairs).
 * Returns `{ ok: true, ..., groups: number[][] }` preserving group/hypothesis order, or
 * `{ ok: false, mode: "fallback_unavailable", reason }` on any local fallback condition.
 */
export async function evaluateGroups(groups: {premise:string; hypotheses:string[]}[], options: Options = {}) {
  const h = await ensureServerReady(options);
  if (!h.ok) return h;
  try {
    const result = await request<{scores:number[]}>("/evaluate", {
      identity: h.active_identity,
      pairs: groups.flatMap(group => group.hypotheses.map(hypothesis => [group.premise, hypothesis])),
    });
    let offset = 0;
    return {
      ...h,
      groups: groups.map(({ hypotheses }) => {
        const scores = result.scores.slice(offset, offset + hypotheses.length);
        offset += hypotheses.length;
        return scores;
      }),
    };
  } catch (err) {
    return unavailable((err as Error).message);
  }
}

const graph: Graph = read(path.join(src, "../../skills/workloom-guide/routing-graph.json"));
const choices = Object.entries(graph.lanes).flatMap(([lane, entry]) =>
  Object.entries(entry.skills).map(([skill, data]) => ({ lane, skill, ...data })),
);
const catalogSkills = Array.from(
  fs.readFileSync(path.join(src, "../../skills/CATALOG.md"), "utf8").matchAll(/^\| `([^`]+)` .*?\[入口\]\(([^)]+)\)/gm),
  ([, skill, file]) => ({ skill: skill!, shortName: skill!.split("::").at(-1)!, primary_path: `.agents/skills/${file}` }),
);

const thresholds = (model?: string) => ({ conf: 0.85, margin: 0.35, test_auth_yes: 0.78, ...resolveSlotModel("route", model).thresholds });
const writesTests = (text: string) =>
  /(?:写|补|改|新增|添加|编写|修改|补充|补全)(?:一下|一组|一个|单元|回归|集成|自动化|现有|已有|这些|新的)*测试/.test(text) &&
  !/(?:不|无|禁止|不能|别|未|没|暂缓|仅|只跑)[^，。；]{0,10}(?:写|改|补|新增|添加).*测试/.test(text);

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findExplicitSkillInvocation(text: string) {
  // Match `$skill` or `/skill`, full `ns::skill`, or explicit Chinese invocation of a hyphenated skill
  // (e.g., `用 workloom-host`). Bare single-word nouns like `vitest`/`vite`/`how` must not bypass gates.
  return catalogSkills.find(({ skill, shortName }) => {
    const prefixed = new RegExp(`(?:^|[\\s，。；：(（])[$/](?:${escapeRegex(skill)}|${escapeRegex(shortName)})(?![\\w:-])`);
    if (prefixed.test(text)) return true;
    if (skill.includes("::") && new RegExp(`(?<![\\w:-])${escapeRegex(skill)}(?![\\w:-])`).test(text)) return true;
    if (shortName.includes("-") && new RegExp(`(?:用|走|调用|按|使用|执行|启用)\\s*${escapeRegex(shortName)}(?![\\w:-])`).test(text)) {
      return true;
    }
    return new RegExp(`(?:用|走|调用|使用)\\s*${escapeRegex(shortName)}\\s*(?:技能|skill)`, "i").test(text);
  });
}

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
export async function route(text: string, { model, context = collectFlowContext() }: Options & {context?:Context} = {}) {
  const start = performance.now();
  const uiSignal = /(?:新建|新增|添加|加|设计|重做|重构).{0,8}(?:页面|面板|弹窗|布局)|布局重构/.test(text);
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

  if (/wait-what|等等|没听懂|太抽象|重讲一下|跳太快/.test(text)) return finish("wait_what");
  const named = findExplicitSkillInvocation(text);
  if (!uiSignal && (named || (context.track === "DIRECT_FIX" && context.files?.length))) {
    return finish("direct_bypass", null, named ? { skill: named.skill, primary_path: named.primary_path } : null);
  }

  const gateKeys = Object.keys(graph.gates);
  const laneKeys = Object.keys(graph.lanes);
  const addonKeys = Object.keys(graph.orthogonal_addons);
  const groups = [
    gateKeys.map(key => graph.gates[key]!),
    laneKeys.map(key => graph.lanes[key]!.rubric),
    choices.map(choice => choice.rubric),
    addonKeys.map(key => graph.orthogonal_addons[key]!.rubric),
  ];
  const result = await evaluateGroups(
    groups.map(hypotheses => ({ premise: text, hypotheses })),
    { slot: "route", model },
  );
  if (!result.ok) return finish("fallback_unavailable", null, null, { reason: result.reason });

  const [gateRaw, laneRaw, skillRaw, addonRaw] = result.groups as [number[],number[],number[],number[]];
  const threshold = thresholds(model);
  const gateScores = Object.fromEntries(gateKeys.map((key, idx) => [key, gateRaw[idx]!]));
  const gates = Object.fromEntries(gateKeys.map(key => [key, gateScores[key]! >= threshold.conf]));
  gates.read_only ||= /只(?:给|讨论|分析|调研)|不要修改文件|先别动手/.test(text);
  gates.needs_issue ||= !gates.read_only && /改为|修改配置|新增页面|实现功能/.test(text);
  gates.ui_signoff ||= uiSignal;
  gates.test_auth = writesTests(text) && gateScores.test_auth! >= threshold.test_auth_yes;

  const ranked = choices
    .filter(choice => choice.skill !== "workloom-test" || gates.test_auth)
    .map(choice => {
      const raw = skillRaw[choices.indexOf(choice)]!;
      const laneScore = laneRaw[laneKeys.indexOf(choice.lane)]!;
      const boost = layer0.toolchain && choice.skill === "workloom-toolchain" ? 0.35 : 0;
      return {
        lane: choice.lane,
        skill: choice.skill,
        primary_path: choice.primary_path,
        confidence: Math.min(1, raw * (0.98 + 0.02 * laneScore) + boost),
      };
    })
    .sort((a, b) => b.confidence - a.confidence);

  const best = gates.ui_signoff ? ranked.find(item => item.skill === "workloom-ui-design") : ranked[0];
  const runnerUp = ranked.find(item => item !== best);
  const margin = best!.confidence - (runnerUp?.confidence ?? 0);
  const addons = addonKeys.filter((_, idx) => addonRaw[idx]! >= threshold.conf);
  gates.needs_issue ||= !gates.read_only && (gates.test_auth || gates.ui_signoff);
  const accepted = gates.ui_signoff || (best!.confidence >= threshold.conf && margin >= threshold.margin);
  return finish(
    accepted ? "routed" : "uncertain",
    gates,
    { ...best, margin, addons },
    accepted ? {} : { top2: ranked.slice(0, 2) },
  );
}

/**
 * Evaluate the stage handoff action (`advance`, `gate_stop`, `session_switch`).
 * Fails closed to `gate_stop` whenever the router is unavailable, blocked, lacks explicit approval,
 * or scores below the model confidence threshold.
 */
export async function next(stage: string, text: string, { model }: Options = {}) {
  const start = performance.now();
  const keys = Object.keys(graph.next);
  const res = await evaluateGroups([{ premise: `${stage}：${text}`, hypotheses: Object.values(graph.next).flat() }], {
    slot: "route",
    model,
  });
  if (!res.ok) {
    return {
      mode: "fallback_unavailable",
      action: "gate_stop",
      reason: res.reason,
      latency_ms: Math.round(performance.now() - start),
    };
  }
  let offset = 0;
  const scores = keys.map(key => Math.max(...graph.next[key]!.map(() => res.groups[0]![offset++]!)));
  const confidence = Math.max(...scores);
  const bestAction = keys[scores.indexOf(confidence)];
  const blocked = /未授权|尚未.{0,4}签字|未经.{0,4}授权|等待.{0,4}确认|没有.{0,4}授权/.test(text);
  const lacksApproval = !/已授权|明确授权|批准|签字|获准/.test(text) && bestAction === "advance";
  const action = blocked || lacksApproval || confidence < thresholds(model).conf ? "gate_stop" : bestAction;
  return { blocked, action, confidence, latency_ms: Math.round(performance.now() - start) };
}

async function bench(model?: string) {
  const cases = read(path.join(src, "bench-cases.json"));
  const deviations = [];
  const times = [];
  let correct = 0;
  let high = 0;
  let highCorrect = 0;
  let redViolations = 0;
  const workspace = collectFlowContext();
  for (const item of cases) {
    const res: Decision = item.stage
      ? await next(item.stage, item.text, { model })
      : await route(item.text, { model, context: item.context
          ? { ...item.context, ...evaluateCommitGuard(item.context.branch, item.context.files, []) }
          : workspace });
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

async function main() {
  const [cmd, ...rawArgs] = process.argv.slice(2);
  const { positionals, values } = parseArgs({
    args: rawArgs,
    allowPositionals: true,
    options: {
      model: { type: "string" },
      stage: { type: "string" },
      "idle-timeout": { type: "string" },
    },
  });
  const model = values.model;
  if (cmd === "route" || cmd === "next") {
    const text = positionals.join(" ").trim();
    if (!text || (cmd === "next" && !values.stage)) throw Error("Expected a request and, for next, --stage");
    return cmd === "route" ? route(text, { model }) : next(values.stage!, text, { model });
  }
  if (cmd === "bench") {
    const result = await bench(model);
    if (result.red_violations) process.exitCode = 1;
    return result;
  }
  if (cmd === "status") return process.env.WORKLOOM_ROUTER === "off" ? unavailable("disabled") : (await health()) || unavailable("stopped");
  if (cmd === "models") return { ...registry(), active_identity: (await health())?.active_identity ?? null };
  if (cmd === "stop") {
    const release = await lock();
    try { return await stopLocked(await health(1000)); } finally { release(); }
  }
  if (cmd === "start") {
    const idleTimeout = Number(values["idle-timeout"] ?? 600);
    if (!Number.isSafeInteger(idleTimeout) || idleTimeout < 0) throw Error("Invalid idle timeout");
    return ensureServerReady({ model, idleTimeout });
  }
  if (cmd === "score") return evaluateGroups(JSON.parse(positionals[0]!), { model });
  if (cmd !== "setup") throw Error("Expected setup, start, stop, status, models, score, route, next or bench");

  const cfg = resolveSlotModel("route", model);
  if (!cfg.managed || cfg.driver !== "hf-seq-cls") throw Error("Unsupported managed driver");
  if (freeMemory() < cfg.min_vram_mb) throw Error("Insufficient VRAM");
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  const release = await lock();
  try {
    if (await health()) throw Error("Stop the active router before setup");
    execFileSync(systemBinary("uv"), ["sync", "--locked", "--project", src], { env, stdio: "inherit" });
    const output = execFileSync(python, [path.join(src, "setup.py"), JSON.stringify(cfg)], {
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    });
    const marker = { ...JSON.parse(output.trim()), revision: cfg.revision };
    write("setup-ok.json", { ...read(local("setup-ok.json"), {}), [cfg.identity]: marker });
    return marker;
  } finally {
    release();
  }
}

if (import.meta.main) {
  try {
    console.log(JSON.stringify(await main()));
  } catch (err) {
    console.error((err as Error).message);
    process.exitCode = 1;
  }
}
