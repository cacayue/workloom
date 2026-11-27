import type { ProviderDriverKind, ProviderInstanceId } from "@workloom/contracts";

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

export class ProviderSessionError extends Error {
  readonly code: string;

  readonly interruptRejected?: true;
  readonly dispatchDecision?: "notSent" | "rejected";

  constructor(input: {
    readonly code: string;
    readonly message: string;
    readonly cause?: unknown;
    readonly interruptRejected?: true;
    readonly dispatchDecision?: "notSent" | "rejected";
  }) {
    super(input.message, { cause: input.cause });
    this.name = "ProviderSessionError";
    this.code = input.code;
    if (input.interruptRejected) this.interruptRejected = true;
    if (input.dispatchDecision) this.dispatchDecision = input.dispatchDecision;
  }
}