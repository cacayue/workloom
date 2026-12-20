import { z } from "zod";
import type { DeepReadonly } from "./primitives.ts";

export const RUNTIME_ERROR_CODES = {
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

export const POLICY_NOT_ALLOWED_REASONS = {
  DeliverableResponsibilityStale: "deliverable_responsibility_stale",
} as const;
export type PolicyNotAllowedReason =
  typeof POLICY_NOT_ALLOWED_REASONS[keyof typeof POLICY_NOT_ALLOWED_REASONS];

export const errorInfoSchema = z.object({
  // A stable, namespaced code when the failure has a known classification.
  code: z.string().exactOptional(),
  params: z.record(z.string(), z.union([z.string(), z.number()])).exactOptional(),
  message: z.string(),
});

export const errorEnvelopeSchema = z.object({ error: errorInfoSchema });

export type ErrorInfo = DeepReadonly<z.infer<typeof errorInfoSchema>>;
export type ErrorEnvelope = DeepReadonly<z.infer<typeof errorEnvelopeSchema>>;
