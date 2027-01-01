import { isAccessDenied } from "@/api/member-access";
import { RUNTIME_ERROR_CODES, type ErrorInfo, type RuntimeErrorCode } from "@workloom/contracts";
import type { TFunction } from "i18next";
import { ApiClientError } from "@/api/orpc-client";

export type ThreadFailureKind =
  | "queueActionFailed"
  | "resumeUnconfirmed"
  | "respondUnconfirmed"
  | "bindContext"
  | "retryCrewUnknown"
  | "sendCommandConflict"
  | "sendRejected"
  | "sendUnconfirmed"
  | "stopUnconfirmed"
  | "promoteReceiptMismatch"
  | "promoteCommandConflict"
  | "promoteRejected"
  | "promoteUnconfirmed";

export interface ThreadFailure {
  kind: ThreadFailureKind;
  commandId?: string;
  code?: string;
  detail?: string;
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

function resolveErrorCodeKey(
  code: string,
  params?: Readonly<Record<string, string | number>>,
) {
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

export function formatPreflightError({ code, message, params }: ErrorInfo, t: TFunction<"errors">): string | null {
  if (code === RUNTIME_ERROR_CODES.OutcomeUnknown) return null;
  const key = code && resolveErrorCodeKey(code, params);
  if (key) return t(key, { replace: params });
  const detail = message.trim();
  return detail && detail !== code ? detail : null;
}

export function formatApiFailure(error: Error, t: TFunction<"errors">): string {
  if (!(error instanceof ApiClientError)) return error.message;
  const { code, message, params } = error.errorInfo;
  if (!code) return message;
  if (code === RUNTIME_ERROR_CODES.WorkspaceBusy) {
    if (typeof params?.referenceId === "string" && params.referenceId.trim()) {
      return params.referenceId.trim();
    }
  }
  const key = resolveErrorCodeKey(code, params);
  const reason = key ? t(key, { replace: params }) : message;
  if (code === RUNTIME_ERROR_CODES.WorktreeUnavailable) return reason;
  return `${reason} (${code})`;
}

export function isSendRejected(error: unknown) {
  return error instanceof ApiClientError && error.status !== undefined && error.status >= 400 && error.status < 500
    && error.status !== 408 && error.errorInfo.code !== RUNTIME_ERROR_CODES.OutcomeUnknown;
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

export function toThreadFailure(kind: ThreadFailureKind, error: unknown): ThreadFailure {
  if (!(error instanceof ApiClientError)) return { kind, ...(error instanceof Error && { detail: error.message }) };
  const { code, message } = error.errorInfo;
  return {
    kind,
    ...(error.errorInfo.params && { params: error.errorInfo.params }),
    ...(code && { code }),
    ...(message && { detail: message }),
  };
}

export function formatThreadFailure({ kind, code, detail, params }: ThreadFailure, t: TFunction<"errors">): string {
  const action = t(kind);
  if (!code) return detail ?? action;
  const reason = resolveErrorCodeKey(code, params);
  const translated = reason ? t(reason, { replace: params }) : detail;
  return translated ? t("withCodeReason", { action, code, reason: translated }) : t("withCode", { action, code });
}


export function isWorkspaceUnavailable(error: unknown) {
  return error instanceof ApiClientError && error.errorInfo.code === RUNTIME_ERROR_CODES.WorktreeUnavailable;
}
