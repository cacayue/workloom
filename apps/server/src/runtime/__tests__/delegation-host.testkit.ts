import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Queue, Stream } from "effect";
import { expect, vi } from "vitest";
import type { ServerProvider } from "@workloom/contracts";
import type { ProviderAdapter, ProviderDriver, ProviderSessionEvent, ProviderTurnInput } from "@workloom/provider-core";
import { scanSkills } from "@workloom/provider-core";
import { createHostProgram } from "../../host-program.ts";
import { runtimePaths } from "../../shared/runtime-paths.ts";
import { trackMcpTurns } from "./host-harness.testkit.ts";

async function workspaceSkills(cwd: string) {
  const root = join(cwd, ".agents/skills");
  const { skills } = await scanSkills({
    async *children(directory) {
      for (const entry of await readdir(join(root, directory), { withFileTypes: true })) {
        yield { name: entry.name, directory: entry.isDirectory() };
      }
    },
    async *chunks(file) {
      try {
        yield await readFile(join(root, file));
      } catch (error) {
        // A single-layer scan also probes the optional skills.json manifest.
        if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
      }
    },
  }, "single-layer");
  return skills.map(skill => ({ ...skill, path: join(root, skill.path), enabled: true, scope: "project" }));
}

export function makeDelegationProvider(firstProbe?: Promise<void>, tools = true, trace?: string[], kind: "codex" | "pi" = "codex") {
  const closed = Effect.runSync(Queue.unbounded<string>());
  const { started, startTurn, sessionByThread, mountFor } = trackMcpTurns();
  const eventsByThread = new Map<string, Queue.Queue<ProviderSessionEvent>>();
  const reportsByThread = new Map<string, { turnId: string; text: string }>();
  const historyHooks = new Map<string, () => Promise<void>>();
  let sessionCounter = 0;

  function queueFor(threadId: string) {
    let q = eventsByThread.get(threadId);
    if (!q) {
      q = Effect.runSync(Queue.unbounded<ProviderSessionEvent>());
      eventsByThread.set(threadId, q);
    }
    return q;
  }

  const adapter: ProviderAdapter = {
    instanceId: kind,
    driverKind: kind,
    getCapabilities: () => Effect.succeed({
      supportsResume: true,
      supportsInterrupt: true,
      supportsSteer: false,
      supportsRollback: false,
      supportsFork: false,
      supportsModelSelection: true,
      supportsUnload: false,
      supportsEventSubscription: true,
      supportedRuntimeModes: ["read-only", "auto"],
      supportedInteractionModes: ["default", "plan"],
      supportsMcpConfig: tools,
      mcpToolsReachable: tools,
      canEnforceReadOnly: true,
    }),
    openSession: input => Effect.gen(function* () {
      trace?.push("open:" + (input.orchestrationMcp?.endpointUrl ?? "none"));
      let owner = "";
      yield* Effect.addFinalizer(() => Effect.sync(() => {
        reportsByThread.delete(owner);
        Queue.offerUnsafe(closed, owner);
      }));
      const sessionId = `session-${++sessionCounter}`;
      const q = queueFor(input.policy.cwd + ":" + sessionId);
      return {
        instanceId: kind,
        driverKind: kind,
        providerSessionId: sessionId,
        subscribeEvents: () => Effect.succeed({ events: Stream.fromQueue(q) }),
        ensureThread: req => Effect.sync(() => {
          owner = req.threadId;
          eventsByThread.set(req.threadId, q);
          return "native-" + req.threadId;
        }),
        resumeThread: req => Effect.sync(() => {
          owner = req.threadId;
          eventsByThread.set(req.threadId, q);
        }),
        startTurn: req => startTurn(sessionId, input, req),
        interruptTurn: req => Queue.offer(queueFor(req.threadId), {
          ...req,
          providerSessionId: sessionId,
          at: new Date().toISOString(),
          type: "turn.terminal",
          status: "interrupted",
        }).pipe(Effect.asVoid),
        respondToRuntimeRequest: () => Effect.sync(() => { trace?.push("answer"); }),
        readThreadSnapshot: req => Effect.promise(async () => {
          const hook = historyHooks.get(req.threadId);
          historyHooks.delete(req.threadId);
          await hook?.();
          const report = reportsByThread.get(req.threadId);
          return {
            threadId: req.threadId,
            providerThreadId: req.providerThreadId,
            capturedAt: new Date().toISOString(),
            title: "Thread",
            latestTurn: report ? { providerTurnId: report.turnId, status: "completed" as const } : null,
            messages: report
              ? [
                { messageId: "progress", providerTurnId: report.turnId, role: "assistant" as const, text: "checking" },
                { messageId: "msg-1", providerTurnId: report.turnId, role: "assistant" as const, text: report.text },
                { messageId: "other", providerTurnId: "other", role: "assistant" as const, text: "another turn" },
              ]
              : [],
            toolCalls: [],
            pendingRequests: [],
          };
        }),
      };
    }),
  };

  const hiddenModels = new Set<string>();
  const snapshot = Effect.sync<ServerProvider>(() => ({
    instanceId: kind,
    driver: kind,
    installed: true,
    enabled: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: new Date().toISOString(),
    supportedRuntimeModes: ["auto", "read-only"],
    models: [
      { slug: "test", name: "Test", isCustom: false, capabilities: null },
      { slug: "other", name: "Other", isCustom: false, capabilities: null },
      {
        slug: "reasoned",
        name: "Reasoned",
        isCustom: false,
        capabilities: {
          optionDescriptors: [{
            id: "reasoningEffort",
            label: "Effort",
            type: "select" as const,
            role: "reasoning" as const,
            options: [
              { id: "medium", label: "Medium", isDefault: true },
              { id: "high", label: "High" },
            ],
          }],
        },
      },
    ].filter(model => !hiddenModels.has(model.slug)),
    skills: [],
    slashCommands: [],
  }));

  let ready = !firstProbe;
  const getSnapshot = snapshot.pipe(Effect.map(value => ready ? value : { ...value, models: [] }));
  const ensureFirstCheck = Effect.promise(async () => {
    await firstProbe;
    ready = true;
  }).pipe(Effect.andThen(snapshot));

  const driver: ProviderDriver<unknown> = {
    driverKind: kind,
    metadata: { displayName: "Codex Test", hasDefaultInstance: true },
    defaultConfig: () => ({}),
    create: input => Effect.succeed({
      instanceId: input.instanceId,
      driverKind: kind,
      enabled: true,
      displayName: "Codex Test",
      adapter,
      workspaceSkills,
      continuationIdentity: { driverKind: kind, continuationKey: "test" },
      snapshot: { getSnapshot, ensureFirstCheck, refresh: snapshot, streamChanges: Stream.empty, applyUsageLimits: () => Effect.void },
    }),
  };

  async function completeTurn(turn: ProviderTurnInput, reportText?: string, status: "completed" | "interrupted" = "completed") {
    const turnId = "turn-" + turn.runId;
    if (reportText !== undefined) {
      reportsByThread.set(turn.threadId, { turnId, text: reportText });
      await Effect.runPromise(Queue.offer(queueFor(turn.threadId), {
        ...turn, type: "message.updated", providerTurnId: turnId,
        providerSessionId: sessionByThread.get(turn.threadId)!.id, at: new Date().toISOString(),
        lifecycle: { complete: true, stage: "answer" },
        message: { messageId: "report-" + turnId, providerTurnId: turnId, role: "assistant", text: reportText },
      }));
    }
    await Effect.runPromise(Queue.offer(queueFor(turn.threadId), {
      ...turn,
      type: "turn.terminal",
      providerTurnId: turnId,
      providerSessionId: sessionByThread.get(turn.threadId)!.id,
      at: new Date().toISOString(),
      status,
    }));
  }

  return { driver, historyHooks, started, queueFor, sessionByThread, mountFor, closed, completeTurn, hiddenModels };
}

