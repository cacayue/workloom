import { STATIC_ORCHESTRATION_PREFIXES } from "../../shared/orchestration-instructions.ts";
import { stripHostContextBlocks } from "../../shared/host-context-blocks.ts";
import { outlivesPrompt, projectUsage } from "./policy.ts";
import { realpath } from "node:fs/promises";
import { transcript } from "./wake.ts";
import { isAbsolute } from "node:path";
import { Effect, Queue, Stream, type Cause } from "effect";
import { isRuntimeModeAbove } from "@workloom/contracts";
import {
  selectionReasoningEffort,
  ProviderSessionError,
  type ProviderOpenSessionInput,
  type ProviderOrchestrationMcpMount,
  type ProviderSessionRuntime,
  type ProviderSessionEvent,
  type ProviderThreadSnapshot,
} from "@workloom/provider-core";
import { checkBinding } from "./paths.ts";
import { nativeRoot, authenticated, type Launch } from "./profile.ts";
import { failure } from "../acp/session.ts";
import { makeAcpInsights } from "../acp/insights.ts";
import type { SessionUpdate } from "../acp/protocol/compat.ts";
import { begin } from "../acp/turn.ts";
import { isCompatibleSessionMode, configure } from "./models.ts";
import { observe } from "./outcome.ts";
import { executionModes, permissionDisposition } from "./permission.ts";
function userPrompt(content: string) {
  const start = "<USER_REQUEST>\n";
  const end = content.lastIndexOf("\n</USER_REQUEST>");
  if (!content.startsWith(start) || end < start.length) return content;
  let inner = content.slice(start.length, end);
  for (const prefix of STATIC_ORCHESTRATION_PREFIXES) {
    const withGap = prefix + "\n\n";
    if (inner.startsWith(withGap)) {
      inner = inner.slice(withGap.length);
      break;
    }
  }
  return stripHostContextBlocks(inner);
}

export function mcpServersFor(mount?: ProviderOrchestrationMcpMount) {
  return mount ? [{
    type: "http" as const,
    name: mount.serverName,
    url: mount.endpointUrl,
    headers: [{ name: "Authorization", value: "Bearer " + mount.bearerToken }],
  }] : [];
}

export function orchestrationPrompt(text: string, mount?: ProviderOrchestrationMcpMount) {
  return mount?.staticInstructions ? mount.staticInstructions + "\n\n" + text : text;
}

