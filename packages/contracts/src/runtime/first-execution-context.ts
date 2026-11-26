import type { ModelSelection } from "../provider/model-selection.ts";
import type { RuntimeMode } from "../provider/provider-policy.ts";
import type { ProviderInteractionMode } from "../provider/provider-session.ts";
import type { ProjectId } from "../shared/primitives.ts";
import type { GitWorktreeState, WorktreeId } from "../workspace/worktree-slot.ts";

export type FirstExecutionContext = (
  | { readonly projectId: null; readonly worktreeId: null; readonly checkout: null }
  | {
      readonly projectId: ProjectId;
      readonly worktreeId: WorktreeId | null;
      readonly checkout:
        | (Pick<GitWorktreeState, "branch" | "head"> & {
            /** Absolute checkout path on the Host. */
            readonly root: string;
          })
        | null;
    }
) & {
  readonly selection: ModelSelection;
  readonly policy: {
    readonly cwd: string;
    readonly runtimeMode: RuntimeMode;
    readonly interactionMode: ProviderInteractionMode;
    readonly maxRuntimeMode?: RuntimeMode;
  };
};
