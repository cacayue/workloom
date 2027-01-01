import { isAccessDenied } from "@/api/member-access";
import { rpcFailureSchema, providerExecutionReasonSchema, RUNTIME_ERROR_CODES, type ErrorInfo, type RuntimeErrorCode } from "@workloom/contracts";
import type { TFunction } from "i18next";
import { ApiClientError } from "@/api/orpc-client";

export type ThreadFailureKind =
  | "queueActionFailed"
  | "resumeRejected"
  | "resumeUnconfirmed"
  | "respondUnconfirmed"
  | "bindContext"
  | "retryRejected"
  | "retryConflict"
  | "retryCrewUnknown"
  | "sendCommandConflict"
  | "sendRejected"
  | "sendUnconfirmed"
  | "stopUnconfirmed"
  | "stopRejected"
  | "promoteReceiptMismatch"
  | "promoteCommandConflict"
  | "promoteRejected"
  | "promoteUnconfirmed";

export interface ThreadFailure {
  kind: ThreadFailureKind;
  commandId?: string;
  code?: string;
  params?: Readonly<Record<string, string | number>>;
}

const codeKeys = {
  "Runtime:ExecutionFailed": "codeExecutionFailed",
  "Server:InternalError": "codeServerInternal",
  "Http:InvalidInput": "codeHttpInvalidInput",
  "Http:ForbiddenCrossSite": "codeHttpForbiddenCrossSite",
  "Client:NetworkError": "codeClientNetwork",
  "Client:InvalidResponse": "codeClientInvalidResponse",
  "Client:HttpError": "codeClientHttp",
  [RUNTIME_ERROR_CODES.CitationInvalid]: "codeCitationInvalid",
  [RUNTIME_ERROR_CODES.OutcomeUnknown]: "codeOutcomeUnknown",
  [RUNTIME_ERROR_CODES.QueueConflict]: "codeQueueConflict",
  [RUNTIME_ERROR_CODES.SteerUnavailable]: "codeSteerUnavailable",
  [RUNTIME_ERROR_CODES.PolicyNotAllowed]: "codePolicyNotAllowed",
  [RUNTIME_ERROR_CODES.RequestExpired]: "codeRequestNotFound",
  [RUNTIME_ERROR_CODES.RequestNotFound]: "codeRequestNotFound",
  [RUNTIME_ERROR_CODES.InvalidResponse]: "codeRuntimeInvalidResponse",
  [RUNTIME_ERROR_CODES.ResponseRejected]: "codeResponseRejected",
  [RUNTIME_ERROR_CODES.PendingRequestBlocksAction]: "codePendingRequestBlocks",
  [RUNTIME_ERROR_CODES.ProjectArchived]: "codeProjectArchived",
  [RUNTIME_ERROR_CODES.ProjectDirectoryExists]: "codeProjectDirectoryExists",
  [RUNTIME_ERROR_CODES.InvalidWorkspacePath]: "codeInvalidWorkspacePath",
  [RUNTIME_ERROR_CODES.BranchNotFound]: "codeBranchNotFound",
  [RUNTIME_ERROR_CODES.NotGitRepository]: "codeNotGitRepository",
  [RUNTIME_ERROR_CODES.BranchOccupied]: "codeBranchOccupied",
  [RUNTIME_ERROR_CODES.DirtyWorkingTree]: "codeDirtyWorkingTree",
  [RUNTIME_ERROR_CODES.InvalidBranch]: "codeInvalidBranch",
  [RUNTIME_ERROR_CODES.WorkspaceBusy]: "codeWorkspaceBusy",
  [RUNTIME_ERROR_CODES.ThreadBusyCannotArchive]: "codeThreadBusyCannotArchive",
  [RUNTIME_ERROR_CODES.ThreadArchived]: "codeThreadArchived",
  [RUNTIME_ERROR_CODES.ThreadReadOnly]: "codeThreadReadOnly",
  [RUNTIME_ERROR_CODES.ProjectNotFound]: "codeProjectNotFound",
  [RUNTIME_ERROR_CODES.ThreadAlreadyExists]: "codeThreadAlreadyExists",
  [RUNTIME_ERROR_CODES.ThreadNotFound]: "codeThreadNotFound",
  [RUNTIME_ERROR_CODES.ThreadLifecycleConflict]: "codeClientHttp",
  [RUNTIME_ERROR_CODES.ThreadBusyCannotSettle]: "codeThreadBusyCannotSettle",
  [RUNTIME_ERROR_CODES.RunNotFound]: "codeRunNotFound",
  [RUNTIME_ERROR_CODES.ProjectAlreadyRegistered]: "codeProjectAlreadyRegistered",
  [RUNTIME_ERROR_CODES.WorktreeSlotAlreadyRegistered]: "codeWorktreeAlreadyRegistered",
  [RUNTIME_ERROR_CODES.WorktreeUnavailable]: "codeWorktreeUnavailable",
  [RUNTIME_ERROR_CODES.ThreadBindingChanged]: "codeThreadBindingChanged",
  [RUNTIME_ERROR_CODES.ModelUnavailable]: "codeModelUnavailable",
  [RUNTIME_ERROR_CODES.RunNotCancellable]: "codeRunNotCancellable",
  [RUNTIME_ERROR_CODES.CancelRejected]: "codeCancelRejected",
  [RUNTIME_ERROR_CODES.CancelUnconfirmed]: "codeCancelUnconfirmed",
} as const satisfies Record<RuntimeErrorCode | `Client:${string}` | `Http:${string}` | "Server:InternalError" | "Runtime:ExecutionFailed", string>;

