import type {
  AttemptUsage,
  PendingRequest,
  RuntimeRequest,
} from "@workloom/contracts";
import type {
  ProviderSessionEvent,
  ProviderSessionMessage,
  ProviderTurnRef,
  ProviderTurnTerminalOutcome,
} from "@workloom/provider-core";
import type { makePiInsights } from "./insights.ts";
import { failure, record, type Frame, type Rpc } from "./rpc.ts";

export function modelError(message: Frame) {
  const detail = String(message.errorMessage ?? "");
  if (/429|quota|rate.limit/iu.test(detail)) return "Pi 模型额度不足或请求受限";
  if (/\b401\b|unauthorized|invalid.api.key|no api key/iu.test(detail))
    return "Pi 模型认证失败，请在 Pi 中运行 /login 后重试";
  if (/connection error|UND_ERR|ECONN|timeout/iu.test(detail))
    return "Pi 模型连接失败，请检查网络和供应商地址";
  return "Pi 模型请求失败，请检查所选供应商及模型";
}

function delta(before: Frame, after: Frame): AttemptUsage | undefined {
  if (!before.sessionId || before.sessionId !== after.sessionId) return;
  const a = record(before.tokens);
  const b = record(after.tokens);
  const diff = (key: string) => Number(b[key]) - Number(a[key]);
  const inputTokens = diff("input") + diff("cacheWrite");
  const cachedReadTokens = diff("cacheRead");
  const outputTokens = diff("output");
  const cost = Number(after.cost) - Number(before.cost);
  if (
    ![inputTokens, cachedReadTokens, outputTokens].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    !(inputTokens + cachedReadTokens + outputTokens)
  )
    return;
  return {
    status: cost > 0 ? "known" : "partial",
    inputTokens,
    cachedReadTokens,
    outputTokens,
    cacheIncludedInInput: false,
    costUsd: cost > 0 ? cost : null,
    costSource: cost > 0 ? "reported" : "unknown",
    updatedAt: new Date().toISOString(),
  };
}

export function textContent(message: Frame) {
  if (typeof message.content === "string") return message.content;
  if (!Array.isArray(message.content)) return "";
  return message.content
    .map(record)
    .filter((c) => c.type === "text")
    .map((c) => String(c.text))
    .join("");
}

