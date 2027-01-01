import type { LivePlan, ConversationInsightSample, AttemptUsage, CompactionEventPhase, ProviderThreadId, IsoDateTime, ProviderSessionId, RuntimeRequest, RunId, AttemptId, ProviderTurnId } from "@workloom/contracts";
import type {
  ProviderSessionNotice, ProviderSessionReasoning, ProviderResumeThreadInput, ProviderSessionMessage, ProviderSessionToolCall,
  ProviderTurnRef, ProviderTurnTerminalOutcome,
} from "./session-types.ts";

type EventEnvelope = {
  readonly providerSessionId: ProviderSessionId;
  readonly at: IsoDateTime;
};

/** Native counters, before the adapter projects them into the legacy Attempt summary. */
export interface UsageCounters {
  readonly input: number;
  readonly output: number;
  readonly cached: number | null;
  readonly cacheWrite: number | null;
  readonly reasoning: number | null;
  readonly total: number | null;
  readonly costUsd?: number | null;
}

/** A source event is scoped to one Attempt and providerSessionId (the execution generation). */
export interface ProviderUsageObservation {
  readonly source: "codex_token_usage" | "codex_reroute" | "pi_session_stats" | "pi_response" | "acp_prompt" | "acp_session" | "unknown";
  readonly eventId: string;
  readonly scope: "thread" | "attempt" | "response" | "session" | "unknown";
  readonly kind: "thread_cumulative" | "attempt_cumulative" | "attempt_total" | "terminal_delta" | "increment" | "last" | "model" | "session_cost" | "unknown";
  readonly sessionCost?: { readonly amount: number; readonly currency: string };
  readonly actualModel: string | null;
  readonly counters: UsageCounters | null;
  readonly baseline?: UsageCounters | null;
  readonly last?: UsageCounters | null;
  readonly reason?: "counter_reset" | "baseline_missing" | "session_changed" | "compaction_in_interval" | "incomplete" | null;
}

export type ProviderSessionEvent = EventEnvelope & (
  | { readonly type: "insight.observed"; readonly providerThreadId: ProviderThreadId; readonly sample: ConversationInsightSample }
  | { readonly type: "session.updated"; readonly status: "ready" | "closing" }
  | ({ readonly type: "thread.updated"; readonly title: string | null } & ProviderResumeThreadInput)
  | ({ readonly type: "turn.started"; readonly native?: true; readonly startedAt?: IsoDateTime | null } & ProviderTurnRef)
  | ({ readonly type: "turn.plan"; readonly plan: LivePlan } & ProviderTurnRef)
  | ({ readonly type: "turn.usage"; readonly observation?: ProviderUsageObservation; readonly usage: AttemptUsage } & ProviderTurnRef)
  | ({ readonly type: "turn.terminal"; readonly adoptedSkills?: readonly string[]; readonly usage?: AttemptUsage;
      readonly observation?: ProviderUsageObservation; readonly startedAt?: IsoDateTime | null; readonly endedAt?: IsoDateTime | null } & ProviderTurnRef & ProviderTurnTerminalOutcome)
  | { readonly type: "session.notice"; readonly notice: ProviderSessionNotice; readonly providerThreadId?: ProviderThreadId }
  | {
      readonly type: "compaction.updated";
      readonly providerThreadId: ProviderThreadId;
      readonly runId?: RunId;
      readonly attemptId?: AttemptId;
      readonly providerTurnId?: ProviderTurnId;
      readonly compactionId?: string;
      readonly phase: CompactionEventPhase;
      readonly summary?: string;
      readonly errorMessage?: string;
    }
  | ({ readonly type: "reasoning.updated"; readonly reasoning: ProviderSessionReasoning } & ProviderTurnRef)
  | ({ readonly type: "message.updated";
      readonly lifecycle?: Pick<ProviderSessionMessage, "stage" | "complete" | "weakId" | "revision">;
      readonly message: ProviderSessionMessage } & ProviderTurnRef)
  | ({ readonly type: "tool_call.updated"; readonly toolCall: ProviderSessionToolCall } & ProviderTurnRef)
  | ({
      readonly type: "command_output.delta";
      readonly toolCallId: string;
      readonly stream: "stdout" | "stderr";
      readonly delta: string;
    } & ProviderTurnRef)
  | ({
      readonly type: "runtime_request.updated";
      readonly request: RuntimeRequest;
    } & (
      | { readonly scope: "session" }
      | ({ readonly scope: "turn" } & ProviderTurnRef)
    ))
);
