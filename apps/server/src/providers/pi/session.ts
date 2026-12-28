import type { ResolveTools } from "./orchestration-extension.ts";
import { executableIdentity } from "../executable-identity.ts";
import { configureModel } from "./models.ts";
import { stripHostContextBlocks } from "../../shared/host-context-blocks.ts";
import { mkdir, open, readFile, realpath } from "node:fs/promises";
import { join } from "node:path";
import { type Cause, Effect, Queue, Scope, Stream } from "effect";
import { isRuntimeModeAbove, type RuntimeMode } from "@workloom/contracts";
import type {
  ProviderOpenSessionInput,
  ProviderReadThreadSnapshotInput,
  ProviderSessionEvent,
  ProviderSessionRuntime,
  ProviderThreadSnapshot,
  ProviderTurnInput,
} from "@workloom/provider-core";
import {
  connect,
  failure,
  list,
  record,
  task,
  type Launch,
  type Connection,
  type Rpc,
} from "./rpc.ts";
import { makePiInsights } from "./insights.ts";
import { startEvents, textContent } from "./turn.ts";

async function verify(file: string, id: string, cwd: string) {
  const bad = failure("原 Pi 会话缺失或身份不符，请手动新建会话");
  try {
    if ((await realpath(file)) !== file) throw bad;
    const handle = await open(file, "r");
    try {
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(16384));
      const header = record(
        JSON.parse(buffer.toString("utf8", 0, bytesRead).split("\n")[0] ?? ""),
      );
      if (header.type !== "session" || header.id !== id || header.cwd !== cwd)
        throw bad;
    } finally {
      await handle.close();
    }
  } catch {
    throw bad;
  }
}

function userText(raw: string) {
  const withoutSkill = raw.replace(
    /^(?:<skill name="[^"]+" location="[^"]+">[\s\S]*?\n<\/skill>\r?\n\r?\n)+/u,
    "",
  );
  return stripHostContextBlocks(withoutSkill);
}

async function prompt(input: ProviderTurnInput, rpc: Rpc) {
  const images = [];
  const parts = (input.hostInstructions ?? []).map((block) => block.text);
  for (const attachment of input.attachments ?? []) {
    if (attachment.kind === "image")
      images.push({
        type: "image",
        mimeType: attachment.mimeType,
        data: (await readFile(attachment.absPath)).toString("base64"),
      });
    else parts.push(attachment.absPath);
  }
  let message = [...parts, input.prompt].join("\n\n");
  const names = new Set(
    Array.from(
      input.prompt.matchAll(/(?:^|\s)\$((?!\d)[\p{L}\p{N}_.-]+)/gu),
      (m) => m[1],
    ),
  );
  if (names.size) {
    const commands = list((await rpc.call("get_commands")).commands);
    const selected = commands.filter(
      (c) =>
        c.source === "skill" &&
        typeof c.name === "string" &&
        names.has(c.name.slice(6)),
    );
    if (selected.length > 1)
      throw failure("Pi 一次只能原生调用一个 Skill，请分开发送");
    if (selected[0]) message = "/" + String(selected[0].name) + " " + message;
  }
  return { message, images };
}

function readEntries(rpc: Rpc, thread: ProviderReadThreadSnapshotInput,
  liveState: () => Pick<ProviderThreadSnapshot, "latestTurn" | "pendingRequests">) {
  return task(async (): Promise<ProviderThreadSnapshot> => {
    const data = await rpc.call("get_entries");
    let ordinal = 0;
    let index = 0;
    const messages: ProviderThreadSnapshot["messages"][number][] = [];
    const toolCalls: ProviderThreadSnapshot["toolCalls"][number][] = [];
    for (const entry of list(data.entries)) {
      if (entry.type !== "message") continue;
      const item = record(entry.message);
      const role = item.role;
      if (role === "user") {
        ordinal++;
        index = 0;
      }
      const providerTurnId = thread.providerThreadId + ":" + ordinal;
      if (role === "toolResult") {
        toolCalls.push({
          providerTurnId,
          toolCallId: String(item.toolCallId),
          name: String(item.toolName),
          status: item.isError ? "failed" : "completed",
        });
      }
      if (role !== "user" && role !== "assistant") continue;
      const messageId =
        providerTurnId + ":" + (role === "user" ? "user" : index++);
      const text =
        role === "user"
          ? userText(textContent(item))
          : textContent(item);
      if (text)
        messages.push({ messageId, providerTurnId, role, text,
          ...(thread.purpose === "import" && {
            weakId: true, complete: role === "user" || item.stopReason === "stop" || item.stopReason === "toolUse",
            stage: item.stopReason === "toolUse" ? "process" : item.stopReason === "stop" ? "answer" : "unknown",
          }),
        });
    }
    return {
      ...thread,
      title: null,
      capturedAt: new Date().toISOString(),
      messages,
      toolCalls,
      ...liveState(),
    };
  });
}

