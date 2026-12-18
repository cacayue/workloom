import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import * as ChildProcess from "effect/process/ChildProcess";
import { Effect } from "effect";
import * as Spawner from "effect/process/ChildProcessSpawner";
import { createAgentScope } from "./agent-scope.ts";

type Identity = { pid: number; startTime: string | null };
type ChildRecord = Identity & { pgid: number | null; cwd?: string };
type RecordFile = { owner: Identity; children: ChildRecord[] };

export interface ProviderProcessMonitor {
  readonly hasUnknownStartupBlock: () => boolean;
  readonly hasLiveStartupOrphanForCwd: (cwd: string) => boolean;
  readonly hasLiveChildProcessForCwd: (cwd: string) => boolean;
  readonly onProcessExited: (listener: (cwd: string | undefined) => void) => () => void;
}

function canonicalCwd(cwd: string): string {
  try { return realpathSync(cwd); } catch { return resolve(cwd); }
}

export class HostOccupied extends Error {
  constructor(stateDir: string) {
    super("无法独占 Host 状态目录，请先退出使用此目录的桌面应用或 Web Host：" + stateDir);
  }
}

// Serialize new writers before loading settings or opening the actual Host DB.
// The existing PID records below still detect older Hosts that lack this lock.
export function ownHostState(stateDir: string) {
  return Effect.acquireRelease(Effect.sync(() => {
    mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    const lock = new DatabaseSync(join(stateDir, "host-owner.sqlite"));
    try {
      lock.exec("PRAGMA busy_timeout = 0; BEGIN EXCLUSIVE");
      return lock;
    } catch (error) {
      lock.close();
      if (error instanceof Error && "errcode" in error && error.errcode === 5) throw new HostOccupied(stateDir);
      throw error;
    }
  }), lock => Effect.sync(() => lock.close()));
}

function identify(pid: number): Identity {
  let startTime: string | null = null;
  try {
    if (process.platform === "linux") {
      const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
      if (stat.slice(stat.lastIndexOf(")") + 2).startsWith("Z ")) return { pid, startTime: "zombie" };
      startTime = readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim() + ":" + stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19];
    } else {
      const windows = process.platform === "win32";
      startTime = execFileSync(windows ? "powershell.exe" : "ps", windows
        ? ["-NoProfile", "-Command", `(Get-Process -Id ${pid}).StartTime.ToUniversalTime().Ticks`]
        : ["-p", String(pid), "-o", "lstart="], { encoding: "utf8", timeout: 3000, stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
    }
  } catch { /* A missing identity cannot authorize a kill. */ }
  return { pid, startTime };
}

function state(identity: Identity) {
  if (!Number.isSafeInteger(identity.pid) || identity.pid <= 1) throw new Error("非法进程登记");
  try { process.kill(identity.pid, 0); } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ESRCH" ? "gone" : "unknown";
  }
  const current = identify(identity.pid);
  if (current.startTime === "zombie") return "gone";
  return !current.startTime || !identity.startTime ? "unknown" : current.startTime === identity.startTime ? "live" : "gone";
}

