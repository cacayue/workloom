import type { ProjectId } from "../shared/primitives.ts";
import type { WorktreeId } from "../workspace/worktree-slot.ts";

export type ThreadId = string

export type ThreadStatus = 'active' | 'archived'

export type Thread = (
	| { readonly projectId: null; readonly worktreeId: null }
	| { readonly projectId: ProjectId; readonly worktreeId: WorktreeId | null }
) & {
	readonly id: ThreadId
	readonly title: string | null
	readonly status: ThreadStatus
	/** ISO 8601 timestamp marking thread creation. */
	readonly createdAt: string
	/** ISO 8601 timestamp marking the latest update to the thread. */
	readonly updatedAt: string
}