function policyChangeKey(reason: unknown) {
  switch (reason) {
    case "cwd_changed": return "codePolicyDirectoryChanged" as const;
    case "runtime_mode_changed": return "codePolicyRuntimeModeChanged" as const;
    case "interaction_mode_changed": return "codePolicyInteractionModeChanged" as const;
    case "policy_changed": return "codePolicyChanged" as const;
    default: return undefined;
  }
}

function resolveErrorCodeKey(
  code: string,
  params?: Readonly<Record<string, string | number>>,
) {
  if (code === RUNTIME_ERROR_CODES.PolicyNotAllowed) return policyChangeKey(params?.reason) ?? codeKeys[code];
  if (code === RUNTIME_ERROR_CODES.WorktreeUnavailable) {
    switch (params?.reason) {
      case "directory": return "codeDirectoryInaccessible" as const;
      case "pathChanged": return "codeProjectPathChanged" as const;
      case "repositoryMismatch": return "codeRepositoryMismatch" as const;
      case "unverifiedRepository": return "codeUnverifiedRepository" as const;
    }
  }
  if (code === RUNTIME_ERROR_CODES.ModelUnavailable && params?.reason === "unauthenticated") return "codeProviderLoginRequired" as const;
  return Object.hasOwn(codeKeys, code) ? codeKeys[code as keyof typeof codeKeys] : undefined;
}

export function formatKnownErrorCode({ code, params }: Pick<ErrorInfo, "code" | "params">, t: TFunction<"errors">): string | null {
  const rpc = dispatchRpc(code, params);
  if (rpc) return t(rpc.rpcReason === "request_rejected" ? "codeRpcRejected" : "codeRpcTemporary");
  const key = code && resolveErrorCodeKey(code, params);
  return key ? t(key) : null;
}

export function formatPreflightError(error: ErrorInfo, t: TFunction<"errors">): string | null {
  if (error.code === RUNTIME_ERROR_CODES.OutcomeUnknown) return null;
  return formatKnownErrorCode(error, t);
}

export function formatApiFailure(error: Error, t: TFunction<"errors">): string {
  if (!(error instanceof ApiClientError)) return t("codeExecutionFailed");
  return formatKnownErrorCode(error.errorInfo, t) ?? t("codeClientHttp");
}

const rejectionCodes = new Set<string>([
  ...Object.values(RUNTIME_ERROR_CODES), "Http:InvalidInput", "Http:ForbiddenCrossSite",
  "Preset:NotFound", "Preset:Forbidden", "Crew:NotFound", "Crew:Forbidden", "Crew:InvalidMembers", "Runtime:TargetBlocked",
  "Crew:ForbiddenPresetScope", "Delegation:NotFound", "invalid_arguments", "scope_not_enforceable",
  "Board:already_confirmed", "Board:revision_conflict", "Board:request_key_conflict",
  "Board:caller_not_authorized", "Board:not_found", "Board:invalid_arguments",
]);
rejectionCodes.delete(RUNTIME_ERROR_CODES.OutcomeUnknown);
rejectionCodes.delete(RUNTIME_ERROR_CODES.CancelUnconfirmed);

export function isRejectionCode(code: unknown) {
  return typeof code === "string" && rejectionCodes.has(code);
}

