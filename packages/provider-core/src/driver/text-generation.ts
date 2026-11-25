import type { ErrorInfo } from "@workloom/contracts";
import type * as Effect from "effect/Effect";

export interface ProviderTextGeneration {
  readonly generateThreadTitle: (input: {
    readonly cwd: string;
    readonly message: string;
  }) => Effect.Effect<{ readonly title: string }, ErrorInfo>;

  readonly generateCommitMessage: (input: {
    readonly cwd: string;
    readonly stagedSummary: string;
    readonly stagedPatch: string;
  }) => Effect.Effect<{
    readonly subject: string;
    readonly body: string;
  }, ErrorInfo>;
}