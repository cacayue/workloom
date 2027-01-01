import { livePlanSchema, type ServerProviderUsageLimits } from "@workloom/contracts";
import { mapLimits } from "./usage-limits.ts";
import type { ProviderSessionId } from "@workloom/contracts";
import type { ProviderTurnRef } from "@workloom/provider-core";
import * as Effect from "effect/Effect";
import { type CodexServerNotification, isObject, isUnknownServerNotification } from "../protocol.ts";
import type { makeCodexInsights } from "./insights.ts";
import { makeCodexUsage } from "./usage-observation.ts";
import type { RuntimeRequests } from "./runtime-requests.ts";
import { nowIso, type SessionEvents } from "./session-events.ts";
import { mapCodexTurnTerminalOutcome, mapItemToToolCall, mapTurnErrorToErrorInfo, reasoningText } from "./transcript.ts";
import type { TurnRegistry } from "@workloom/provider-core";

type Known = Exclude<CodexServerNotification, { unknown: true }>;
type Params<M extends Known["method"]> = Extract<Known, { method: M }>["params"];
type ItemEvent = Extract<Known, { method: "item/started" | "item/completed" | "item/autoApprovalReview/completed" | "item/agentMessage/delta" | "item/plan/delta" |
  "item/commandExecution/outputDelta" | "item/reasoning/summaryPartAdded" | "item/reasoning/summaryTextDelta" | "item/reasoning/textDelta" }>;
type TurnText = { denials: Map<string, string>; reasoning: Map<string, { summary: string[]; content: string[] }>; messages: Map<string, string> };
interface Options {
  readonly applyUsageLimits?: ((limits: ServerProviderUsageLimits) => Effect.Effect<void>) | undefined;
  readonly providerSessionId: ProviderSessionId;
  readonly turnRegistry: TurnRegistry;
  readonly runtimeRequests: RuntimeRequests;
  readonly events: SessionEvents;
  readonly insights: ReturnType<typeof makeCodexInsights>;
}

function applyReasoningDelta(text: TurnText, p: Params<"item/reasoning/summaryPartAdded" | "item/reasoning/summaryTextDelta" | "item/reasoning/textDelta">) {
  const parts = text.reasoning.get(p.itemId) ?? { summary: [], content: [] };
  text.reasoning.set(p.itemId, parts);
  if ("delta" in p) {
    const [array, index] = "summaryIndex" in p ? [parts.summary, p.summaryIndex] as const : [parts.content, p.contentIndex] as const;
    array[index] = (array[index] ?? "") + p.delta;
  }
  return { reasoningId: p.itemId, providerTurnId: p.turnId, text: reasoningText(parts), streaming: true };
}

function publishItem(options: Options, ref: ProviderTurnRef, text: TurnText, event: ItemEvent) {
  const base = { ...ref, at: nowIso(), providerSessionId: options.providerSessionId };
  const publish = options.events.publish;
  switch (event.method) {
    case "item/autoApprovalReview/completed": {
      const { review, targetItemId } = event.params;
      const reason = review.rationale?.trim();
      if (targetItemId && review.status === "denied" && reason) text.denials.set(targetItemId, reason);
      return Effect.void;
    }
    case "item/reasoning/summaryPartAdded":
    case "item/reasoning/summaryTextDelta":
    case "item/reasoning/textDelta":
      return publish({ ...base, type: "reasoning.updated", reasoning: applyReasoningDelta(text, event.params) });
    case "item/commandExecution/outputDelta":
      return publish({ ...base, type: "command_output.delta", toolCallId: event.params.itemId, stream: "stdout", delta: event.params.delta });
    case "item/plan/delta":
    case "item/agentMessage/delta": {
      const { itemId, delta } = event.params;
      const next = (text.messages.get(itemId) ?? "") + delta;
      text.messages.set(itemId, next);
      return publish({ ...base, type: "message.updated", lifecycle: {
        stage: event.method === "item/plan/delta" ? "plan" : "unknown", complete: false,
      }, message: { messageId: itemId, providerTurnId: ref.providerTurnId, role: "assistant", text: next } });
    }
    default: return publishItemLifecycle(options, base, text, event.params.item, event.method === "item/started");
  }
}

