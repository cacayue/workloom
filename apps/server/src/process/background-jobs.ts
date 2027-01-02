import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { z } from "zod";
import { jobListSchema, type BackgroundJob, type JobControl } from "@workloom/contracts";
import { RuntimeError } from "../shared/runtime-errors.ts";

const exec = promisify(execFile);
const word = z.string().min(1).max(4096).regex(/^[^\0]+$/);
export const startJobSchema = z.strictObject({
  name: word.max(128), command: word, args: z.array(word).max(128),
  requestKey: word.max(128), preview: z.string().url().refine(value => {
    const url = new URL(value);
    return url.protocol === "http:" && url.hostname === "127.0.0.1" && !!url.port && !url.username && !url.password;
  }).exactOptional(),
});
type Spec = z.infer<typeof startJobSchema>;
type Entry = {
  spec: Spec; cwd: string; view: BackgroundJob; unit: string;
  closed: Promise<void>; stopping: boolean;
};
type Restart = { id: string; result: Promise<BackgroundJob> };
const busy = () => new RuntimeError("Workspace:Busy");
const restartKey = (sourceId: string, id: string) => `job-restart:${sourceId}:${id}`;
const live = (job: Entry) => ["running", "ready", "starting", "unknown"].includes(job.view.status);
const redact = (text: string) => text.replace(/(authorization:|bearer|password|token|secret|api[_-]?key)[ :=]+[^\r\n]+/gi, "$1 [redacted]");

// Only advertise the loopback page when its listener belongs to this service unit.
async function ready(job: Entry, url: string) {
  const port = new URL(url).port;
  const { stdout } = await exec("/usr/bin/ss", ["-H", "-ltnp", "sport", "=", ":" + port], { timeout: 1500 });
  const owners = [...stdout.matchAll(/pid=(\d+)/g)];
  if (!owners.length) return false;
  for (const owner of owners) {
    const group = await readFile("/proc/" + owner[1] + "/cgroup", "utf8");
    if (!group.includes("/" + job.unit + "\n")) return false;
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(2000), redirect: "error" });
  await response.body?.cancel();
  if (!response.ok) return false;
  const story = new URL(url).searchParams.get("path")?.match(/^\/story\/(.+)$/)?.[1];
  if (!story) return true;
  const index = await fetch(new URL("/index.json", url), { signal: AbortSignal.timeout(2000), redirect: "error" });
  const data = z.object({ entries: z.record(z.string(), z.unknown()) }).parse(await index.json());
  return Object.hasOwn(data.entries, story);
}

async function watch(job: Entry, url: string) {
  let attempts = 0;
  while (live(job) && !job.stopping) {
    const ok = await ready(job, url).catch(() => false);
    if (!live(job) || job.stopping) return;
    attempts = ok ? 0 : attempts + 1;
    job.view = { ...job.view, status: ok ? "ready" : "starting" };
    if (attempts === 15) job.view = { ...job.view, log: job.view.log + "\n无法确认服务就绪，请检查端口和页面路径。" };
    await delay(ok ? 5000 : 1000, undefined, { ref: false });
  }
}

export class BackgroundJobs {
  private readonly entries = new Map<string, Entry>();
  private readonly restarting = new Map<string, Restart>();
  private closing = false;

  private readonly folder: string;

  constructor(stateDir: string) {
    this.folder = join(stateDir, "background-jobs");
    mkdirSync(this.folder, { recursive: true, mode: 0o700 });
    const record = z.strictObject({ cwd: word, spec: startJobSchema, view: jobListSchema.element });
    for (const name of readdirSync(this.folder)) {
      if (!name.endsWith(".json") || !z.uuid().safeParse(name.slice(0, -5)).success) continue;
      try {
        const data = record.parse(JSON.parse(readFileSync(join(this.folder, name), "utf8")));
        if (name !== data.view.id + ".json") continue;
        const job: Entry = { ...data, unit: "workloom-job-" + data.view.id + ".service", stopping: false, closed: Promise.resolve() };
        this.entries.set(data.view.id, job);
        if (live(job)) {
          job.view = { ...job.view, status: "unknown" };
          void this.reconcile(job);
        }
      } catch {
        console.warn("后台任务记录不可读", name);
      }
    }
  }

