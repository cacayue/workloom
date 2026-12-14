import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { runProcess, terminateProcessTree } from "./lib/process.mts";
import { readJson } from "./lib/repo.mts";

export type Options = { model?: string | undefined; slot?: string; idleTimeout?: number; signal?: AbortSignal | undefined };
export type Model = {
  id: string; identity: string; driver: string; managed: boolean; repo?: string; base_url?: string;
  revision: string; dtype: string; input_format: string; entailment_index: number; min_vram_mb: number;
  thresholds?: Partial<Record<"conf" | "margin" | "test_auth_yes", number>>;
};
type Registry = { slots: Record<string, string>; models: Record<string, Model> };
export type Health = { ok: true; version: string; active_identity: string; pid: number; vram_mb?: number };

export const src = path.resolve(import.meta.dirname, "../.agents/servers/decision-router");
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
export const read = (file: string, fallback?: unknown) => (fs.existsSync(file) ? readJson(file) : fallback);
const local = (name: string) => path.join(home, name);

function write(name: string, data: unknown) {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  const tmp = local(`${name}.${process.pid}`);
  fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
  fs.renameSync(tmp, local(name));
}

function backoffs() {
  const entries = read(local("backoff.json"), {});
  // Ignore legacy flat backoff objects so per-identity entries stay isolated.
  return typeof entries.until === "number" ? {} : entries;
}

function markReady(state: Health, identity: string) {
  write("router.state.json", state);
  const entries = backoffs();
  delete entries[identity];
  write("backoff.json", entries);
  return state;
}

export function registry() {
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
    [
      path.join(import.meta.dirname, "workloom-router.mts"),
      import.meta.filename,
      ...["server.py", "drivers/base.py", "drivers/hf_seq_cls.py", "uv.lock", "models.json"].map(f => path.join(src, f)),
    ]
      .map(f => fs.readFileSync(f, "utf8"))
      .join("\0") + JSON.stringify(registry()),
  );
}

async function request<T = Health>(endpoint: string, body: object | null, timeout = 15000, signal?: AbortSignal) {
  const timeoutSignal = AbortSignal.timeout(timeout);
  const res = await fetch(url + endpoint, {
    method: body ? "POST" : "GET",
    body: body && JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
    signal: signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal,
  });
  if (!res.ok) throw Error(`${endpoint}: ${res.status}`);
  return res.json() as Promise<T>;
}

export const health = (timeout = 50, signal?: AbortSignal) => request("/health", null, timeout, signal).catch(() => null);
export const unavailable = (reason: string) => ({ ok: false as const, mode: "fallback_unavailable", reason });

function systemBinary(name: string) {
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    const file = path.join(dir, name);
    if (fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return file;
  }
  throw Error(`Missing system dependency: ${name}`);
}