function publishItemLifecycle(options: Options, base: ProviderTurnRef & { at: string; providerSessionId: string },
  text: TurnText, item: Params<"item/started">["item"], started: boolean) {
  const providerTurnId = base.providerTurnId;
  if (item.type === "contextCompaction") {
    return options.events.publish({
      ...base,
      type: "compaction.updated",
      compactionId: item.id,
      phase: started ? "started" : "completed",
    });
  }
  if (item.type === "reasoning") {
    const previous = text.reasoning.get(item.id);
    const parts = { summary: [...(item.summary?.length ? item.summary : previous?.summary ?? [])],
      content: [...(item.content?.length ? item.content : previous?.content ?? [])] };
    text.reasoning.set(item.id, parts);
    return options.events.publish({ ...base, type: "reasoning.updated",
      reasoning: { reasoningId: item.id, providerTurnId, text: reasoningText(parts), streaming: started } });
  }
  if (item.type === "agentMessage" || item.type === "plan") {
    text.messages.set(item.id, item.text);
    return options.events.publish({ ...base, type: "message.updated", lifecycle: {
      stage: item.type === "plan" ? "plan" : item.phase === "final_answer" ? "answer" : item.phase ? "process" : "unknown",
      complete: !started,
    }, message: { messageId: item.id, providerTurnId, role: "assistant", text: item.text } });
  }
  if (!started && item.type === "commandExecution" && item.status === "declined") {
    const reason = text.denials.get(item.id);
    text.denials.delete(item.id);
    if (reason && !item.aggregatedOutput) item = { ...item, aggregatedOutput: "Codex 自动审查拒绝了此命令：" + reason };
  }
  const toolCall = mapItemToToolCall(item, providerTurnId, started ? "running" : "completed");
  return toolCall ? options.events.publish({ ...base, type: "tool_call.updated", toolCall }) : Effect.void;
}

function publishNotice(options: Options, { name, error, failureReason, status, threadId }: Params<"mcpServer/startupStatus/updated">) {
  if (status !== "failed" && !error && !failureReason) return Effect.void;
  const message = name + "：" + (error || failureReason || "未提供失败原因");
  return options.events.publish({ type: "session.notice", at: nowIso(), providerSessionId: options.providerSessionId,
    ...(threadId ? { providerThreadId: threadId } : {}),
    notice: { noticeId: JSON.stringify([threadId ?? "", name, message]), source: "mcp", level: "warning", title: "MCP 服务启动失败", message } });
}

function turnTime(seconds: number | null | undefined) {
  return seconds == null ? null : new Date(seconds * 1000).toISOString();
}

function finishTurn(options: Options, texts: Map<string, TurnText>, usage: ReturnType<typeof makeCodexUsage>, event: Extract<Known, { method: "turn/completed" | "error" }>) {
  const { threadId } = event.params;
  const terminal = event.method === "turn/completed" ? mapCodexTurnTerminalOutcome(event.params.turn)
    : event.params.willRetry ? null : { status: "failed" as const, error: mapTurnErrorToErrorInfo(event.params.error) };
  if (!terminal) return Effect.void;
  const turnId = event.method === "turn/completed" ? event.params.turn.id : event.params.turnId;
  return Effect.gen(function* () {
    const ref = yield* options.turnRegistry.finish(threadId, turnId);
    if (!ref) return;
    texts.delete(JSON.stringify([ref.providerThreadId, ref.providerTurnId]));
    usage.finish(ref);
    const at = nowIso();
    yield* options.insights?.finish(ref, terminal.status === "completed", at) ?? Effect.void;
    yield* options.events.publish({ ...ref, type: "turn.terminal", ...terminal, at, providerSessionId: options.providerSessionId,
      ...(event.method === "turn/completed" && { startedAt: turnTime(event.params.turn.startedAt), endedAt: turnTime(event.params.turn.completedAt) }) });
  });
}

function handleItem(options: Options, texts: Map<string, TurnText>, event: Known) {
  switch (event.method) {
    case "item/autoApprovalReview/completed":
    case "item/started":
    case "item/completed":
    case "item/commandExecution/outputDelta":
    case "item/plan/delta":
    case "item/agentMessage/delta":
    case "item/reasoning/summaryPartAdded":
    case "item/reasoning/summaryTextDelta":
    case "item/reasoning/textDelta":
      return Effect.gen(function* () {
        const { threadId, turnId } = event.params;
        if ((event.method === "item/started" || event.method === "item/completed") && event.params.item.type === "contextCompaction")
          yield* options.insights?.compact(threadId, turnId, event.params.item.id, event.method === "item/started", nowIso()) ?? Effect.void;
        const ref = yield* options.turnRegistry.resolve(threadId, turnId);
        if (!ref) return;
        const key = JSON.stringify([ref.providerThreadId, ref.providerTurnId]);
        const text = texts.get(key) ?? { denials: new Map(), messages: new Map(), reasoning: new Map() };
        texts.set(key, text);
        yield* publishItem(options, ref, text, event);
      });
    default: return Effect.void;
  }
}

