import type {
  ModelSelection, ProviderDriverKind, ProviderInstanceId,
  ProviderSessionId, ProviderThreadId, ProviderTurnId, ThreadId,
} from "@workloom/contracts";
import type * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";
import type * as Stream from "effect/Stream";
import type { ProviderSessionError } from "../host/errors.ts";
import type { ProviderSessionEvent } from "./events.ts";
import type {
  ProviderEnsureThreadInput, ProviderInterruptInput, ProviderReadThreadSnapshotInput,
  ProviderResumeThreadInput, ProviderRuntimeRequestResponseInput, ProviderSteerInput,
  ProviderThreadSnapshot, ProviderTurnInput,
} from "./session-types.ts";

export interface ProviderSessionEventSubscription {
  readonly events: Stream.Stream<ProviderSessionEvent, ProviderSessionError>;
}

export interface ProviderSessionRuntime {
  /** Wire events lack turn identity: resume on a fresh connection for each attempt. */
  readonly singleAttempt?: boolean;
  /** A driver can veto reuse if its executable or connection changed. */
  readonly canReuse?: Effect.Effect<boolean>;
  readonly instanceId: ProviderInstanceId;
  readonly driverKind: ProviderDriverKind;
  readonly providerSessionId: ProviderSessionId;
  /** Optional legacy direct event stream; Host event pumps always consume `subscribeEvents()`. */
  readonly events?: Stream.Stream<ProviderSessionEvent, ProviderSessionError>;
  readonly subscribeEvents: () => Effect.Effect<
    ProviderSessionEventSubscription, ProviderSessionError, Scope.Scope
  >;

  readonly ensureThread: (
    input: ProviderEnsureThreadInput,
  ) => Effect.Effect<ProviderThreadId, ProviderSessionError>;
  readonly resumeThread: (
    input: ProviderResumeThreadInput,
  ) => Effect.Effect<void, ProviderSessionError>;
  readonly startTurn: (
    input: ProviderTurnInput,
  ) => Effect.Effect<ProviderTurnId, ProviderSessionError>;
  readonly interruptTurn: (
    input: ProviderInterruptInput,
  ) => Effect.Effect<void, ProviderSessionError>;
  readonly respondToRuntimeRequest: (
    input: ProviderRuntimeRequestResponseInput,
  ) => Effect.Effect<void, ProviderSessionError>;
  readonly readThreadSnapshot: (
    input: ProviderReadThreadSnapshotInput,
  ) => Effect.Effect<ProviderThreadSnapshot, ProviderSessionError>;

  readonly steerTurn?: (input: ProviderSteerInput) => Effect.Effect<void, ProviderSessionError>;
  readonly applyModelSelection?: (
    input: ProviderResumeThreadInput & { readonly selection: ModelSelection },
  ) => Effect.Effect<void, ProviderSessionError>;
  readonly rollbackThread?: (
    input: ProviderResumeThreadInput & { readonly keepThroughTurnId: ProviderTurnId },
  ) => Effect.Effect<void, ProviderSessionError>;
  readonly forkThread?: (
    input: ProviderResumeThreadInput & { readonly targetThreadId: ThreadId; readonly keepThroughTurnId?: ProviderTurnId },
  ) => Effect.Effect<ProviderThreadId, ProviderSessionError>;
  readonly unloadThread?: (
    input: ProviderResumeThreadInput,
  ) => Effect.Effect<void, ProviderSessionError>;
}