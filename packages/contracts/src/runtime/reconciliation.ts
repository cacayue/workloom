import type { AttemptId, AttemptRelease } from "./attempt.ts";
import type { ThreadId } from "./thread.ts";

export interface ConfirmReleaseInput {
  readonly threadId: ThreadId;
  readonly attemptId: AttemptId;
  readonly confirmed: true;
}

export type ConfirmReleaseResult =
  | { readonly kind: "released"; readonly release: AttemptRelease }
  | { readonly kind: "notFound" }
  | { readonly kind: "notPending" };
