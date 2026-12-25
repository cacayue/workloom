import { fork, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { desktopEnvironment } from "./environment.mts";

export type Connection = Readonly<{ url: string; authorization: string; signal: AbortSignal }>;

type Options = {
  directory: string;
  home: string;
  measure: boolean;
  connected: () => void;
  disconnected: () => void;
  missingGit: () => void;
  askRetry: (reason: string) => Promise<boolean>;
};

class HostBusy extends Error {}

async function verify(value: unknown, pid: number | undefined, build: string, token: string, signal: AbortSignal) {
  if (value && typeof value === "object" && "pid" in value && value.pid === pid && "error" in value && value.error === "HOST_BUSY")
    throw new HostBusy("HOST_BUSY");
  if (!value || typeof value !== "object" || !pid || !("pid" in value) || value.pid !== pid ||
    !("port" in value) || typeof value.port !== "number" || !Number.isInteger(value.port) || value.port < 1 || value.port > 65535 ||
    !("instance" in value) || typeof value.instance !== "string" || !value.instance ||
    !("buildId" in value) || value.buildId !== build) throw new Error("Host identity mismatch");
  const url = "http://127.0.0.1:" + value.port;
  const authorization = "Bearer " + token;
  const response = await fetch(url + "/healthz", { headers: { authorization }, redirect: "error", signal });
  const body: unknown = await response.json();
  if (!response.ok || response.headers.get("x-workloom-instance") !== value.instance ||
      response.headers.get("x-workloom-build") !== build || !body || typeof body !== "object" ||
      !("status" in body) || body.status !== "ok") throw new Error("Host health check failed");
  return { url, authorization, signal };
}

async function terminate(child: ChildProcess) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  await new Promise<void>(resolve => {
    const fallback = setTimeout(() => child.kill("SIGKILL"), 8_000);
    child.once("exit", () => { clearTimeout(fallback); resolve(); });
    child.kill("SIGTERM");
  });
}

export function manageHost(options: Options) {
  const buildId = readFileSync(join(options.directory, "build-id"), "utf8").trim();
  const shutdown = new AbortController();
  let connection: Connection | undefined;
  let finishInitial = () => {};
  const initial = new Promise<void>(resolve => { finishInitial = resolve; });

  async function run(environment: NodeJS.ProcessEnv) {
    const env = { ...environment, ELECTRON_RUN_AS_NODE: "1" };
    const child = fork(join(options.directory, "bin/main.js"), ["--desktop-host", ...(options.measure ? ["--a2-measurements"] : [])], {
      cwd: options.home, env, execArgv: [], stdio: ["ignore", "inherit", "inherit", "ipc"],
    });
    const token = randomBytes(32).toString("hex");
    const generation = new AbortController();
    const signal = AbortSignal.any([shutdown.signal, generation.signal]);
    const timeout = setTimeout(() => generation.abort(new Error("Host startup timeout")), 30_000);
    try {
      const stopped = new Promise<never>((_, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        child.once("error", error => generation.abort(error));
        child.once("exit", (code, reason) => generation.abort(new Error("Host exited: " + (reason ?? code))));
      });
      const ready = new Promise<Connection>((resolve, reject) => {
        child.once("message", value => verify(value, child.pid, buildId, token, signal).then(resolve, reject));
        child.send(token, error => { if (error) reject(error); });
      });
      connection = await Promise.race([ready, stopped]);
      clearTimeout(timeout);
      signal.throwIfAborted();
      finishInitial();
      options.connected();
      await stopped;
    } finally {
      clearTimeout(timeout);
      generation.abort();
      connection = undefined;
      if (!shutdown.signal.aborted) options.disconnected();
      await terminate(child);
    }
  }

  async function supervise() {
    const { env, missingGit } = await desktopEnvironment(options.home);
    if (!shutdown.signal.aborted && missingGit) options.missingGit();
    let retries = 0;
    while (!shutdown.signal.aborted) {
      const start = Date.now();
      try { await run(env); }
      catch (error) {
        if (shutdown.signal.aborted) return;
        if (Date.now() - start > 60_000) retries = 0;
        if (error instanceof HostBusy || retries >= 3) {
          if (!await options.askRetry(error instanceof Error ? error.message : "Host unavailable")) return;
          retries = 0;
          continue;
        }
        await delay(500 * 2 ** retries++, undefined, { signal: shutdown.signal }).catch(() => {});
      }
    }
  }
  const done = supervise().finally(finishInitial);
  return { current: () => connection, initial, stop: () => { shutdown.abort(); return done; } };
}