export type HostContext = { plain: ReturnType<typeof makeDelegationProvider> | undefined; url: string; repo: string; provider: ReturnType<typeof makeDelegationProvider> };

export async function withDelegationHost<T>(
  use: (ctx: HostContext) => Promise<T>,
  beforeRestart?: (ctx: HostContext) => Promise<void>,
  session?: string,
  restart?: { mixed?: boolean; provider: HostContext["provider"]; prepare: (paths: ReturnType<typeof runtimePaths>, plain: HostContext["plain"]) => void },
  authorizeObject?: Parameters<typeof createHostProgram>[5],
) {
  const root = mkdtempSync(join(tmpdir(), "workloom-f3a-"));
  const repo = join(root, "repo");
  const boot = <R>(run: (ctx: HostContext) => Promise<R>, setup?: typeof restart) => Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const provider = setup?.provider ?? makeDelegationProvider();
    const paths = runtimePaths({ WORKLOOM_HOME: root }, repo);
    const plain = restart?.mixed ? makeDelegationProvider(undefined, false, undefined, "pi") : undefined;
    setup?.prepare(paths, plain);
    const drivers = plain ? [provider.driver, plain.driver] : provider.driver;
    const { url } = yield* createHostProgram(paths, 0, drivers, session, undefined, authorizeObject);
    return yield* Effect.promise(() => run({ url, repo, provider, plain }));
  })));
  try {
    mkdirSync(repo);
    execFileSync("git", ["init", "-q", "-b", "main", repo]);
    execFileSync("git", ["-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-q", "--allow-empty", "-m", "base"]);
    if (beforeRestart) await boot(beforeRestart);
    return await boot(use, restart);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export async function httpJson<T>(url: string, path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const res = await fetch(url + path, {
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
  });
  return { status: res.status, body: await res.json() as T };
}

export async function mcpCall(endpointUrl: string, token: string, name: string, args: Record<string, unknown>) {
  const res = await fetch(endpointUrl, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  expect(res.status).toBe(200);
  const payload = await res.json() as { result: { isError?: boolean; content: { text: string }[] } };
  return { isError: !!payload.result.isError, content: payload.result.content, data: JSON.parse(payload.result.content[0]!.text) };
}

export async function waitFor<T>(fn: () => Promise<T>, predicate: (value: T) => boolean): Promise<T> {
  return vi.waitFor(async () => {
    const value = await fn();
    if (!predicate(value)) throw new Error("condition not met yet");
    return value;
  }, { timeout: 4000, interval: 15 });
}
