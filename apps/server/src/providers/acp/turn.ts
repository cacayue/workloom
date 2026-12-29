import { Effect, Deferred } from "effect";
import { isPlanEntries } from "./protocol/compat.ts";
import type { LivePlan, PendingRequest, AttemptUsage } from "@workloom/contracts";
import type {
  ProviderSessionEvent,
  ProviderTurnRef,
  ProviderTurnTerminalOutcome,
} from "@workloom/provider-core";
import type {
  RequestPermissionRequest,
  RequestPermissionResponse,
  SessionUpdate,
  ToolCallUpdate,
  PromptResponse,
} from "./protocol/compat.ts";

const cancelled: RequestPermissionResponse = {
  outcome: { outcome: "cancelled" },
};
export function begin(
  providerSessionId: string,
  ref: ProviderTurnRef,
  publish: (event: ProviderSessionEvent) => void,
  projectUsage: (sample: PromptResponse["usage"]) => AttemptUsage | undefined,
  outlivesPrompt: (tool: ToolCallUpdate) => boolean,
  done: (outcome: ProviderTurnTerminalOutcome) => void,
) {
  const envelope = () => ({
    ...ref,
    providerSessionId,
    at: new Date().toISOString(),
  });
  const pending = new Map<string, PendingRequest>();
  const replies = new Map<string, (decision: string) => void>();
  const tools = new Map<string, ToolCallUpdate>();
  const compactionSummaries = new Map<string, string>();
  const plans = new Map<string | null, LivePlan>();
  const running = new Set<string>();
  let stopping = false,
    ended = false,
    text = "",
    index = 0;
  function respond(id: string, decision: string) {
    const request = pending.get(id),
      reply = replies.get(id);
    if (!request || !reply) return false;
    pending.delete(id);
    replies.delete(id);
    reply(decision);
    publish({
      ...envelope(),
      type: "runtime_request.updated",
      scope: "turn",
      request: { ...request, status: "resolved" },
    });
    return true;
  }
  function drain() {
    for (const id of pending.keys()) respond(id, "cancel");
  }
  function permission(request: RequestPermissionRequest) {
    return Effect.gen(function* () {
      if (stopping || ended) return cancelled;
      const allow = request.options.find((o) => o.kind === "allow_once");
      const deny = request.options.find((o) => o.kind === "reject_once");
      if (!allow || !deny) return cancelled;
      const id = crypto.randomUUID();
      const result = yield* Deferred.make<RequestPermissionResponse>();
      const item: PendingRequest = {
        kind: "approval",
        id,
        attemptId: ref.attemptId,
        providerSessionId,
        providerTurnId: ref.providerTurnId,
        status: "pending",
        allowedDecisions: ["accept", "decline", "cancel"],
        prompt: request.toolCall.title ?? request.title ?? "允许此次工具调用？",
      };
      pending.set(id, item);
      replies.set(id, (d) =>
        Effect.runSync(
          Deferred.succeed(
            result,
            d === "cancel"
              ? cancelled
              : {
                  outcome: {
                    outcome: "selected",
                    optionId: d === "accept" ? allow.optionId : deny.optionId,
                  },
                },
          ),
        ),
      );
      publish({
        ...envelope(),
        type: "runtime_request.updated",
        scope: "turn",
        request: item,
      });
      return yield* Deferred.await(result);
    });
  }
  function update(u: SessionUpdate) {
    if (ended) return;
    if (u.sessionUpdate === "compaction_summary_chunk" && u.content.type === "text") {
      const nextSummary = (compactionSummaries.get(u.compactionId) ?? "") + u.content.text;
      compactionSummaries.set(u.compactionId, nextSummary);
      return;
    }
    if (u.sessionUpdate === "compaction_update") {
      const rawStatus = u.status.toLowerCase();
      const phase =
        rawStatus === "started" || rawStatus === "running" || rawStatus === "in_progress" ? "started"
          : rawStatus === "completed" || rawStatus === "succeeded" ? "completed"
          : rawStatus === "cancelled" || rawStatus === "canceled" || rawStatus === "aborted" ? "cancelled"
          : "failed";
      const summaryParts = (u.summary ?? [])
        .filter((block): block is Extract<typeof block, { type: "text" }> => block.type === "text")
        .map(block => block.text)
        .join("");
      const summary = summaryParts.trim() || compactionSummaries.get(u.compactionId)?.trim() || undefined;
      const errorMessage = typeof u.error === "string" && u.error.trim() ? u.error.trim() : undefined;
      if (phase !== "started") compactionSummaries.delete(u.compactionId);
      publish({
        ...envelope(),
        type: "compaction.updated",
        compactionId: u.compactionId,
        phase,
        ...(summary && { summary }),
        ...(errorMessage && { errorMessage }),
      });
      return;
    }
    if (u.sessionUpdate === "plan" || u.sessionUpdate === "plan_update" || u.sessionUpdate === "plan_removed") {
      const id = u.sessionUpdate === "plan" ? null : u.sessionUpdate === "plan_removed" ? u.planId : u.plan.planId;
      const entries = u.sessionUpdate === "plan" ? u.entries
        : u.sessionUpdate === "plan_update" && u.plan.type === "items" && isPlanEntries(u.plan.entries) ? u.plan.entries : [];
      const plan = entries.flatMap<LivePlan[number]>(({ content, status }) => {
        if (status === "in_progress") return [{ step: content, status: "inProgress" }];
        if (status === "completed" || status === "pending") return [{ step: content, status }];
        return [];
      });
      if (plan.length) plans.set(id, plan);
      else plans.delete(id);
      publish({ ...envelope(), type: "turn.plan", plan: Array.from(plans.values()).flat() });
      return;
    }
    if (u.sessionUpdate === "usage_update") {
      // ACP reports a session total, not an incremental price for this prompt.
      if (u.cost) {
        const { amount, currency } = u.cost;
        const stamp = envelope();
        publish({ ...stamp, type: "turn.usage",
          usage: { status: "unknown", inputTokens: null, outputTokens: null, cachedReadTokens: null,
            cacheIncludedInInput: "unknown", costUsd: null, costSource: "unknown", updatedAt: stamp.at },
          observation: { kind: "session_cost", source: "acp_session", scope: "session",
            eventId: JSON.stringify([currency, amount]), sessionCost: { amount, currency }, counters: null, actualModel: null },
        });
      }
      publish({
        ...envelope(),
        type: "session.notice",
        notice: {
          noticeId: ref.providerTurnId + ":context",
          source: "provider",
          level: "info",
          title: "上下文",
          message: u.used + " / " + u.size,
        },
      });
    }
    if (
      u.sessionUpdate === "agent_message_chunk" &&
      u.content.type === "text"
    ) {
      text += u.content.text;
      publish({
        ...envelope(),
        type: "message.updated",
        message: {
          messageId: ref.providerTurnId + ":" + index,
          weakId: true, complete: false,
          providerTurnId: ref.providerTurnId,
          role: "assistant",
          text,
        },
      });
    }
    if (
      u.sessionUpdate === "tool_call" ||
      u.sessionUpdate === "tool_call_update"
    ) {
      if (text) {
        closeMessage("process");
        text = "";
        index++;
      }
      const id = u.toolCallId,
        tool = { ...tools.get(id), ...u },
        name = tool.title ?? tool.name ?? "Tool";
      tools.set(id, tool);
      const status =
        tool.status === "completed"
          ? "completed"
          : tool.status === "failed"
            ? "failed"
            : "running";
      if (status === "running" && outlivesPrompt(tool)) running.add(id);
      else running.delete(id);
      publish({
        ...envelope(),
        type: "tool_call.updated",
        toolCall: {
          providerTurnId: ref.providerTurnId,
          toolCallId: id,
          name,
          status,
        },
      });
    }
  }
  // One prompt RPC owns this turn. Its receipt can precede tool settlement by minutes.
  function recordPrompt({ usage: total, error, stopReason }: PromptResponse) {
    if (ended || !total) return;
    const usage = projectUsage(total);
    if (usage) publish({
      ...envelope(), type: "turn.usage", usage,
      observation: {
        source: "acp_prompt", eventId: "prompt-total", kind: "attempt_total", scope: "attempt", actualModel: null,
        counters: {
          total: total.totalTokens, input: total.inputTokens, output: total.outputTokens,
          cached: total.cachedReadTokens ?? null, cacheWrite: total.cachedWriteTokens ?? null,
          reasoning: total.thoughtTokens ?? null,
        },
        reason: !error && stopReason === "end_turn" ? null : "incomplete",
      },
    });
  }
  function closeMessage(stage: "answer" | "process") {
    publish({ ...envelope(), type: "message.updated", message: {
      messageId: ref.providerTurnId + ":" + index, providerTurnId: ref.providerTurnId,
      role: "assistant", text, weakId: true, complete: true, stage,
    } });
  }
  function finish(result: ProviderTurnTerminalOutcome) {
    if (ended) return;
    ended = true;
    clearTimeout(deadline);
    drain();
    if (text && result.status === "completed") closeMessage("answer");
    done(result);
    publish({ ...envelope(), type: "turn.terminal", ...result });
  }
  function fail(message: string) {
    finish({ status: "failed", error: { message } });
  }
  const settle = (
    response: PromptResponse,
    read: () => Promise<string | { failure: string }>,
  ) =>
    Effect.gen(function* () {
      if (
        response.error ||
        !["cancelled", "end_turn"].includes(response.stopReason)
      )
        return fail("ACP 未正常完成：" + response.stopReason);
      if (response.stopReason === "cancelled") stop();
      for (let i = 0; i < 7200 && !ended; i++) {
        if (stopping && !running.size) return finish({ status: "cancelled" });
        yield* Effect.sleep("250 millis");
        const state = yield* Effect.tryPromise(read).pipe(
          Effect.orElseSucceed(() => "unknown"),
        );
        if (ended) return;
        if (typeof state === "object") return fail(state.failure);
        if (stopping) {
          if (!running.size) return finish({ status: "cancelled" });
          continue;
        }
        if (i >= 119 && state === "unknown" && !running.size) break;
        if (state === "completed" && !running.size && !pending.size)
          return finish({ status: "completed" });
      }
      fail("无法确认原生回合结果，请核对会话");
    });
  let deadline: ReturnType<typeof setTimeout> | undefined;
  function stop() {
    if (stopping || ended) return;
    stopping = true;
    drain();
    deadline = setTimeout(
      () => fail("停止超时，无法确认原生回合或后台命令已停止"),
      10000,
    );
  }
  publish({ ...envelope(), type: "turn.started" });
  return {
    ref,
    pending,
    permission,
    update,
    respond,
    recordPrompt,
    fail,
    settle,
    stop,
  };
}
