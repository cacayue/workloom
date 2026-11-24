import type { ProviderSessionId, ProviderThreadId, ProviderTurnId } from '../provider/provider-session.ts';
import type { ErrorInfo } from '../shared/error.ts'
import type { RunId } from './run.ts'

export type AttemptId = string

interface AttemptBase {
	readonly id: AttemptId
	readonly runId: RunId
	readonly providerId: string
	/** ISO 8601 timestamp when the Host recorded dispatch intent. */
	readonly dispatchedAt: string
	readonly providerThreadId?: ProviderThreadId
	readonly providerSessionId?: ProviderSessionId
	readonly providerTurnId?: ProviderTurnId
}

export type Attempt = AttemptBase & (
	| { readonly status: 'dispatching' }
	| { readonly status: 'running'; readonly startedAt: string }
	| { readonly status: 'succeeded'; readonly startedAt: string; readonly finishedAt: string }
	| { readonly status: 'failed'; readonly startedAt?: string; readonly finishedAt: string; readonly error: ErrorInfo }
	| { readonly status: 'cancelled'; readonly startedAt?: string; readonly finishedAt: string }
	| { readonly status: 'unknown'; readonly startedAt?: string }
)