function sessionFile(config: Launch, threadId: string, previous?: string) {
  const dir = join(config.root, Buffer.from(threadId).toString("base64url"));
  const [key, native, extra] = previous?.split(":") ?? [crypto.randomUUID()];
  if (extra !== undefined || !key || !/^[a-f0-9-]{36}$/u.test(key) || (previous !== undefined && !native)) {
    throw failure("无效 Pi 会话标识");
  }
  return { dir, key, native, file: join(dir, key + ".jsonl") };
}

function restoredId(client: Connection, file: string, native: string | undefined) {
  const id = client.state.sessionId;
  if (typeof id !== "string" || client.state.sessionFile !== file || (native && id !== native)) {
    throw failure("Pi 未恢复原生会话");
  }
  return id;
}

export function readLocalHistory(config: Launch, cwd: string) {
  return (thread: ProviderReadThreadSnapshotInput) => Effect.scoped(Effect.gen(function* () {
    const { file, native } = yield* task(async () => sessionFile(config, thread.threadId, thread.providerThreadId));
    if (!native) return yield* Effect.fail(failure("无效 Pi 会话标识"));
    yield* task(() => verify(file, native, cwd));
    const client = yield* connect(config, cwd, "read-only", file);
    yield* task(async () => restoredId(client, file, native));
    return yield* readEntries(client, thread, () => ({ latestTurn: null, pendingRequests: [] }));
  }));
}

export const executionModes: readonly RuntimeMode[] = ["read-only", "approval-required", "full-access"];

