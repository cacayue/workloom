import type { RpcFailure, ProviderDriverKind, ProviderInstanceId } from "@workloom/contracts";

export class ProviderDriverError extends Error {
  readonly driver: ProviderDriverKind;
  readonly instanceId: ProviderInstanceId;
  readonly detail: string;

  constructor(input: {
    readonly driver: ProviderDriverKind;
    readonly instanceId: ProviderInstanceId;
    readonly detail: string;
    readonly cause?: unknown;
  }) {
    super(
      `Provider driver '${input.driver}' failed to create instance '${input.instanceId}': ${input.detail}`,
      input.cause !== undefined ? { cause: input.cause } : undefined,
    );
    this.name = "ProviderDriverError";
    this.driver = input.driver;
    this.instanceId = input.instanceId;
    this.detail = input.detail;
  }
}

export class ProviderCredentialError extends Error {
  readonly operation: "get" | "set" | "remove";

  constructor(input: {
    readonly operation: "get" | "set" | "remove";
    readonly cause?: unknown;
  }) {
    super(
      `Could not ${input.operation} stored provider credentials.`,
      input.cause !== undefined ? { cause: input.cause } : undefined,
    );
    this.name = "ProviderCredentialError";
    this.operation = input.operation;
  }
}

export const SESSION_ERROR_CODES = {
  SessionManagerClosed: "SESSION_MANAGER_CLOSED",
  SessionBusy: "SESSION_BUSY",
  SessionNotFound: "SESSION_NOT_FOUND",
  SessionOwnerMismatch: "SESSION_OWNER_MISMATCH",
  SessionSubscriptionUnavailable: "SESSION_SUBSCRIPTION_UNAVAILABLE",
  SessionEventMismatch: "SESSION_EVENT_MISMATCH",
  SelectionChangeNotSupported: "SELECTION_CHANGE_NOT_SUPPORTED",
  ModelChangeUnsupported: "MODEL_CHANGE_UNSUPPORTED",
  InstanceMismatch: "INSTANCE_MISMATCH",
  ThreadMismatch: "THREAD_MISMATCH",
} as const;
export type SessionErrorCode = typeof SESSION_ERROR_CODES[keyof typeof SESSION_ERROR_CODES];
export type DriverSessionErrorCode = `${string}.${string}`;
export type KnownProviderSessionErrorCode = SessionErrorCode | DriverSessionErrorCode;
export type ProviderSessionErrorCode = KnownProviderSessionErrorCode | (string & {});

export class ProviderSessionError extends Error {
  readonly code: ProviderSessionErrorCode;

  readonly rpcFailure?: RpcFailure;
  readonly requestGone?: true;
  readonly interruptRejected?: true;
  readonly dispatchDecision?: "notSent" | "rejected";

  constructor(input: {
    readonly code: ProviderSessionErrorCode;
    readonly message: string;
    readonly cause?: unknown;
    readonly rpcFailure?: RpcFailure;
    readonly requestGone?: true;
    readonly interruptRejected?: true;
    readonly dispatchDecision?: "notSent" | "rejected";
  }) {
    super(input.message, { cause: input.cause });
    this.name = "ProviderSessionError";
    this.code = input.code;
    if (input.rpcFailure) this.rpcFailure = input.rpcFailure;
    if (input.requestGone) this.requestGone = true;
    if (input.interruptRejected) this.interruptRejected = true;
    if (input.dispatchDecision) this.dispatchDecision = input.dispatchDecision;
  }
}