export function openSession(config: Launch, input: ProviderOpenSessionInput) {
  return Effect.gen(function* () {
    const { policy, selection } = input;
    const { cwd, runtimeMode } = policy;
    if (
      !isAbsolute(cwd) ||
      isRuntimeModeAbove(runtimeMode, policy.maxRuntimeMode)
    )
      return yield* Effect.fail(failure("工作目录无效或权限超过当前上限"));
    if (runtimeMode !== "read-only" &&
      (!executionModes.includes(runtimeMode) || policy.interactionMode !== "default"))
      return yield* Effect.fail(failure("Antigravity 无法执行当前运行权限或交互模式"));
    const scope = yield* Effect.scope;
    const connection =
      runtimeMode === "read-only"
        ? undefined
        : yield* authenticated(config, cwd);
    const client = connection?.client,
      hello = connection?.hello;
    const providerSessionId = crypto.randomUUID();
    const events = yield* Queue.unbounded<
      ProviderSessionEvent,
      Cause.Done<void>
    >();
    yield* Effect.addFinalizer(() => Queue.end(events));
    const publish = (event: ProviderSessionEvent) => {
      Queue.offerUnsafe(events, event);
      if (event.type === "turn.terminal") Queue.endUnsafe(events);
    };
    const insights = makeAcpInsights(hello, providerSessionId, publish);
    let initialWindow: { sessionId: string; update: Extract<SessionUpdate, { sessionUpdate: "usage_update" }>; at: string } | undefined;
    let binding: string | undefined,
      owner: string | undefined,
      active: ReturnType<typeof begin> | undefined;
    let nativeModeChanged = false;
    let latestTurn: ProviderThreadSnapshot["latestTurn"] = null;
    if (client)
      yield* client.handleSessionUpdate(({ sessionId, update }) =>
        Effect.sync(() => {
          if (insights && update.sessionUpdate === "usage_update") {
            if (latestTurn && sessionId === binding) insights.window(sessionId, selection.model, update);
            else if (!binding || sessionId === binding) initialWindow = { sessionId, update, at: new Date().toISOString() };
          }
          if (sessionId !== binding) return;
          if (update.sessionUpdate === "current_mode_update" && update.currentModeId !== "default" ||
            update.sessionUpdate === "config_option_update" &&
              !isCompatibleSessionMode({ modes: { currentModeId: "default" }, configOptions: update.configOptions })) {
            nativeModeChanged = true;
            active?.fail("原生 ACP 会话已离开 default 模式，未继续处理权限请求");
            return;
          }
          active?.update(update);
        }),
      );
    if (client)
      yield* client.handleRequestPermission((request) =>
        request.sessionId === binding && !nativeModeChanged && active
          ? active.permission(request)
          : Effect.succeed({ outcome: { outcome: "cancelled" as const } }),
      );
    function attach(threadId: string, previous?: string) {
      return Effect.gen(function* () {
        if (!client || !hello)
          return yield* Effect.fail(failure("仅可读取历史"));
        if (binding) {
          if (owner !== threadId || (previous && previous !== binding))
            return yield* Effect.fail(failure("会话身份不匹配"));
          return binding;
        }
        if (previous !== undefined)
          yield* Effect.tryPromise({
            try: () => checkBinding(config.root, previous, threadId, cwd),
            catch: () =>
              failure("无法核实此线程的原生绑定，旧隔离会话已保留，请新建线程"),
          });
        if (previous && !hello.agentCapabilities?.sessionCapabilities?.resume)
          return yield* Effect.fail(failure("当前 CLI 不支持恢复原会话"));
        if (input.orchestrationMcp && hello.agentCapabilities?.mcpCapabilities?.http !== true)
          return yield* Effect.fail(failure("当前 CLI 不支持 HTTP MCP"));
        const mcpServers = mcpServersFor(input.orchestrationMcp);
        const session = yield* (
          previous
            ? client.agent
                .resumeSession({ cwd, sessionId: previous, mcpServers })
                .pipe(
                  Effect.map((result) => ({ ...result, sessionId: previous })),
                )
            : client.agent.createSession({ cwd, mcpServers })
        ).pipe(
          Effect.timeout("30 seconds"),
          Effect.mapError(() =>
            failure(
              previous ? "无法恢复原生会话，未重新发送" : "无法创建原生会话",
            ),
          ),
        );
        if (!isCompatibleSessionMode(session))
          return yield* Effect.fail(failure("原生 ACP 会话模式不兼容"));
        const options = yield* configure(
          client,
          session.sessionId,
          session.configOptions ?? [],
          selection.model,
          selectionReasoningEffort(selection),
        );
        if (!isCompatibleSessionMode({ ...session, configOptions: options }))
          return yield* Effect.fail(failure("配置后原生 ACP 会话模式不兼容"));
        if (!previous)
          yield* Effect.tryPromise({
            try: () =>
              checkBinding(config.root, session.sessionId, threadId, cwd, true),
            catch: () => failure("无法保存原生绑定，未发送"),
          });
        if (previous) initialWindow = undefined;
        binding = session.sessionId;
        owner = threadId;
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
      singleAttempt: true,
      instanceId: selection.instanceId,
      driverKind: "antigravity",
      providerSessionId,
      subscribeEvents: () =>
        Effect.succeed({ events: Stream.fromQueue(events) }),
      ensureThread: ({ threadId }) => attach(threadId),
      resumeThread: ({ threadId, providerThreadId }) =>
        Effect.asVoid(attach(threadId, providerThreadId)),
      startTurn: (turn) =>
        Effect.gen(function* () {
          const sessionId = binding;
          if (nativeModeChanged)
            return yield* Effect.fail(failure("原生 ACP 会话模式已变化"));
          if (
            !connection ||
            !client ||
            latestTurn ||
            !sessionId ||
            sessionId !== turn.providerThreadId ||
            owner !== turn.threadId
          )
            return yield* Effect.fail(failure("会话忙或未绑定"));
          if (turn.attachments?.length)
            return yield* Effect.fail(failure("此驱动暂不支持附件"));
          const read = yield* Effect.tryPromise({
            try: () =>
              observe(
                nativeRoot,
                sessionId,
                (model) =>
                  active?.ref.providerTurnId === providerTurnId &&
                  publish({
                    type: "session.notice",
                    providerSessionId,
                    providerThreadId: sessionId,
                    at: new Date().toISOString(),
                    notice: {
                      noticeId: providerTurnId + ":model",
                      level: "info",
                      source: "provider",
                      title: "Antigravity",
                      message: "实际模型：" + model,
                    },
                  }),
              ),
            catch: () => failure("无法确认当前原生会话文件"),
          });
          if (latestTurn) return yield* Effect.fail(failure("会话忙"));
          const prior = yield* Effect.tryPromise({
            try: async () =>
              transcript(await realpath(nativeRoot), sessionId, false),
            catch: () => failure("无法定位原生回合"),
          });
          if (latestTurn) return yield* Effect.fail(failure("会话忙"));
          const denied = turn.authorizeStart?.();
          if (denied) return yield* Effect.fail(denied);
          const providerTurnId =
            sessionId +
            ":" +
            ((prior?.filter((step) => step.type === "USER_INPUT").length ?? 0) +
              1);
          const ref = {
            threadId: turn.threadId,
            providerThreadId: sessionId,
            attemptId: turn.attemptId,
            runId: turn.runId,
            providerTurnId,
          };
          if (initialWindow?.sessionId === sessionId) insights?.window(sessionId, null, initialWindow.update, initialWindow.at);
          initialWindow = undefined;
          latestTurn = { providerTurnId, status: "running" };
          const current = begin(
            providerSessionId,
            ref,
            publish,
            projectUsage,
            outlivesPrompt,
            (outcome) => {
              latestTurn = { providerTurnId, ...outcome };
              active = undefined;
            },
            (request, tool) => {
              const decision = permissionDisposition(policy, request, tool, input.orchestrationMcp);
              return Effect.logInfo("Antigravity ACP permission policy").pipe(
                Effect.annotateLogs(decision),
                Effect.as(decision.disposition),
              );
            },
          );
          active = current;
          const text = [
            ...(turn.hostInstructions ?? []).map((b) => b.text),
            turn.prompt,
          ].join("\n\n");
          yield* client.agent
            .prompt({ sessionId, prompt: [{ type: "text", text: orchestrationPrompt(text, input.orchestrationMcp) }] })
            .pipe(
              Effect.tap((result) =>
                Effect.sync(() => {
                  insights?.prompt(ref, selection.model, result);
                  current.recordPrompt(result);
                }),
              ),
              Effect.flatMap((result) => current.settle(result, read)),
              Effect.raceFirst(
                connection.disconnected.pipe(
                  Effect.andThen(() =>
                    Effect.sync(() =>
                      current.fail("ACP 连接中断，无法确认原生结果"),
                    ),
                  ),
                ),
              ),
              Effect.catchCause(() =>
                Effect.sync(() =>
                  current.fail("ACP 请求失败或连接中断，未自动重发"),
                ),
              ),
              Effect.forkIn(scope, { startImmediately: true }),
            );
          return providerTurnId;
        }),
      interruptTurn: (turn) =>
        Effect.suspend(() => {
          if (
            !client ||
            !active ||
            active.ref.attemptId !== turn.attemptId ||
            active.ref.runId !== turn.runId ||
            active.ref.providerThreadId !== turn.providerThreadId ||
            active.ref.providerTurnId !== turn.providerTurnId
          )
            return Effect.fail(failure("回合已结束"));
          active.stop();
          return client.agent
            .cancel({ sessionId: active.ref.providerThreadId })
            .pipe(Effect.mapError(() => failure("未能发送停止请求")));
        }),
      respondToRuntimeRequest: (answer) =>
        Effect.suspend(() => {
          if (!active?.pending.has(answer.requestId))
            return Effect.fail(new ProviderSessionError({
              code: "acp.session", message: "请求已失效", requestGone: true,
            }));
          return active.respond(answer) ? Effect.void : Effect.fail(new ProviderSessionError({
            code: "acp.session", message: "请求不支持此决定", dispatchDecision: "notSent",
          }));
        }),
      readThreadSnapshot: readLocalHistory(config, cwd, () => ({
        latestTurn, pendingRequests: [...(active?.pending.values() ?? [])],
      })),
    };
    return runtime;
  });
}

export function readLocalHistory(
  config: Launch,
  cwd: string,
  current?: () => Pick<ProviderThreadSnapshot, "latestTurn" | "pendingRequests">,
): ProviderSessionRuntime["readThreadSnapshot"] {
  return (thread) => Effect.tryPromise({
    try: async () => {
      if (!isAbsolute(cwd)) throw Error();
      await checkBinding(
        config.root,
        thread.providerThreadId,
        thread.threadId,
        cwd,
      );
      const steps = await transcript(
        await realpath(nativeRoot),
        thread.providerThreadId,
        false,
      );
      if (!steps) throw Error();
      let ordinal = 0,
        index = 0;
      const messages: ProviderThreadSnapshot["messages"][number][] = [];
      for (const step of steps) {
        if (step.type === "USER_INPUT") {
          ordinal++;
          index = 0;
        }
        if (
          !ordinal ||
          !step.content ||
          !["USER_INPUT", "PLANNER_RESPONSE"].includes(step.type)
        )
          continue;
        const providerTurnId = thread.providerThreadId + ":" + ordinal;
        const role = step.type === "USER_INPUT" ? "user" : "assistant";
        messages.push({
          providerTurnId,
          messageId:
            providerTurnId + ":" + (role === "user" ? "user" : index++),
          role,
          text: role === "user" ? userPrompt(step.content) : step.content,
          ...(thread.purpose === "import" && { weakId: true, stage: "unknown" as const }),
        });
      }
      const live = current?.();
      return {
        ...thread,
        title: null,
        capturedAt: new Date().toISOString(),
        latestTurn: live?.latestTurn ?? null,
        messages,
        pendingRequests: live?.pendingRequests ?? [],
        toolCalls: [],
      };
    },
    catch: () => failure("原生会话历史不可用"),
  });
}
