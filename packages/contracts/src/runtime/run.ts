import type { ErrorInfo } from '../shared/error.ts';
import type { ThreadId } from './thread.ts'

export type RunId = string

interface RunBase {
	readonly id: RunId;
	readonly threadId: ThreadId;
	/** ISO 8601 timestamp. */
	createdAt: string;
}

export type Run<TResult = unknown> = RunBase & (
	| { status: 'queued' }
	| { status: 'running'; startedAt: string }
	| { status: 'succeeded'; startedAt: string; finishedAt: string; result: TResult }
	| { status: 'failed'; startedAt?: string; finishedAt: string; error: ErrorInfo }
	| { status: 'cancelled'; startedAt?: string; finishedAt: string }
);

export type RunStatus = Run['status'];