export function startEvents(
  rpc: Rpc,
  providerSessionId: string,
  ref: ProviderTurnRef,
  baseline: Frame,
  publish: (event: ProviderSessionEvent) => void,
  done: (outcome: ProviderTurnTerminalOutcome) => void,
  insights?: ReturnType<typeof makePiInsights>,
) {
  const pending = new Map<string, PendingRequest>();
  let cancelling = false;
  let settled = false;
  let index = 0;
  let streamed = "";
  const initialCompaction = insights?.compactionKey;
  let outcome: ProviderTurnTerminalOutcome = { status: "completed" };
  const envelope = () => ({
    ...ref,
    providerSessionId,
    at: new Date().toISOString(),
  });
  function requestEvent(request: RuntimeRequest) {
    publish({
      ...envelope(),
      type: "runtime_request.updated",
      scope: "turn",
      request,
    });
  }
  function respond(id: string, accept: boolean) {
    const request = pending.get(id);
    if (!request) throw failure("Pi 审批已失效");
    rpc.send({ type: "extension_ui_response", id, confirmed: accept });
    pending.delete(id);
    requestEvent({ ...request, status: "resolved" });
  }
  async function finish(result: ProviderTurnTerminalOutcome) {
    if (settled) return;
    settled = true;
    for (const request of pending.values())
      requestEvent({ ...request, status: "expired" });
    pending.clear();
    const stats = await rpc.call("get_session_stats").catch(() => undefined);
    let usage: AttemptUsage | undefined;
    try { if (stats) usage = delta(baseline, stats); } catch { /* legacy stats are optional */ }
    insights?.finish(ref, baseline, stats, result.status === "completed", initialCompaction !== insights.compactionKey);
    publish({
      ...envelope(),
      type: "turn.terminal",
      ...result,
      ...(usage && { usage }),
    });
    done(result);
  }
  function receive(frame: Frame) {
    if (settled) return;
    if (frame.type === "extension_ui_request") {
      if (frame.method === "notify") return;
      const id = String(frame.id);
      if (
        frame.method !== "confirm" ||
        frame.title !== "workloom:approval:v1" ||
        cancelling
      ) {
        rpc.send({ type: "extension_ui_response", id, cancelled: true });
        return;
      }
      const detail = record(JSON.parse(String(frame.message)));
      if (typeof detail.tool !== "string" || typeof detail.id !== "string")
        throw failure("Pi 审批格式错误");
      const request: PendingRequest = {
        kind: "approval",
        id,
        attemptId: ref.attemptId,
        providerSessionId,
        providerTurnId: ref.providerTurnId,
        status: "pending",
        allowedDecisions: ["accept", "decline", "cancel"],
        prompt: detail.tool + " · " + JSON.stringify(detail.input),
      };
      pending.set(id, request);
      requestEvent(request);
    }
    if (frame.type === "message_update" || frame.type === "message_end") {
      if (frame.type === "message_update") {
        const event = record(frame.assistantMessageEvent);
        if (event.type !== "text_delta" || typeof event.delta !== "string")
          return;
        streamed += event.delta;
      }
      const message =
        frame.type === "message_end"
          ? record(frame.message)
          : { role: "assistant", content: streamed, stopReason: undefined };
      // Pi echoes user-controlled text, including skill XML, without an adoption receipt.
      if (message.role !== "assistant") return;
      const text = textContent(message);
      if (text) {
        const update: ProviderSessionMessage = {
          messageId: ref.providerTurnId + ":" + index,
          providerTurnId: ref.providerTurnId,
          role: "assistant",
          text,
        };
        publish({ ...envelope(), type: "message.updated", message: update });
      }
      if (frame.type === "message_end") {
        index++;
        streamed = "";
        outcome =
          message.stopReason === "error"
            ? {
                status: "failed",
                error: {
                  message: modelError(message),
                },
              }
            : message.stopReason === "aborted"
              ? { status: "interrupted" }
              : { status: "completed" };
      }
    }
    if (
      frame.type === "tool_execution_start" ||
      frame.type === "tool_execution_end"
    ) {
      publish({
        ...envelope(),
        type: "tool_call.updated",
        toolCall: {
          providerTurnId: ref.providerTurnId,
          toolCallId: String(frame.toolCallId),
          name: String(frame.toolName),
          status:
            frame.type === "tool_execution_start"
              ? "running"
              : frame.isError
                ? "failed"
                : "completed",
        },
      });
    }
    if (frame.type === "auto_compaction_start") {
      publish({
        ...envelope(),
        type: "compaction.updated",
        phase: "started",
        ...(typeof frame.reason === "string" && frame.reason.trim() && { summary: frame.reason.trim() }),
      });
    }
    if (frame.type === "auto_compaction_end") {
      const aborted = frame.aborted === true;
      const errorMessage = typeof frame.errorMessage === "string" && frame.errorMessage.trim()
        ? frame.errorMessage.trim()
        : undefined;
      const result = record(frame.result);
      const summary = typeof result.summary === "string" && result.summary.trim()
        ? result.summary.trim()
        : undefined;
      const phase = aborted ? "cancelled" : errorMessage || frame.result == null ? "failed" : "completed";
      publish({
        ...envelope(),
        type: "compaction.updated",
        phase,
        ...(summary && { summary }),
        ...(errorMessage && { errorMessage }),
      });
    }
    if (frame.type === "agent_settled")
      void finish(cancelling ? { status: "cancelled" } : outcome);
  }
  rpc.listen(receive);
  publish({ ...envelope(), type: "turn.started" });
  return {
    ref,
    pending,
    respond,
    finish,
    async cancel() {
      cancelling = true;
      for (const id of pending.keys()) respond(id, false);
      await rpc.call("abort");
    },
  };
}
