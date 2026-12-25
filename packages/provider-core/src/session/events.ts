import type { LivePlan, ConversationInsightSample, AttemptUsage, CompactionEventPhase, ProviderThreadId, IsoDateTime, ProviderSessionId, RuntimeRequest, RunId, AttemptId, ProviderTurnId } from "@workloom/contracts";
import type {
  ProviderSessionNotice, ProviderSessionReasoning, ProviderResumeThreadInput, ProviderSessionMessage, ProviderSessionToolCall,
  ProviderTurnRef, ProviderTurnTerminalOutcome,
} from "./session-types.ts";

type EventEnvelope = {
  readonly providerSessionId: ProviderSessionId;
  readonly at: IsoDateTime;
};

export type ProviderSessionEvent = EventEnvelope & (
  | { readonly type: "insight.observed"; readonly providerThreadId: ProviderThreadId; readonly sample: ConversationInsightSample }
  | { readonly type: "session.updated"; readonly status: "ready" | "closing" }
  | ({ readonly type: "thread.updated"; readonly title: string | null } & ProviderResumeThreadInput)
  | ({ readonly type: "turn.started"; readonly startedAt?: IsoDateTime | null } & ProviderTurnRef)
  | ({ readonly type: "turn.plan"; readonly plan: LivePlan } & ProviderTurnRef)
  | ({ readonly type: "turn.usage";
      readonly observation?: { readonly kind: "thread_cumulative"; readonly total: number; readonly input: number; readonly cached: number; readonly output: number; readonly reasoning: number }
        | { readonly kind: "attempt_total" };
      readonly usage: AttemptUsage } & ProviderTurnRef)
  | ({ readonly type: "turn.terminal"; readonly adoptedSkills?: readonly string[]; readonly usage?: AttemptUsage; readonly startedAt?: IsoDateTime | null; readonly endedAt?: IsoDateTime | null } & ProviderTurnRef & ProviderTurnTerminalOutcome)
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
  | ({ readonly type: "message.updated"; readonly message: ProviderSessionMessage } & ProviderTurnRef)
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