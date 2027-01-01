import { z } from "zod";
import type { DeepReadonly } from "./primitives.ts";

export const RUNTIME_ERROR_CODES = {
  CitationInvalid: "Runtime:CitationInvalid",
  QueueConflict: "Runtime:QueueConflict",
  OutcomeUnknown: "Runtime:OutcomeUnknown",
  SteerUnavailable: "Runtime:SteerUnavailable",
  PolicyNotAllowed: "Runtime:PolicyNotAllowed",
  RequestExpired: "Runtime:RequestExpired",
  RequestNotFound: "Runtime:RequestNotFound",
  InvalidResponse: "Runtime:InvalidResponse",
  ResponseRejected: "Runtime:ResponseRejected",
  PendingRequestBlocksAction: "Runtime:PendingRequestBlocksAction",
  ProjectArchived: "Project:Archived",
  ProjectDirectoryExists: "Project:DirectoryExists",
  InvalidWorkspacePath: "Workspace:InvalidPath",
  BranchNotFound: "Git:BranchNotFound",
  NotGitRepository: "Workspace:NotGitRepository",
  BranchOccupied: "Git:BranchOccupied",
  DirtyWorkingTree: "Git:DirtyWorkingTree",
  InvalidBranch: "Git:InvalidBranch",
  WorkspaceBusy: "Workspace:Busy",
  ThreadBusyCannotArchive: "Thread:BusyCannotArchive",
  ThreadArchived: "Thread:Archived",
  ThreadReadOnly: "Thread:ReadOnly",
  ProjectNotFound: "Project:NotFound",
  ThreadAlreadyExists: "Thread:AlreadyExists",
  ThreadNotFound: "Thread:NotFound",
  ThreadLifecycleConflict: "Thread:LifecycleConflict",
  ThreadBusyCannotSettle: "Thread:BusyCannotSettle",
  RunNotFound: "Run:NotFound",
  ProjectAlreadyRegistered: "Project:AlreadyRegistered",
  WorktreeSlotAlreadyRegistered: "WorktreeSlot:AlreadyRegistered",
  WorktreeUnavailable: "Runtime:WorktreeUnavailable",
  ThreadBindingChanged: "Runtime:ThreadBindingChanged",
  ModelUnavailable: "Runtime:ModelUnavailable",
  RunNotCancellable: "Runtime:RunNotCancellable",
  CancelRejected: "Runtime:CancelRejected",
  CancelUnconfirmed: "Runtime:CancelUnconfirmed",
} as const;
export type RuntimeErrorCode = typeof RUNTIME_ERROR_CODES[keyof typeof RUNTIME_ERROR_CODES];

// Values used in ErrorInfo.params.reason for instance, model and policy checks.
export const providerExecutionReasonSchema = z.enum([
  "disabled", "not_installed", "instance_not_found", "instance_changed",
  "unauthenticated", "probe_timeout", "probe_interrupted", "probe_failed", "capabilities_unavailable", "unavailable",
  "no_models", "model_not_found", "invalid_model_options",
  "unsupported_interaction_mode", "unsupported_runtime_mode", "runtime_mode_exceeds_ceiling", "scope_not_enforceable",
]);
export type ProviderExecutionReason = z.infer<typeof providerExecutionReasonSchema>;

// Only protocol facts are safe for run diagnostics. Never forward RPC text or data.
export const rpcFailureSchema = z.object({
  rpcMethod: z.enum(["initialize", "thread/start", "thread/resume", "thread/fork", "turn/start", "turn/steer", "turn/interrupt", "other"]),
  rpcCode: z.number().int(),
  rpcReason: z.enum(["overloaded", "server_shutting_down", "workspace_changing", "thread_closing", "request_rejected"]),
});
export type RpcFailure = z.infer<typeof rpcFailureSchema>;

export const errorInfoSchema = z.object({
  // A stable, namespaced code when the failure has a known classification.
  code: z.string().exactOptional(),
  params: z.record(z.string(), z.union([z.string(), z.number()])).exactOptional(),
  message: z.string(),
});

export const errorEnvelopeSchema = z.object({ error: errorInfoSchema });

export type ErrorInfo = DeepReadonly<z.infer<typeof errorInfoSchema>>;
export type ErrorEnvelope = DeepReadonly<z.infer<typeof errorEnvelopeSchema>>;
