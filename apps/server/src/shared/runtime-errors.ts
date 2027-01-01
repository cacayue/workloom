import type { ProviderSessionErrorCode } from "@workloom/provider-core";
import { RUNTIME_ERROR_CODES, type RuntimeErrorCode, type ErrorInfo } from "@workloom/contracts";

const statuses = {
  [RUNTIME_ERROR_CODES.CitationInvalid]: 409,
  [RUNTIME_ERROR_CODES.OutcomeUnknown]: 409,
  [RUNTIME_ERROR_CODES.QueueConflict]: 409,
  [RUNTIME_ERROR_CODES.SteerUnavailable]: 409,
  [RUNTIME_ERROR_CODES.PolicyNotAllowed]: 409,
  [RUNTIME_ERROR_CODES.RequestExpired]: 409,
  [RUNTIME_ERROR_CODES.RequestNotFound]: 404,
  [RUNTIME_ERROR_CODES.InvalidResponse]: 409,
  [RUNTIME_ERROR_CODES.ResponseRejected]: 409,
  [RUNTIME_ERROR_CODES.PendingRequestBlocksAction]: 409,
  [RUNTIME_ERROR_CODES.ProjectArchived]: 409,
  [RUNTIME_ERROR_CODES.ProjectDirectoryExists]: 409,
  [RUNTIME_ERROR_CODES.InvalidWorkspacePath]: 400,
  [RUNTIME_ERROR_CODES.BranchNotFound]: 404,
  [RUNTIME_ERROR_CODES.NotGitRepository]: 409,
  [RUNTIME_ERROR_CODES.BranchOccupied]: 409,
  [RUNTIME_ERROR_CODES.DirtyWorkingTree]: 409,
  [RUNTIME_ERROR_CODES.InvalidBranch]: 400,
  [RUNTIME_ERROR_CODES.WorkspaceBusy]: 409,
  [RUNTIME_ERROR_CODES.ThreadBusyCannotArchive]: 409,
  [RUNTIME_ERROR_CODES.ThreadArchived]: 409,
  [RUNTIME_ERROR_CODES.ThreadReadOnly]: 409,
  [RUNTIME_ERROR_CODES.ProjectNotFound]: 404,
  [RUNTIME_ERROR_CODES.ThreadAlreadyExists]: 409,
  [RUNTIME_ERROR_CODES.ThreadNotFound]: 404,
  [RUNTIME_ERROR_CODES.ThreadLifecycleConflict]: 409,
  [RUNTIME_ERROR_CODES.ThreadBusyCannotSettle]: 409,
  [RUNTIME_ERROR_CODES.RunNotFound]: 404,
  [RUNTIME_ERROR_CODES.ProjectAlreadyRegistered]: 409,
  [RUNTIME_ERROR_CODES.WorktreeSlotAlreadyRegistered]: 409,
  [RUNTIME_ERROR_CODES.WorktreeUnavailable]: 409,
  [RUNTIME_ERROR_CODES.ThreadBindingChanged]: 409,
  [RUNTIME_ERROR_CODES.ModelUnavailable]: 409,
  [RUNTIME_ERROR_CODES.RunNotCancellable]: 409,
  [RUNTIME_ERROR_CODES.CancelRejected]: 409,
  [RUNTIME_ERROR_CODES.CancelUnconfirmed]: 409,
} as const satisfies Record<RuntimeErrorCode, 400 | 404 | 409>;

export class RuntimeError extends Error {
  readonly code: RuntimeErrorCode;
  readonly status: 400 | 404 | 409;

  readonly referenceId: string | undefined;
  readonly params: Readonly<Record<string, string | number>> | undefined;

  constructor(code: RuntimeErrorCode, referenceId?: string, params?: Readonly<Record<string, string | number>>) {
    super(code);
    this.code = code;
    this.status = statuses[code];
    this.referenceId = referenceId;
    this.params = params;
  }
}

export const RUN_EXECUTOR_ERROR_CODES = {
  ProviderNotFound: "Runtime:ProviderNotFound",
  SessionBusy: "Runtime:SessionBusy",
  AttemptNotActive: "Runtime:AttemptNotActive",
  ControlRejected: "Runtime:ControlRejected",
  DispatchFailed: "Runtime:DispatchFailed",
  OutcomeUnknown: "Runtime:OutcomeUnknown",
} as const;
export type RunExecutorErrorBaseCode =
  typeof RUN_EXECUTOR_ERROR_CODES[keyof typeof RUN_EXECUTOR_ERROR_CODES];
export type RunExecutorErrorCode =
  | RunExecutorErrorBaseCode
  | `${RunExecutorErrorBaseCode}:${string}`;

const baseCodes: ReadonlySet<string> = new Set(Object.values(RUN_EXECUTOR_ERROR_CODES));
export function isRunExecutorBaseCode(code: string): code is RunExecutorErrorBaseCode {
  return baseCodes.has(code);
}
export function isRunExecutorErrorCode(code: string): code is RunExecutorErrorCode {
  return Object.values(RUN_EXECUTOR_ERROR_CODES).some(base => code === base || code.startsWith(base + ":"));
}

export class RunExecutorError extends Error {
  readonly code: RunExecutorErrorCode;

  readonly baseCode: RunExecutorErrorBaseCode;
  readonly detailCode?: ProviderSessionErrorCode;
  readonly params: ErrorInfo["params"];

  constructor(input: {
    readonly code: RunExecutorErrorCode;
    readonly message: string;
    readonly cause?: unknown;
    readonly params?: ErrorInfo["params"];
  }) {
    super(input.message, input.cause !== undefined ? { cause: input.cause } : undefined);
    this.name = "RunExecutorError";
    this.params = input.params;
    this.code = input.code;
    const base = Object.values(RUN_EXECUTOR_ERROR_CODES).find(base => input.code === base || input.code.startsWith(base + ":"))!;
    this.baseCode = base;
    if (input.code !== base) this.detailCode = input.code.slice(base.length + 1);
  }
}