export function isSendRejected(error: unknown) {
  return error instanceof ApiClientError && error.status !== undefined && [400, 403, 404, 409].includes(error.status)
    && isRejectionCode(error.errorInfo.code);
}

// A scoped detail can be missing even when the thread itself remains readable.
export function isDetailUnavailable(error: unknown) {
  return isAccessDenied(error) || (error instanceof ApiClientError && error.status === 404);
}

export function isThreadRevoked(error: unknown) {
  return isAccessDenied(error) || isThreadNotFound(error);
}

export function isThreadNotFound(error: unknown) {
  return error instanceof ApiClientError && error.status === 404 && error.errorInfo.code === RUNTIME_ERROR_CODES.ThreadNotFound;
}

const executorReasons = new Set([
  "Runtime:ProviderNotFound", "Runtime:SessionBusy", "Runtime:AttemptNotActive",
  "Runtime:ControlRejected", "Runtime:DispatchFailed", "Runtime:OutcomeUnknown",
]);

export function dispatchRpc(code: string | undefined, params: ErrorInfo["params"]) {
  if (code === "Runtime:DispatchFailed" || code?.startsWith("Runtime:DispatchFailed:") ||
      (code === "Runtime:ExecutionFailed" && params?.reasonCode === "Runtime:DispatchFailed"))
    return rpcFailureSchema.safeParse(params).data;
}

export function failureFacts({ code: rawCode, params }: Pick<ErrorInfo, "code" | "params">) {
  const safe: Record<string, string | number> = { ...dispatchRpc(rawCode, params) };
  // Driver suffixes are open strings. Keep only the stable executor family.
  const code = rawCode && (Array.from(executorReasons).find(base => rawCode.startsWith(base + ":")) ?? rawCode);
  const reason = params?.reason;
  if (code === RUNTIME_ERROR_CODES.ModelUnavailable || code === RUNTIME_ERROR_CODES.PolicyNotAllowed ||
      code === "Runtime:ExecutionFailed" || code === "Runtime:DispatchFailed") {
    const known = providerExecutionReasonSchema.safeParse(reason).data;
    if (known) safe.reason = known;
  }
  if (code === RUNTIME_ERROR_CODES.WorktreeUnavailable && typeof reason === "string" &&
      ["directory", "pathChanged", "repositoryMismatch", "unverifiedRepository"].includes(reason)) safe.reason = reason;
  if (code === RUNTIME_ERROR_CODES.PolicyNotAllowed && typeof reason === "string" && policyChangeKey(reason)) safe.reason = reason;
  const reasonCode = params?.reasonCode;
  if (typeof reasonCode === "string" && (
    (code === "Runtime:ExecutionFailed" && executorReasons.has(reasonCode)) ||
    (code === "Runtime:DispatchFailed" && Object.hasOwn(codeKeys, reasonCode))
  )) safe.reasonCode = reasonCode;
  return {
    ...(code && (Object.hasOwn(codeKeys, code) || rejectionCodes.has(code) || executorReasons.has(code) || code === "Provider:Unavailable") && { code }),
    ...(Object.keys(safe).length && { params: safe }),
  };
}

export function toThreadFailure(kind: ThreadFailureKind, error: unknown): ThreadFailure {
  if (!(error instanceof ApiClientError)) return { kind };
  const facts = failureFacts(error.errorInfo);
  const { params } = error.errorInfo;
  // Reference identity is for the original composer only, never a diagnostic parameter.
  if (facts.code === RUNTIME_ERROR_CODES.ThreadNotFound && typeof params?.referenceId === "string") {
    return { kind, ...facts, params: { referenceId: params.referenceId } };
  }
  if (facts.code === RUNTIME_ERROR_CODES.ModelUnavailable && params?.inspection === "unavailable") {
    return { kind, ...facts, params: { ...facts.params, inspection: "unavailable" } };
  }
  return { kind, ...facts };
}

export function formatThreadFailure({ kind, code, params }: ThreadFailure, t: TFunction<"errors">): string {
  if (kind === "stopRejected") {
    const reason = code && resolveErrorCodeKey(code, params);
    return reason ? t(reason) : t("codeClientHttp");
  }
  const action = t(kind);
  if (!code) return action;
  const reason = resolveErrorCodeKey(code, params);
  return reason ? `${action} · ${t(reason)}` : action;
}


export function isWorkspaceUnavailable(error: unknown) {
  return error instanceof ApiClientError && error.errorInfo.code === RUNTIME_ERROR_CODES.WorktreeUnavailable;
}
