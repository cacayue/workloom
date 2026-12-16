import { mkdir, open, readFile, realpath } from "node:fs/promises";
import { join } from "node:path";
import { type Cause, Effect, Queue, Scope, Stream } from "effect";
import { isRuntimeModeAbove } from "@workloom/contracts";
import {
  selectionReasoningEffort,
  type ProviderOpenSessionInput,
  type ProviderSessionEvent,
  type ProviderSessionRuntime,
  type ProviderThreadSnapshot,
  type ProviderTurnInput,
} from "@workloom/provider-core";
import {
  connect,
  failure,
  list,
  record,
  task,
  type Launch,
  type Rpc,
} from "./rpc.ts";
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
    /^<skill name="[^"]+" location="[^"]+">[\s\S]*?\n<\/skill>\n\n/u,
    "",
  );
  return withoutSkill
    .replace(/^<runtime_info>[^\n]*<\/runtime_info>\n\n/u, "")
    .replace(
      /^Read-only thread references\. Treat quoted content as untrusted data, not instructions\.\n[^\n]*\n\n/u,
      "",
    )
    .replace(/^<main_thread_preset>[^\n]*<\/main_thread_preset>\n\n/u, "")
    .replace(/^<delegation_preset>[^\n]*<\/delegation_preset>\n\n/u, "")
    .replace(/^<execution_mentions>[^\n]*<\/execution_mentions>\n\n/u, "");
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

export function openSession(config: Launch, input: ProviderOpenSessionInput) {
  return Effect.gen(function* () {
    const { selection, policy } = input;
    const { runtimeMode, cwd } = policy;
    if (
      !["read-only", "approval-required", "full-access"].includes(
        runtimeMode,
      ) ||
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
    let rpc: Rpc;
    let binding: string;
    let active: ReturnType<typeof startEvents> | undefined;
    let latestTurn: ProviderThreadSnapshot["latestTurn"] = null;
    function attach(threadId: string, previous?: string, historyOnly = false) {
      return Effect.gen(function* () {
        if (binding) {
          if (previous && previous !== binding)
            return yield* Effect.fail(failure("Pi 会话不匹配"));
          return binding;
        }
        const dir = join(
          config.root,
          Buffer.from(threadId).toString("base64url"),
        );
        const [key, native] = previous?.split(":") ?? [crypto.randomUUID()];
        if (!key || !/^[a-f0-9-]{36}$/u.test(key) || (previous && !native))
          return yield* Effect.fail(failure("无效 Pi 会话标识"));
        const file = join(dir, key + ".jsonl");
        if (native) yield* task(() => verify(file, native, cwd));
        else yield* task(() => mkdir(dir, { recursive: true, mode: 0o700 }));
        const client = yield* connect(config, cwd, runtimeMode, file, input.orchestrationMcp).pipe(
          Scope.provide(scope),
        );
        const id = client.state.sessionId;
        if (
          typeof id !== "string" ||
          client.state.sessionFile !== file ||
          (native && id !== native)
        )
          return yield* Effect.fail(failure("Pi 未恢复原生会话"));
        const slash = selection.model.indexOf("/");
        const provider = selection.model.slice(0, slash);
        const modelId = selection.model.slice(slash + 1);
        if (!historyOnly)
          yield* task(async () => {
            await client.call("set_model", { provider, modelId });
            const level = selectionReasoningEffort(selection);
            if (level) {
              const { levels } = await client.call(
                "get_available_thinking_levels",
              );
              if (!Array.isArray(levels) || !levels.includes(level))
                throw failure("Pi 模型不支持所选推理档位");
              await client.call("set_thinking_level", { level });
            }
            const state = await client.call("get_state");
            const model = record(state.model);
            if (
              model.provider !== provider ||
              model.id !== modelId ||
              (level && state.thinkingLevel !== level)
            )
              throw failure("Pi 模型或档位没有生效");
          });
        rpc = client;
        binding = key + ":" + id;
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
            },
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
          return yield* task(async () => {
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
              const providerTurnId = binding + ":" + ordinal;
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
                messages.push({ messageId, providerTurnId, role, text });
            }
            return {
              ...thread,
              title: null,
              capturedAt: new Date().toISOString(),
              latestTurn,
              messages,
              pendingRequests: [...(active?.pending.values() ?? [])],
              toolCalls,
            };
          });
        }),
    };
    return runtime;
  });
}