async function freeMemory(signal?: AbortSignal) {
  const res = await runProcess(
    systemBinary("nvidia-smi"),
    ["--id=0", "--query-gpu=memory.free", "--format=csv,noheader,nounits"],
    { stdin: "ignore", stdout: "pipe", stderr: "pipe", timeoutMs: 10_000, ...(signal ? { signal } : {}) },
  );
  if (res.outcome !== "succeeded") {
    const err = new Error(res.stderr.trim() || res.error?.message || `nvidia-smi failed (${res.exitCode})`) as Error & { exitCode?: number };
    if (res.outcome === "cancelled") err.exitCode = res.exitCode;
    throw err;
  }
  return Number(res.stdout.trim());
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

async function lock(signal?: AbortSignal) {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  const file = local("router.lock");
  const end = Date.now() + 21000;
  while (Date.now() < end) {
    if (signal?.aborted) throw signal.reason;
    let fd;
    try {
      fd = fs.openSync(file, "wx", 0o600);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      await recoverStaleLock(file);
      await sleep(100, undefined, signal ? { signal } : undefined);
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

export async function withLock<T>(action: () => Promise<T>, signal?: AbortSignal) {
  const release = await lock(signal);
  try { return await action(); } finally { release(); }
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

export async function stopLocked(h: Health | null, signal?: AbortSignal) {
  if (!h?.pid) return { ok: false, reason: "stopped" };
  checkOwnedDaemon(h);
  await request("/shutdown", {}, 15000, signal);
  for (let i = 0; i < 60; i++) {
    if (signal?.aborted) throw signal.reason;
    if (!isPidAlive(h.pid)) return { ok: true, reason: "stopped" };
    await sleep(50, undefined, signal ? { signal } : undefined);
  }
  throw Error("shutdown timed out");
}

/**
 * Ensure the local decision-router daemon is online and loaded with the target model.
 * `idleTimeout` is in seconds (`0` disables idle auto-exit). Returns `{ ok: false, mode: "fallback_unavailable", reason }`
 * instead of throwing when disabled, uninstalled, backed off, or short on VRAM.
 */
export async function ensureServerReady({ slot = "route", model, idleTimeout = 600, signal }: Options = {}) {
  if (process.env.WORKLOOM_ROUTER === "off") return unavailable("disabled");
  if (signal?.aborted) return unavailable("cancelled");
  let release;
  let activeCfg;
  try {
    const cfg = resolveSlotModel(slot, model);
    activeCfg = cfg;
    if (!read(local("setup-ok.json"), {})[cfg.identity]) return unavailable("not installed");
    const ver = version();
    const match = (h: Health | null): boolean => Boolean(h?.ok && h.version === ver && h.active_identity === cfg.identity);
    release = await lock(signal);
    let h = await health(1000, signal);
    if (h) checkOwnedDaemon(h);
    if (h && match(h)) return h;
    const held = backoffs()[cfg.identity];
    if (held?.until > Date.now()) return unavailable(`backoff: ${held.reason}`);
    if (h?.version === ver) {
      if ((await freeMemory(signal)) + (h.vram_mb ?? 0) < cfg.min_vram_mb) return unavailable("insufficient VRAM");
      return markReady(await request("/switch", { identity: cfg.identity }, 15000, signal), cfg.identity);
    }
    if (h) await stopLocked(h, signal);
    if ((await freeMemory(signal)) < cfg.min_vram_mb) return unavailable("insufficient VRAM");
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
    while (Date.now() < deadline && child.exitCode === null && !spawnError && !signal?.aborted) {
      h = await health(50, signal);
      if (h && match(h) && h.pid === child.pid) return markReady(h, cfg.identity);
      await sleep(100, undefined, signal ? { signal } : undefined).catch(() => {});
    }
    await terminateProcessTree(child.pid, { detached: process.platform !== "win32", child });
    if (signal?.aborted) return unavailable("cancelled");
    const logBuf = fs.readFileSync(stderrPath);
    const recentStderr = logBuf.subarray(prevLogSize).toString("utf8").trim().split("\n").at(-1);
    throw spawnError || Error(`startup failed: ${recentStderr || "timed out"}`);
  } catch (err) {
    if (signal?.aborted) return unavailable("cancelled");
    if (release && activeCfg) {
      const entries = backoffs();
      const delay = Math.min(600000, (entries[activeCfg.identity]?.delay || 15000) * 2);
      entries[activeCfg.identity] = { reason: (err as Error).message, delay, until: Date.now() + delay };
      write("backoff.json", entries);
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
export async function evaluateGroups(groups: { premise: string; hypotheses: string[] }[], options: Options = {}) {
  const h = await ensureServerReady(options);
  if (!h.ok) return h;
  try {
    const result = await request<{ scores: number[] }>("/evaluate", {
      identity: h.active_identity,
      pairs: groups.flatMap(group => group.hypotheses.map(hypothesis => [group.premise, hypothesis])),
    }, 15000, options.signal);
    let offset = 0;
    const partition = groups.map(({ hypotheses }) => {
      const start = offset;
      offset += hypotheses.length;
      return result.scores.slice(start, offset);
    });
    return { ...h, groups: partition };
  } catch (err) {
    return unavailable((err as Error).message);
  }
}

async function installRouterEnv(signal?: AbortSignal) {
  const res = await runProcess(systemBinary("uv"), ["sync", "--locked", "--project", src], {
    env,
    stdin: "ignore",
    stdout: "stderr",
    stderr: "inherit",
    timeoutMs: 300_000,
    ...(signal ? { signal } : {}),
  });
  if (res.outcome !== "succeeded") {
    const err = new Error(res.error?.message || `uv sync 失败 (${res.exitCode})`) as Error & { exitCode?: number };
    if (res.outcome === "cancelled" || res.outcome === "timed_out") err.exitCode = res.exitCode;
    throw err;
  }
}

async function prepareRouterModel(cfg: Model, signal?: AbortSignal) {
  const res = await runProcess(python, [path.join(src, "setup.py"), JSON.stringify(cfg)], {
    env,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "inherit",
    timeoutMs: 600_000,
    ...(signal ? { signal } : {}),
  });
  if (res.outcome !== "succeeded") {
    const err = new Error(res.error?.message || `setup.py 失败 (${res.exitCode})`) as Error & { exitCode?: number };
    if (res.outcome === "cancelled" || res.outcome === "timed_out") err.exitCode = res.exitCode;
    throw err;
  }
  const parsed = JSON.parse(res.stdout.trim()) as Record<string, unknown>;
  return { ...parsed, revision: cfg.revision };
}

export async function setupRouter(model?: string, options: { readonly step?: "all" | "install" | "model"; readonly signal?: AbortSignal } = {}) {
  const step = options.step ?? "all";
  const cfg = resolveSlotModel("route", model);
  if (!cfg.managed || cfg.driver !== "hf-seq-cls") throw Error("Unsupported managed driver");
  if (step !== "install" && (await freeMemory(options.signal)) < cfg.min_vram_mb) throw Error("Insufficient VRAM");
  return withLock(async () => {
    if (await health(1000, options.signal)) throw Error("Stop the active router before setup");
    if (step === "install") {
      await installRouterEnv(options.signal);
      return { step: "install", ok: true, env: path.dirname(path.dirname(python)) };
    }
    if (step === "all") await installRouterEnv(options.signal);
    const marker = await prepareRouterModel(cfg, options.signal);
    write("setup-ok.json", { ...read(local("setup-ok.json"), {}), [cfg.identity]: marker });
    return marker;
  }, options.signal);
}
