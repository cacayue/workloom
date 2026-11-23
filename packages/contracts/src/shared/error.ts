export interface ErrorInfo {
	/** A stable, namespaced code when the failure has a known classification. */
	readonly code?: string
	readonly message: string
}
