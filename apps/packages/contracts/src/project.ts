export type ProjectId = string

export type ProjectStatus = 'active' | 'archived'

export interface Project {
	readonly id: ProjectId
	readonly name: string
	readonly status: ProjectStatus
	/** Canonical absolute path on the Host. */
	readonly workspaceRoot: string
	/** Host-resolved repository identity, when available. */
	readonly repositoryIdentity: string | null
}