export function openSession(config: Launch, input: ProviderOpenSessionInput, resolveTools: ResolveTools) {
  return Effect.gen(function* () {
    const { selection, policy } = input;
    const { runtimeMode, cwd } = policy;
    if (
      !executionModes.includes(runtimeMode) ||
      isRuntimeModeAbove(runtimeMode, policy.maxRuntimeMode)
    )
      return yield* Effect.fail(failure("Pi 不支持此权限模式"));
    const scope = yield* Effect.scope;
    const providerSessionId = crypto.randomUUID();
    const events = yield* Queue.unbounded<
      ProviderSessionEvent,
      Cause.Done<void>
    >();
    yield* Effect.addFinalizer(() => Queue.end(events));
    const publish = (event: ProviderSessionEvent) => {
      Queue.offerUnsafe(events, event);
    };
    const readIdentity = () => executableIdentity(config.binary, config.env.PATH ?? process.env.PATH ?? "", cwd);
    let identity: string | undefined;
    const unchanged = async () => identity !== undefined && identity === await readIdentity();
    let rpc: Connection;
    let owner: string;
    let binding: string;
    let insights: ReturnType<typeof makePiInsights>;
    let active: ReturnType<typeof startEvents> | undefined;
    let latestTurn: ProviderThreadSnapshot["latestTurn"] = null;
    function attach(threadId: string, previous?: string, historyOnly = false) {
      return Effect.gen(function* () {
        if (binding) {
          if (owner !== threadId || (previous && previous !== binding))
            return yield* Effect.fail(failure("Pi 会话不匹配"));
          return binding;
        }
        const { dir, key, native, file } = yield* task(async () => sessionFile(config, threadId, previous));
        if (native) yield* task(() => verify(file, native, cwd));
        else yield* task(() => mkdir(dir, { recursive: true, mode: 0o700 }));
        identity = yield* Effect.promise(readIdentity);
        const mount = input.orchestrationMcp;
        const definitions = mount && resolveTools(mount);
        if (mount && !definitions) return yield* Effect.fail(failure("Pi 协作挂载已失效"));
        const client = yield* connect(config, cwd, runtimeMode, file, mount, definitions).pipe(
          Scope.provide(scope),
        );
        const id = yield* task(async () => restoredId(client, file, native));
        if (!historyOnly) yield* task(() => configureModel(client, selection));
        if (!client.isConnected()) return yield* Effect.fail(failure("Pi 已断开"));
        client.watchDisconnect(() => {
          if (!active) {
            Queue.endUnsafe(events);
            return;
          }
          void active.finish({
            status: "failed",
            error: { message: "Pi 连接中断，未自动重发" },
          });
        });
        rpc = client;
        owner = threadId;
        binding = key + ":" + id;
        if (!historyOnly) {
          insights = makePiInsights(client.version, providerSessionId, binding, selection.model, publish);
          client.watchCompaction(key => insights?.compact(key));
        }
        publish({
          type: "session.updated",
          providerSessionId,
          at: new Date().toISOString(),
          status: "ready",
        });
        return binding;
      });
    }
    const runtime: ProviderSessionRuntime = {
      instanceId: selection.instanceId,
      driverKind: "pi",
      canReuse: Effect.promise(async () => await unchanged() && rpc.isConnected()),
      providerSessionId,
      subscribeEvents: () =>
        Effect.succeed({ events: Stream.fromQueue(events) }),
      ensureThread: ({ threadId }) => attach(threadId),
      resumeThread: ({ threadId, providerThreadId }) =>
        Effect.asVoid(attach(threadId, providerThreadId)),
      startTurn: (turn) =>
        task(async () => {
          if (active || !rpc || binding !== turn.providerThreadId)
            throw failure("Pi 会话忙或未绑定");
          if (!await unchanged()) throw failure("Pi 程序已变化，无法确认执行版本");
          const payload = await prompt(turn, rpc);
          const baseline = await rpc.call("get_session_stats");
          const providerTurnId =
            binding + ":" + (Number(baseline.userMessages) + 1);
          const ref = {
            threadId: turn.threadId,
            providerThreadId: binding,
            attemptId: turn.attemptId,
            runId: turn.runId,
            providerTurnId,
          };

          latestTurn = { providerTurnId, status: "running" };
          const current = startEvents(
            rpc,
            providerSessionId,
            ref,
            baseline,
            publish,
            (result) => {
              latestTurn = { providerTurnId, ...result };
              active = undefined;
              if (!rpc.isConnected()) Queue.endUnsafe(events);
            },
            insights,
          );
          active = current;
          try {
            const response = await rpc.call("prompt", payload);
            if (response.disposition === "handled")
              await current.finish({ status: "completed" });
          } catch {
            await current.finish({
              status: "failed",
              error: { message: "Pi 未确认请求，未自动重发" },
            });
          }
          return providerTurnId;
        }),
      interruptTurn: (turn) =>
        task(async () => {
          if (!active || turn.providerTurnId !== active.ref.providerTurnId)
            throw failure("Pi 回合已结束");
          await active.cancel();
        }),
      respondToRuntimeRequest: (answer) =>
        task(async () => {
          if (
            !active ||
            answer.kind !== "approval" ||
            !["accept", "decline", "cancel"].includes(answer.decision)
          )
            throw failure("Pi 只支持单次审批");
          active.respond(answer.requestId, answer.decision === "accept");
        }),
      readThreadSnapshot: (thread) =>
        Effect.gen(function* () {
          yield* attach(thread.threadId, thread.providerThreadId, true);
          return yield* readEntries(rpc, thread, () => ({ latestTurn, pendingRequests: [...(active?.pending.values() ?? [])] }));
        }),
    };
    return runtime;
  });
}