export function makeNotificationHandler(options: Options) {
  const texts = new Map<string, TurnText>();
  const usage = makeCodexUsage();
  return (event: CodexServerNotification) => {
    if (isUnknownServerNotification(event)) {
      if (event.method === "turn/plan/updated" && isObject(event.params)) {
        const { threadId, turnId, plan } = event.params;
        const parsed = livePlanSchema.safeParse(plan);
        if (typeof threadId !== "string" || typeof turnId !== "string" || !parsed.success) return Effect.void;
        return Effect.gen(function* () {
          const ref = yield* options.turnRegistry.resolve(threadId, turnId);
          if (ref) yield* options.events.publish({ ...ref, type: "turn.plan", plan: parsed.data,
            providerSessionId: options.providerSessionId, at: nowIso() });
        });
      }
      if (event.method === "model/rerouted") {
        options.insights?.setModel(null);
        if (!isObject(event.params)) return Effect.void;
        const { threadId, turnId, toModel } = event.params;
        if (typeof threadId !== "string" || typeof turnId !== "string" || typeof toModel !== "string" ||
            !/^[A-Za-z0-9][A-Za-z0-9_./:+@-]{0,255}$/u.test(toModel)) return Effect.void;
        return Effect.gen(function* () {
          const ref = yield* options.turnRegistry.resolve(threadId, turnId);
          if (!ref) return;
          usage.reroute(ref, toModel);
          const at = nowIso();
          yield* options.events.publish({ ...ref, type: "turn.usage", providerSessionId: options.providerSessionId, at,
            observation: { source: "codex_reroute", kind: "model", scope: "attempt", eventId: toModel, actualModel: toModel, counters: null },
            usage: { status: "unknown", inputTokens: null, cachedReadTokens: null, outputTokens: null,
              cacheIncludedInInput: "unknown", costUsd: null, costSource: "unknown", updatedAt: at } });
        });
      }
      if (event.method === "thread/compacted" && isObject(event.params) && typeof event.params.threadId === "string") {
        const providerThreadId = event.params.threadId;
        const turnId = typeof event.params.turnId === "string" ? event.params.turnId : undefined;
        return options.events.publish({
          type: "compaction.updated",
          providerSessionId: options.providerSessionId,
          providerThreadId,
          ...(turnId && { providerTurnId: turnId }),
          phase: "completed",
          at: nowIso(),
        });
      }
      return Effect.void;
    }
    switch (event.method) {
      case "account/rateLimits/updated":
        return options.applyUsageLimits?.(mapLimits(event.params)) ?? Effect.void;
      case "thread/tokenUsage/updated":
        return Effect.gen(function* () {
          const ref = yield* options.turnRegistry.resolve(event.params.threadId, event.params.turnId);
          const { tokenUsage } = event.params;
          const at = nowIso();
          yield* options.insights?.tokens(event.params.threadId, event.params.turnId, !!ref, tokenUsage, at) ?? Effect.void;
          if (!ref) return;
          const { inputTokens, cachedInputTokens, outputTokens } = tokenUsage.last;
          const observation = usage.observe(ref, tokenUsage);
          if (!observation) return;
          yield* options.events.publish({ ...ref, type: "turn.usage", providerSessionId: options.providerSessionId, at,
            observation,
            usage: { inputTokens, cachedReadTokens: cachedInputTokens, outputTokens, cacheIncludedInInput: true,
              costUsd: null, costSource: "unknown", status: "partial", updatedAt: at } });
        });
      case "turn/started":
        return Effect.gen(function* () {
          const ref = yield* options.turnRegistry.resolve(event.params.threadId, event.params.turn.id);
          if (ref) yield* options.events.publish({ ...ref, type: "turn.started", native: true, providerSessionId: options.providerSessionId,
            at: nowIso(), startedAt: turnTime(event.params.turn.startedAt) });
        });
      case "turn/completed":
      case "error": return finishTurn(options, texts, usage, event);
      case "mcpServer/startupStatus/updated": return publishNotice(options, event.params);
      case "serverRequest/resolved": return options.runtimeRequests.resolveRemote(String(event.params.requestId));
      default: return handleItem(options, texts, event);
    }
  };
}
