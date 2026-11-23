import type { ProjectId } from "../shared/primitives.ts";

export type WorktreeId = string

export interface WorktreeSlot {
	readonly id: WorktreeId
	readonly projectId: ProjectId
	/** Absolute path to the checkout on the Host. */
	readonly checkoutPath: string
	readonly readonly: boolean
}

/** Git metadata read by the Host for a registered checkout. */
export interface GitWorktreeState {
	/** Null for a detached checkout. */
	readonly branch: string | null
	/** Commit ID, or null before the first commit. */
	readonly head: string | null
	readonly locked: boolean
	readonly prunable: boolean
}

export interface WorktreeSlotView extends WorktreeSlot {
	/** Null when the Host cannot resolve Git metadata for the checkout. */
	readonly git: GitWorktreeState | null
}