  private save(view: BackgroundJob, spec: Spec, cwd: string) {
    const path = join(this.folder, view.id + ".json");
    const temp = path + "." + randomUUID();
    writeFileSync(temp, JSON.stringify({ view, spec, cwd }), { flag: "wx", mode: 0o600 });
    renameSync(temp, path);
  }

  private async reconcile(job: Entry) {
    try {
      const { stdout } = await exec("/usr/bin/systemctl", ["--user", "show", "--property=ActiveState", "--value", job.unit], { timeout: 2500 });
      if (!this.closing && ["inactive", "failed"].includes(stdout.trim())) {
        job.view = { ...job.view, status: "stopped" };
        this.save(job.view, job.spec, job.cwd);
      }
    } catch {
      // Losing contact with the user manager is not evidence of process exit.
    }
  }

  list(threadId: string) {
    return [...this.entries.values()].filter(job => job.view.threadId === threadId).map(job => job.view);
  }

  async removeThread(threadId: string) {
    for (const [id, job] of this.entries) {
      if (job.view.threadId !== threadId) continue;
      await this.stop(job);
      await rm(join(this.folder, id + ".json"), { force: true });
      this.entries.delete(id);
    }
  }

  assertCheckoutIdle(cwd: string) {
    for (const job of this.entries.values()) if (job.cwd === cwd && live(job)) throw busy();
  }

  assertIdle(threadId: string) {
    for (const job of this.entries.values()) if (job.view.threadId === threadId && live(job)) throw busy();
  }

  start(threadId: string, runId: string, cwd: string, spec: Spec) {
    return this.startWithIdentity(threadId, runId, cwd, spec, randomUUID());
  }

  private startWithIdentity(threadId: string, runId: string, cwd: string, spec: Spec, id: string) {
    if (this.closing) throw busy();
    if (redact([spec.command, ...spec.args].join(" ")) !== [spec.command, ...spec.args].join(" ")) {
      throw new RuntimeError("Runtime:PolicyNotAllowed");
    }
    for (const job of this.entries.values()) {
      if (job.view.threadId !== threadId || job.spec.requestKey !== spec.requestKey) continue;
      if (JSON.stringify(job.spec) !== JSON.stringify(spec) || job.cwd !== cwd) throw busy();
      return job.view;
    }
    if (this.entries.has(id)) throw busy();
    const unit = "workloom-job-" + id + ".service";
    const view: BackgroundJob = { id, threadId, runId, name: spec.name, tree: basename(cwd), preview: spec.preview ?? null,
      status: "starting", log: "" };
    // The same task record is also the restart receipt, written before spawn.
    this.save(view, spec, cwd);
    const child = spawn("/usr/bin/systemd-run", ["--user", "--quiet", "--collect", "--pipe", "--wait",
      "--unit=" + unit, "--working-directory=" + cwd, "--property=Type=exec", "--property=TimeoutStopSec=3s",
      "--setenv=PATH=" + process.env.PATH, "--", spec.command, ...spec.args], {
      cwd, stdio: ["ignore", "pipe", "pipe"],
    });
    let resolve!: () => void;
    const promise = new Promise<void>(done => { resolve = done; });
    const job: Entry = { spec, cwd, unit, view, closed: promise, stopping: false };
    this.entries.set(id, job);
    function append(chunk: string) {
      job.view = { ...job.view, log: redact((job.view.log + chunk).slice(-16384)) };
    }
    child.stdout.setEncoding("utf8").on("data", append);
    child.stderr.setEncoding("utf8").on("data", append);
    child.once("error", error => append(error.message));
    child.once("spawn", () => {
      if (spec.preview) void watch(job, spec.preview);
      else job.view = { ...view, status: "running" };
    });
    child.once("close", code => {
      const status = job.stopping ? "stopped" : code === 0 && !spec.preview ? "completed" : "failed";
      job.view = { ...job.view, status, ...(status === "failed" && { reason: "进程退出：" + (code ?? "启动错误") }) };
      try { this.save(job.view, spec, cwd); }
      catch { console.warn("后台任务终态未写入", id); }
      resolve();
    });
    return view;
  }

