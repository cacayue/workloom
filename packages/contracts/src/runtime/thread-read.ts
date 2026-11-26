import type { ProviderInstanceId } from "../provider/provider-instance.ts";
import type { ProviderThreadId } from "../provider/provider-session.ts";
import type { IsoDateTime, NonNegativeInt } from "../shared/primitives.ts";
import type { Attempt } from "./attempt.ts";
import type { Run } from "./run.ts";
import type { ThreadSendBlock } from "./send-command.ts";
import type { Thread, ThreadId } from "./thread.ts";

export interface ThreadProviderBinding {
  readonly instanceId: ProviderInstanceId;
  readonly providerThreadId: ProviderThreadId;
}

export type ThreadSummary = Thread & { readonly block: ThreadSendBlock | null };

export interface ThreadSnapshot {
  readonly thread: ThreadSummary;
  /** Last per-Thread sequence in this read view; zero before any changes. */
  readonly throughSeq: NonNegativeInt;
  readonly bindings: readonly ThreadProviderBinding[];
  readonly runs: readonly Run[];
  readonly attempts: readonly Attempt[];
}

export type ThreadChange =
  | { readonly kind: "threadUpdated"; readonly thread: ThreadSummary }
  | { readonly kind: "bindingUpdated"; readonly binding: ThreadProviderBinding }
  | { readonly kind: "runUpdated"; readonly run: Run }
  | { readonly kind: "attemptUpdated"; readonly attempt: Attempt };

export interface ThreadChangeEntry {
  readonly threadId: ThreadId;
  readonly seq: NonNegativeInt;
  readonly at: IsoDateTime;
  readonly change: ThreadChange;
}

export type ThreadChangesPage =
  | { readonly resyncRequired: true }
  | {
      readonly resyncRequired: false;
      readonly events: readonly ThreadChangeEntry[];
      /** Pass as afterSeq for the next page; unchanged on an empty page. */
      readonly nextAfterSeq: NonNegativeInt;
    };