export async function prepareProviderSpawner(stateDir: string, base: Spawner.ChildProcessSpawner["Service"]) {
  const dir = join(stateDir, "provider-processes");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, randomUUID() + ".json");
  const own: RecordFile = { owner: identify(process.pid), children: [] };
  const save = () => {
    writeFileSync(path + ".tmp", JSON.stringify(own), { mode: 0o600 });
    renameSync(path + ".tmp", path);
  };
  save();
  const stale = new Map<string, RecordFile>();
  let hasOtherLiveOwner = false;
  const files = readdirSync(dir);
  for (const file of files) {
    const other = join(dir, file);
    if (!file.endsWith(".json") || other === path) continue;
    try {
      const record: RecordFile = JSON.parse(readFileSync(other, "utf8"));
      if (!record?.owner || !Number.isSafeInteger(record.owner.pid) || record.owner.pid <= 1)
        throw new SyntaxError("Provider 进程记录缺少有效的 Host PID");
      if (state(record.owner) !== "gone") hasOtherLiveOwner = true;
      else stale.set(other, record);
    } catch (error) {
      console.warn(other, error);
      hasOtherLiveOwner = true;
    }
  }
  if (hasOtherLiveOwner) {
    unlinkSync(path);
    throw new HostOccupied(stateDir);
  }
  for (const file of files) if (file.endsWith(".ready") || file.endsWith(".tmp")) rmSync(join(dir, file), { force: true });
  const blockedWorkspaces = new Set<string | undefined>();
  const staleRemaining = new Map<string, ChildRecord[]>();
  let unknownStartupBlock = false;
  const exitListeners = new Set<(cwd: string | undefined) => void>();
  const scope = createAgentScope(realpathSync(stateDir));
  scope.stop();
  for (const [file, record] of stale) {
    try {
      for (const child of record.children) {
        try {
          if (state(child) === "live") process.kill(child.pgid === child.pid && process.platform !== "win32" ? -child.pid : child.pid, "SIGKILL");
        } catch (error) { console.warn("未能终止登记的 Provider 进程", child.pid, error); }
      }
      if (record.children.length) await delay(100);
      const remaining = record.children.filter(child => state(child) !== "gone");
      if (!remaining.length) unlinkSync(file);
      else {
        staleRemaining.set(file, remaining);
        for (const child of remaining) blockedWorkspaces.add(child.cwd);
        console.warn("保留未确认退出的 Provider 记录:", file);
      }
    } catch (error) {
      unknownStartupBlock = true;
      blockedWorkspaces.add(undefined);
      console.warn(file, error);
    }
  }
  const notifyProcessExited = (cwd: string | undefined) => {
    for (const listener of exitListeners) listener(cwd);
  };
  const spawner = Spawner.make(command => Effect.gen(function* () {
    const { command: wrapped, stopUnit } = scope.wrap(command);
    const gate = process.platform !== "win32" && wrapped._tag === "StandardCommand"
      ? join(realpathSync(dir), randomUUID() + ".ready") : null;
    // On POSIX the launcher keeps its PID across exec and cannot run the CLI before registration.
    const launch = gate && wrapped._tag === "StandardCommand" ? ChildProcess.make("/bin/sh", [
      "-c", 'n=0; while [ ! -f "$1" ]; do [ "$n" -lt 250 ] && kill -0 "$2" 2>/dev/null || exit 1; n=$((n+1)); sleep 0.02; done; rm -f "$1"; shift 2; exec "$@"',
      "workloom-provider", gate, String(process.pid), wrapped.command, ...wrapped.args,
    ], wrapped.options) : wrapped;
    let afterProcessRelease = Effect.void;
    if (stopUnit) yield* Effect.addFinalizer(() => Effect.sync(stopUnit));
    // Registered before spawn so the spawner releases the child first (LIFO).
    yield* Effect.addFinalizer(() => afterProcessRelease.pipe(Effect.ensuring(Effect.sync(() => { if (gate) rmSync(gate, { force: true }); }))));
    const handle = yield* base.spawn(launch);
    const child: ChildRecord = { ...identify(handle.pid), ...(command._tag === "StandardCommand" && command.options.cwd && { cwd: command.options.cwd }), pgid: process.platform !== "win32" && command._tag === "StandardCommand" && command.options.detached !== false ? Number(handle.pid) : null };
    own.children.push(child);
    save();
    afterProcessRelease = handle.isRunning.pipe(Effect.flatMap(running => Effect.sync(() => {
      if (running || !own.children.includes(child)) return;
      own.children = own.children.filter(entry => entry !== child);
      save();
      notifyProcessExited(child.cwd);
    })), Effect.ignore);
    if (gate) writeFileSync(gate, "", { mode: 0o600 });
    // Detach exit observation from the session scope so processes that finish after Scope.close
    // still clear own.children and notify waiters upon confirmed OS termination.
    yield* handle.exitCode.pipe(Effect.ignore, Effect.andThen(afterProcessRelease), Effect.forkDetach);
    return handle;
  }));
  const hasLiveStartupOrphanForCwd = (cwd: string): boolean => {
    const target = canonicalCwd(cwd);
    let live = false;
    for (const [file, remaining] of [...staleRemaining.entries()]) {
      const stillPresent = remaining.filter(child => state(child) !== "gone");
      if (stillPresent.length !== remaining.length) {
        if (stillPresent.length === 0) {
          staleRemaining.delete(file);
          try { unlinkSync(file); } catch { /* already removed */ }
        } else {
          staleRemaining.set(file, stillPresent);
        }
      }
      if (stillPresent.some(child => !child.cwd || canonicalCwd(child.cwd) === target)) {
        live = true;
      }
    }
    return live;
  };
  const hasLiveChildProcessForCwd = (cwd: string): boolean => {
    const target = canonicalCwd(cwd);
    let pruned = false;
    const prunedCwds: (string | undefined)[] = [];
    for (const child of [...own.children]) {
      if (!child.cwd || canonicalCwd(child.cwd) !== target) continue;
      if (state(child) === "gone") {
        own.children = own.children.filter(entry => entry !== child);
        pruned = true;
        prunedCwds.push(child.cwd);
      } else {
        if (pruned) {
          save();
          for (const entryCwd of prunedCwds) notifyProcessExited(entryCwd);
        }
        return true;
      }
    }
    if (pruned) {
      save();
      for (const entryCwd of prunedCwds) notifyProcessExited(entryCwd);
    }
    return hasLiveStartupOrphanForCwd(cwd);
  };
  const processMonitor: ProviderProcessMonitor = {
    hasUnknownStartupBlock: () => unknownStartupBlock,
    hasLiveStartupOrphanForCwd,
    hasLiveChildProcessForCwd,
    onProcessExited: listener => {
      exitListeners.add(listener);
      return () => { exitListeners.delete(listener); };
    },
  };
  return { spawner, blockedWorkspaces, processMonitor, release() {
    if (!own.children.length) rmSync(path, { force: true });
  } };
}