  private async stop(job: Entry, unconfirmed = busy) {
    if (!live(job)) return false;
    if (job.stopping || job.view.status === "unknown") throw busy();
    job.stopping = true;
    try {
      for (let i = 0; i < 10 && live(job); i++) {
        try {
          await exec("/usr/bin/systemctl", ["--user", "stop", job.unit], { timeout: 6000 });
          await Promise.race([job.closed, delay(1500)]);
          break;
        } catch {
          await delay(100);
        }
      }
      if (live(job)) throw unconfirmed();
      return true;
    } finally {
      job.stopping = false;
    }
  }

  async control(threadId: string, input: JobControl, recheck: (cwd: string) => Promise<void>) {
    if (input.action === "stopForFinish") {
      const confirmed = new Set(input.ids);
      const current = [...this.entries.values()].filter(job => job.view.threadId === threadId && live(job));
      // Check the whole set before signalling any unit. Never follow a replacement.
      if (current.some(job => !confirmed.has(job.view.id))) throw busy();
      const results = await Promise.allSettled(current.map(job => this.stop(job)));
      if (results.some(result => result.status === "rejected")) throw busy();
      return;
    }
    const job = this.entries.get(input.id);
    if (!job || job.view.threadId !== threadId) throw new RuntimeError("Run:NotFound");

    if (input.action === "stop") {
      await this.stop(job);
      return job.view;
    }

    await recheck(job.cwd);
    const restartId = input.restartId?.toLowerCase();
    if (restartId) {
      const replacement = this.entries.get(restartId);
      if (replacement) {
        if (replacement.view.threadId !== threadId || replacement.spec.requestKey !== restartKey(input.id, restartId)) throw busy();
        return replacement.view;
      }
    }
    const pending = this.restarting.get(input.id);
    if (pending && restartId && pending.id === restartId) return pending.result;
    if (pending || (restartId && [...this.restarting.values()].some(restart => restart.id === restartId))) throw busy();
    if (this.closing || this.entries.get(input.id) !== job) throw busy();

    const id = restartId ?? randomUUID();
    const result = this.restart(job, id, restartId !== undefined, recheck);
    this.restarting.set(input.id, { id, result });
    try {
      return await result;
    } finally {
      this.restarting.delete(input.id);
    }
  }

  private async restart(job: Entry, id: string, keyed: boolean, recheck: (cwd: string) => Promise<void>) {
    const { id: sourceId, threadId, runId } = job.view;
    const stopIssued = await this.stop(job, keyed ? () => new RuntimeError("Runtime:OutcomeUnknown") : undefined);
    try {
      await recheck(job.cwd);
      if (this.entries.get(sourceId) !== job) throw new RuntimeError("Run:NotFound");
      const requestKey = keyed ? restartKey(sourceId, id) : randomUUID();
      return this.startWithIdentity(threadId, runId, job.cwd, { ...job.spec, requestKey }, id);
    } catch (error) {
      // A failed replacement can still have stopped the original task.
      if (keyed && stopIssued) throw new RuntimeError("Runtime:OutcomeUnknown");
      throw error;
    }
  }

  async close() {
    this.closing = true;
    await Promise.all([...this.entries.values()].filter(job => live(job) && job.view.status !== "unknown").map(job => this.stop(job)));
  }
}
