import { get, type IncomingMessage } from "node:http";
import type { ProviderOpenSessionInput, ProviderTurnInput } from "@workloom/provider-core";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Deferred, Effect, Queue } from "effect";
import { createHostProgram } from "../../host-program.ts";
import { runtimePaths } from "../../shared/runtime-paths.ts";
import { fakeProvider } from "./fake-provider.testkit.ts";

// Keep role permissions and ordering independent of the production registry.
export const expectedMcpTools = {
  parent: [
    "agent_targets", "agent_spawn", "agent_ps", "agent_read_result", "agent_follow_up",
    "agent_read_thread", "agent_answer", "agent_kill", "agent_interrupt", "agent_record_disposition",
    "agent_presets", "handoff_read", "handoff_transfer", "board_read", "board_write", "agent_query_run_details",
  ],
  root: ["board_read", "board_write", "agent_read_thread", "handoff_read", "handoff_transfer", "agent_query_run_details"],
  board: ["board_read", "board_write", "agent_read_thread", "agent_query_run_details"],
} as const;

export function trackMcpTurns() {
  const started = Effect.runSync(Queue.unbounded<ProviderTurnInput>());
  const sessionByThread = new Map<string, { id: string; input: ProviderOpenSessionInput }>();
  function startTurn(id: string, input: ProviderOpenSessionInput, turn: ProviderTurnInput) {
    sessionByThread.set(turn.threadId, { id, input });
    return Queue.offer(started, turn).pipe(Effect.as("turn-" + turn.runId));
  }
  function mountFor(threadId: string) {
    const mount = sessionByThread.get(threadId)?.input.orchestrationMcp;
    if (!mount) throw new Error(`Missing orchestrationMcp mount for ${threadId}`);
    return mount;
  }
  return { started, startTurn, sessionByThread, mountFor };
}

export function withHost<T>(use: (host: { url: string; repo: string; provider: ReturnType<typeof fakeProvider> }) => Promise<T>, supportsSteer = false, supportsMcp = false) {
  const root = mkdtempSync(join(tmpdir(), "workloom-host-"));
  const repo = join(root, "repo");
  const provider = fakeProvider(supportsSteer, supportsMcp);
  return Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    mkdirSync(repo);
    execFileSync("git", ["init", "-q", "-b", "main", repo]);
    execFileSync("git", ["-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-q", "--allow-empty", "-m", "base"]);
    const paths = runtimePaths({ WORKLOOM_HOME: root }, repo);
    const { url } = yield* createHostProgram(paths, 0, provider.driver);
    return yield* Effect.promise(() => use({ url, repo, provider }));
  }))).finally(() => rmSync(root, { recursive: true, force: true }));
}

export async function post(url: string, path: string, body: unknown) {
  const response = await fetch(url + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(path + ": " + await response.text());
  return response.json();
}

export async function readFrames(url: string, signal: AbortSignal) {
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    get(url, { signal, agent: false }, resolve).on("error", reject);
  });
  if (response.statusCode !== 200) throw new Error("SSE HTTP " + response.statusCode);
  const reader = response.setEncoding("utf8")[Symbol.asyncIterator]();
  let buffer = "";
  return async function next() {
    while (!buffer.includes("\n\n")) {
      const chunk = await reader.next();
      if (chunk.done) throw new Error("Unexpected SSE EOF");
      buffer += chunk.value;
    }
    const end = buffer.indexOf("\n\n");
    const frame = buffer.slice(0, end);
    buffer = buffer.slice(end + 2);
    return JSON.parse(frame.split("\ndata: ")[1]!);
  };
}

export async function projectThread(url: string, repo: string, isolated = false) {
  const project = await post(url, "/api/projects", { name: "Demo", workspaceRoot: repo });
  return post(url, "/api/threads/launch", { threadId: "t", commandId: "launch", prompt: "first",
    selection: { instanceId: "codex", model: "test" }, policy: { runtimeMode: "auto" },
    binding: { projectId: project.id, worktreeId: null, ...(isolated && { isolateWorktree: { baseBranch: "main" } }) } });
}

export async function finishTurn(provider: ReturnType<typeof fakeProvider>, turn: ProviderTurnInput) {
  await Effect.runPromise(Deferred.succeed(provider.gate, undefined));
  await Effect.runPromise(Queue.offer(provider.events, { ...turn, type: "turn.terminal", providerTurnId: "turn-" + turn.runId,
    providerSessionId: "session", at: new Date().toISOString(), status: "completed" }));
}
