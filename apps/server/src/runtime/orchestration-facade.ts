import { recoveryKeyId } from "../shared/recovery-command.ts";
import { posix } from "node:path";
import { openWorkspaceFile } from "./workspace-file-guard.ts";
import { readCheckpointFile } from "./git-diff-summary.ts";
import { isMcpReachable } from "../shared/mcp-reachability.ts";
import type { workspaceGit } from "./workspace-git.ts";
import { withChildRequests } from "./child-decisions.ts";
import type { RunExecutorShape } from "./run-executor.ts";
import { createHash, randomUUID } from "node:crypto";
import { Effect } from "effect";
import {
  memberAccessResponseSchema,
  memberDetailResponseSchema,
  memberDirectoryQuerySchema,
  memberDirectoryResponseSchema,
  type AcceptSendResult, type FollowUpBody, type MemberFollowUpPolicy, type MemberFollowUpPolicyRequest, type MemberFollowUpReceipt, type ThreadSegment, type ThreadSegmentQuery,
  type CancelDelegationResult,
  type CancelRunResult,
  type DelegationDeliverable,
  type DelegationListResponse,
  type DelegationResultDispositionRecord,
  type DelegationResultView,
  type DelegationTarget,
  type FirstExecutionContext,
  type InterruptDelegationBody,
  type InterruptDelegationResult,
  type MemberAccessResponse,
  type MemberDetailResponse,
  type MemberDirectoryQuery,
  type MemberDirectoryResponse,
  type MemberReuseEligibility,
  type ModelSelection,
  type OrchestrationErrorCode,
  type PresetRepairPath,
  type ProviderCapabilities,
  type RecordDelegationDispositionBody,
  type RefVerification,
  type RegisterDelegationDeliverablesBody,
  type RegisterDelegationDeliverablesResult,
  type RunDiffSummary,
  type SkillVerification,
  type TargetResolutionIssue,
  type TargetResolutionIssueCode,
  type TargetResolutionOverride,
} from "@workloom/contracts";
import type { ProviderRegistry } from "../providers/provider-registry.ts";
import { matchesDelegation, projectDelegations, toDelegationSummary } from "../shared/delegation-projection.ts";
import type { DelegationFilters, DelegationRecord, DelegationStore } from "../shared/ports/delegations.ts";
import type { ThreadReadStore } from "../shared/ports/runtime-stores.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import type { createDelegationKernel } from "./delegation-kernel.ts";
import type { TargetResolutionDeps } from "./target-resolution.ts";
import {
  evaluateMemberReuse,
  isChildThreadAuthorized,
  unauthorizedReuseEligibility,
  withoutRestrictedCorrections,
  type MemberDetailSourceResult,
  type MemberDirectorySourceResult,
} from "./member-reuse.ts";
import type { SegmentReadOptions } from "./thread-segment.ts";
import { runSelection } from "./spawn-selection.ts";
import { delegationModes } from "@workloom/contracts";
import { runtimeCeiling } from "../shared/runtime-mode-limits.ts";
import { getProviderSnapshotUnavailableReason } from "@workloom/contracts";

export type OrchestrationFacadeErrorCode =
  | OrchestrationErrorCode
  | "caller_not_authorized"
  | "not_found"
  | "invalid_arguments"
  | "request_key_conflict"
  | "skill_missing"
  | "skill_unreadable"
  | "preset_missing"
  | "preset_forbidden";

interface OrchestrationDiagnosticIssue {
  readonly code: OrchestrationFacadeErrorCode;
  readonly sourceCode: TargetResolutionIssueCode;
  readonly item: string;
  readonly cwd: string;
  readonly message: string;
  readonly repairAction: string;
  readonly repairPath?: PresetRepairPath;
}

export interface OrchestrationFacadeDiagnostics {
  readonly cwd: string;
  readonly issues: readonly OrchestrationDiagnosticIssue[];
  readonly resolvedSelection?: ModelSelection;
  readonly resolvedPolicy?: {
    readonly cwd: string;
    readonly runtimeMode: FirstExecutionContext["policy"]["runtimeMode"];
    readonly interactionMode: FirstExecutionContext["policy"]["interactionMode"];
    readonly maxRuntimeMode?: FirstExecutionContext["policy"]["maxRuntimeMode"];
  };
  readonly skills?: readonly SkillVerification[];
  readonly refs?: readonly RefVerification[];
  readonly canAgentReselect: boolean;
}

export class OrchestrationFacadeError extends Error {
  readonly code: OrchestrationFacadeErrorCode;
  readonly diagnostics: OrchestrationFacadeDiagnostics | undefined;

  constructor(
    code: OrchestrationFacadeErrorCode,
    message?: string,
    diagnostics?: OrchestrationFacadeDiagnostics,
  ) {
    super(message ?? code);
    this.name = "OrchestrationFacadeError";
    this.code = code;
    this.diagnostics = diagnostics;
  }
}

function reject(code: OrchestrationFacadeErrorCode, message?: string): never {
  throw new OrchestrationFacadeError(code, message);
}

function mapResolutionIssueCode(code: TargetResolutionIssueCode): OrchestrationFacadeErrorCode {
  switch (code) {
    case "option_unavailable":
      return "model_unavailable";
    case "ref_unreadable":
      return "artifact_unreadable";
    case "invalid_cwd":
      return "scope_not_enforceable";
    case "driver_not_registered":
    case "mcp_unavailable":
    case "model_unavailable":
    case "scope_not_enforceable":
    case "skill_missing":
    case "skill_unreadable":
    case "preset_missing":
    case "preset_forbidden":
      return code;
  }
}

function buildTargetDiagnostics(
  resolution: {
    readonly cwd?: string | undefined;
    readonly issues: readonly TargetResolutionIssue[];
    readonly resolvedSelection?: ModelSelection | undefined;
    readonly resolvedPolicy?: OrchestrationFacadeDiagnostics["resolvedPolicy"] | undefined;
    readonly skills?: readonly SkillVerification[] | undefined;
    readonly refs?: readonly RefVerification[] | undefined;
    readonly canAgentReselect: boolean;
  },
  fallbackCwd: string,
): OrchestrationFacadeDiagnostics {
  const effectiveCwd = resolution.cwd || fallbackCwd;
  const issues: OrchestrationDiagnosticIssue[] = resolution.issues.length > 0
    ? resolution.issues.map(issue => ({
      code: mapResolutionIssueCode(issue.code),
      sourceCode: issue.code,
      item: issue.item,
      cwd: issue.cwd || effectiveCwd,
      message: issue.message,
      repairAction: issue.repairAction,
      ...(issue.repairPath && { repairPath: issue.repairPath }),
    }))
    : [{
      code: "scope_not_enforceable",
      sourceCode: "scope_not_enforceable",
      item: effectiveCwd || "(target)",
      cwd: effectiveCwd,
      message: `Target resolution failed in '${effectiveCwd}'`,
      repairAction: "Verify provider, model, runtime mode, skills, and workspace references",
    }];
  return {
    cwd: effectiveCwd,
    issues,
    ...(resolution.resolvedSelection && { resolvedSelection: resolution.resolvedSelection }),
    ...(resolution.resolvedPolicy && { resolvedPolicy: resolution.resolvedPolicy }),
    ...(resolution.skills?.length && { skills: resolution.skills }),
    ...(resolution.refs?.length && { refs: resolution.refs }),
    canAgentReselect: resolution.canAgentReselect,
  };
}

function formatTargetDiagnosticMessage(diagnostics: OrchestrationFacadeDiagnostics): string {
  const details = diagnostics.issues
    .map(issue => `${issue.message} [item=${issue.item}, cwd=${issue.cwd}; repair: ${issue.repairAction}]`)
    .join("; ");
  return diagnostics.canAgentReselect
    ? details + " Reuse the requestKey to record a new choice within the original authorization."
    : details;
}

export interface SpawnDelegationCaller {
  readonly parentThreadId: string;
  readonly parentRunId: string;
  readonly instanceId: string;
  readonly context: FirstExecutionContext;
  readonly recheck?: () => void;
}

export interface SpawnDelegationInput {
  readonly isolation?: "shared" | "worktree";
  readonly runtimeMode?: FirstExecutionContext["policy"]["runtimeMode"];
  readonly interactionMode?: FirstExecutionContext["policy"]["interactionMode"];
  readonly presetId?: string;
  readonly target?: DelegationTarget;
  readonly role?: string;
  readonly title?: string;
  readonly prompt: string;
  readonly refs?: readonly string[];
  readonly requestKey?: string;
}

export interface ReadDelegationKey {
  readonly delegationId?: string;
  readonly handle?: string;
  readonly boundRunId?: string;
}

export interface CancelDelegationKey {
  readonly delegationId?: string;
  readonly handle?: string;
}

interface ParentCaller {
  readonly parentThreadId: string;
  readonly parentRunId: string;
  readonly recheck: () => void;
}

interface MemberStorePort {
  readonly projectMembers?: (query: MemberDirectoryQuery, currentParentRunId?: string) => MemberDirectorySourceResult | null;
  readonly projectMemberAccess?: (query: MemberDirectoryQuery) => MemberDirectoryResponse | null;
  readonly projectMemberDetail?: (parentThreadId: string, childThreadId: string, currentParentRunId?: string) => MemberDetailSourceResult | null;
  readonly memberReuse?: (parentThreadId: string, childThreadId: string) => MemberReuseEligibility;
}

interface OrchestrationFacadeDeps {
  readonly isolate?: ReturnType<typeof workspaceGit>["isolateDelegation"];
  readonly decisions?: {
    readonly listPendingRequests: RunExecutorShape["listPendingRequests"];
    readonly respondToRuntimeRequest: (
      ...args: Parameters<RunExecutorShape["respondToRuntimeRequest"]>
    ) => Promise<unknown>;
  };
  readonly authorize?: (id: string) => Promise<void>;
  readonly isCurrent?: (id: string) => boolean;
  readonly isMemberReadCurrent?: (id: string) => boolean;
  readonly authorizeReferenceCutoff?: (targetThreadId: string, sourceThreadId: string) => { readonly maxEventRowId: number } | null;
  readonly previewFollowUp?: (childThreadId: string, body: MemberFollowUpPolicyRequest) => Promise<MemberFollowUpPolicy>;
  readonly readFollowUpReceipt?: (childThreadId: string, commandId: string) => MemberFollowUpReceipt | null;
  readonly send?: (body: FollowUpBody, caller: ParentCaller | undefined, checkAdmission: () => Promise<void>) => Promise<AcceptSendResult>;
  readonly recoveryCommandEpoch?: string;
  readonly interruptRun?: (childThreadId: string, runId: string) => Promise<CancelRunResult>;
  readonly isWriterBlockedForCwd?: (cwd: string) => boolean;
  readonly segment?: (query: ThreadSegmentQuery, options?: SegmentReadOptions) => Promise<ThreadSegment>;
  readonly store?: Pick<DelegationStore, "getById" | "recordRejection" | "claimInterrupt" | "recordInterruptReceipt" | "recordResultDisposition" | "listRegisteredDeliverables" | "registerDeliverables"> & MemberStorePort;
  readonly kernel: ReturnType<typeof createDelegationKernel>;
  readonly readStore?: Pick<ThreadReadStore, "snapshot" | "activeRun" | "runCheckout" | "records">;
  readonly routing?: (projectId?: string | null) => { mode: "prefer" | "only" | "free"; missing: number; presetIds: readonly string[] };
  readonly resolvePreset?: TargetResolutionDeps["resolvePreset"];
  readonly providers: Pick<typeof ProviderRegistry.Service, "resolveAdapter" | "resolveModel" | "listSnapshots">;
  readonly readBody: (row: DelegationRecord) => Promise<string | undefined>;
  readonly readTurnCheckpointSummary?: (row: DelegationRecord, cwd: string | undefined) => Promise<RunDiffSummary | null>;
  readonly workspaceReadonly?: (context: FirstExecutionContext) => boolean;
  readonly now: () => string;
}

const PR_URL_PATH_RE = /^\/[^/\s]+\/[^/\s]+\/(?:pull|merge_requests)\/\d+(?:\/.*)?$/i;

function normalizeDeliverableFilePath(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("\0") || /^[a-z][a-z\d+.-]*:/i.test(trimmed) || trimmed.startsWith("//") || trimmed.startsWith("/")) {
    return null;
  }
  const slashPath = trimmed.replaceAll("\\", "/");
  if (/^[a-z]:/i.test(slashPath)) return null;
  const normalized = posix.normalize(slashPath).replace(/^(?:\.\/)+/, "");
  if (!normalized || normalized === "." || normalized === ".." || normalized.startsWith("../")) return null;
  if (normalized.split("/").some(seg => !seg || seg === "." || seg === ".." || seg.toLowerCase() === ".git")) return null;
  return normalized;
}

function normalizePlainPrUrl(raw: string): string | null {
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || !parsed.host) return null;
    if (!PR_URL_PATH_RE.test(parsed.pathname)) return null;
    return trimmed;
  } catch {
    return null;
  }
}

function extractVerifiedTurnId(row: DelegationRecord): string | undefined {
  if (!row.resultRefJson || !row.boundRunId) return undefined;
  try {
    const parsed = JSON.parse(row.resultRefJson) as {
      delegationId?: unknown;
      boundRunId?: unknown;
      boundAttemptId?: unknown;
      turnId?: unknown;
    };
    if (
      parsed.delegationId === row.id &&
      parsed.boundRunId === row.boundRunId &&
      parsed.boundAttemptId === row.boundAttemptId &&
      typeof parsed.turnId === "string" &&
      parsed.turnId.length > 0
    ) {
      return parsed.turnId;
    }
  } catch {
    // Ignore malformed legacy ref payloads.
  }
  return undefined;
}

export function createOrchestrationFacade({ routing, decisions, isolate, authorize, isCurrent, isMemberReadCurrent, authorizeReferenceCutoff, send, previewFollowUp, readFollowUpReceipt, recoveryCommandEpoch, interruptRun, isWriterBlockedForCwd, segment, store, kernel, readStore, resolvePreset, providers, readBody, readTurnCheckpointSummary, workspaceReadonly, now }: OrchestrationFacadeDeps) {
  const admissions = new Map<string, Promise<void>>();
  const interrupts = new Map<string, Promise<InterruptDelegationResult>>();
  function callerSelection({ parentThreadId, parentRunId }: Pick<ParentCaller, "parentThreadId" | "parentRunId">, requestKey?: string) {
    const snapshot = readStore?.snapshot(parentThreadId);
    if (readStore && !snapshot?.runs.some(run => run.id === parentRunId)) reject("caller_not_authorized");
    return runSelection(snapshot, parentRunId, requestKey);
  }

  function checkout(childThreadId: string, boundRunId: string | null) {
    if (!boundRunId) return;
    return readStore?.runCheckout(childThreadId, boundRunId);
  }
  function resolveOwned(parentThreadId: string, key: { delegationId?: string; handle?: string }): DelegationRecord | null {
    if (key.delegationId) {
      const row = store?.getById(key.delegationId) ?? kernel.listByParent(parentThreadId).find(r => r.id === key.delegationId) ?? null;
      return row && row.parentThreadId === parentThreadId ? row : null;
    }
    if (key.handle) return kernel.getByHandle(parentThreadId, key.handle);
    return null;
  }

  async function authorizeThread(id: string, httpCaller: boolean) {
    if (!authorize) return;
    try {
      await authorize(id);
    } catch (error) {
      if (error instanceof RuntimeError || error instanceof OrchestrationFacadeError) throw error;
      if (httpCaller) throw new RuntimeError("Thread:ReadOnly");
      reject("caller_not_authorized");
    }
  }

  async function authorizeTarget(parent: string | ParentCaller, target: string, allowSelf: boolean) {
    const id = typeof parent === "string" ? parent : parent.parentThreadId;
    const httpCaller = typeof parent === "string";
    await authorizeThread(id, httpCaller);
    if (!allowSelf || id !== target) {
      const ownsTarget = () => kernel.listByParent(id).some(row => row.childThreadId === target);
      if (!ownsTarget()) throw new RuntimeError("Thread:NotFound");
      await authorizeThread(target, httpCaller);
      if (!ownsTarget()) throw new RuntimeError("Thread:NotFound");
    }
    if (typeof parent !== "string") parent.recheck();
  }

  async function checkFollowUpReuse(parent: string | ParentCaller, childThreadId: string, skipTargetCheck: boolean, checkInstanceOnly = false) {
    const parentThreadId = typeof parent === "string" ? parent : parent.parentThreadId;
    const source = loadMemberSource(parent, { parentThreadId, childThreadId });
    const member = source.directory.members[0];
    if (!member) throw new RuntimeError("Thread:NotFound");
    const { reuse } = await evaluateMemberReuse(member, source.factsByChild.get(childThreadId), {
      providers, skipAuthorize: true, skipTargetCheck, checkInstanceOnly,
    });
    await authorizeTarget(parent, childThreadId, false);
    return reuse;
  }

  function throwBlockedFollowUp(parent: string | ParentCaller, reuse: MemberReuseEligibility): never {
    if (typeof parent === "string") {
      switch (reuse.reasonCode) {
        case "not_owned_by_parent":
          throw new RuntimeError("Thread:NotFound");
        case "thread_archived":
          throw new RuntimeError("Thread:Archived");
        case "checkout_unavailable":
          throw new RuntimeError("Runtime:WorktreeUnavailable");
        case "target_unavailable":
          throw new RuntimeError("Runtime:ModelUnavailable");
        case "cancelled":
        case "caller_not_authorized":
        default:
          throw new RuntimeError("Thread:ReadOnly");
      }
    }
    switch (reuse.reasonCode) {
      case "not_owned_by_parent":
        throw new RuntimeError("Thread:NotFound");
      case "checkout_unavailable":
        reject("scope_not_enforceable", reuse.reasonMessage);
      case "target_unavailable":
        reject("model_unavailable", reuse.reasonMessage);
      case "cancelled":
      case "thread_archived":
      case "caller_not_authorized":
      default:
        reject("caller_not_authorized", reuse.reasonMessage);
    }
  }

  function loadMemberSource(parent: string | ParentCaller, query: MemberDirectoryQuery): MemberDirectorySourceResult {
    const currentParentRunId = typeof parent === "string" ? undefined : parent.parentRunId;
    if (!store?.projectMembers) throw new RuntimeError("Thread:NotFound");
    const projected = store.projectMembers(query, currentParentRunId);
    if (!projected) throw new RuntimeError("Thread:NotFound");
    return projected;
  }

  function loadMemberAccess(query: MemberDirectoryQuery): MemberDirectoryResponse {
    const directory = store?.projectMemberAccess?.(query);
    if (!directory) throw new RuntimeError("Thread:NotFound");
    return directory;
  }

  function stillAuthorized(threadId: string): boolean {
    try { return !isCurrent || isCurrent(threadId) === true; }
    catch { return false; }
  }

  function requireCurrent(id: string, local: boolean) {
    if (stillAuthorized(id)) return;
    if (local) throw new RuntimeError("Thread:ReadOnly");
    reject("caller_not_authorized");
  }

  function currentMemberRead(id: string): boolean {
    return isMemberReadCurrent?.(id) ?? stillAuthorized(id);
  }

  async function readMemberDetail(parent: string | ParentCaller, childThreadId: string): Promise<MemberDetailResponse> {
    const parentThreadId = typeof parent === "string" ? parent : parent.parentThreadId;
    const httpCaller = typeof parent === "string";
    const parsed = memberDirectoryQuerySchema.safeParse({ parentThreadId, childThreadId });
    if (!parsed.success) reject("invalid_arguments");
    await authorizeThread(parentThreadId, httpCaller);
    const owns = () => kernel.listByParent(parentThreadId).some(row => row.childThreadId === childThreadId);
    if (!owns()) throw new RuntimeError("Thread:NotFound");
    if (typeof parent !== "string") parent.recheck();

    const currentParentRunId = typeof parent === "string" ? undefined : parent.parentRunId;
    if (!store?.projectMemberDetail) throw new RuntimeError("Thread:NotFound");
    const source = store.projectMemberDetail(parentThreadId, childThreadId, currentParentRunId);
    if (!source) throw new RuntimeError("Thread:NotFound");

    const { reuse, authorized } = await evaluateMemberReuse(source.detail.member, source.fact, { authorize, providers });
    await authorizeThread(parentThreadId, httpCaller);
    if (!owns()) throw new RuntimeError("Thread:NotFound");
    if (typeof parent !== "string") parent.recheck();

    requireCurrent(parentThreadId, httpCaller);
    if (!authorized || !stillAuthorized(childThreadId)) {
      return memberDetailResponseSchema.parse({
        member: withoutRestrictedCorrections(source.detail.member, unauthorizedReuseEligibility()),
        runs: [],
        readable: false,
        gapReason: "caller_not_authorized",
      });
    }
    return memberDetailResponseSchema.parse({
      member: { ...source.detail.member, reuse },
      runs: source.detail.runs,
      readable: true,
    });
  }

  type SegmentCaller = string | (ParentCaller & { readonly scope: "parent" | "root" | "board" });
  type Grant = { kind: "self" | "member" } | { kind: "reference"; maxEventRowId: number };

  async function readThreadSegment(caller: SegmentCaller, query: ThreadSegmentQuery) {
    const local = typeof caller === "string";
    const id = local ? caller : caller.parentThreadId;
    const target = query.threadId;
    const scope = local ? "local" : caller.scope;
    function deny(): never {
      if (local) throw new RuntimeError("Thread:NotFound");
      reject("caller_not_authorized");
    }
    function snapshotGrant(): Grant | undefined {
      if (id === target) return { kind: "self" };
      if (scope !== "board" && scope !== "root" && kernel.listByParent(id).some(row => row.childThreadId === target)) {
        return { kind: "member" };
      }
      const cutoff = authorizeReferenceCutoff?.(id, target);
      if (cutoff) return { kind: "reference", maxEventRowId: cutoff.maxEventRowId };
      return undefined;
    }

    // Pin the ceiling before any wait, but disclose relationship errors only to an authorized caller.
    const initial = snapshotGrant();
    await authorizeThread(id, local);
    if (!initial) {
      if (scope === "board" || scope === "root") deny();
      throw new RuntimeError("Thread:NotFound");
    }
    const grant = initial;
    // Never switch authority mid-read, even if a different relationship now permits access.
    function validate() {
      if (!local) caller.recheck();
      requireCurrent(id, local);
      if (id !== target) requireCurrent(target, local);
      if (grant.kind === "reference") {
        const current = authorizeReferenceCutoff?.(id, target);
        if (!current || current.maxEventRowId < grant.maxEventRowId) deny();
      } else if (grant.kind === "member" && !kernel.listByParent(id).some(row => row.childThreadId === target)) {
        throw new RuntimeError("Thread:NotFound");
      }
    }
    async function checkTarget() {
      await authorizeThread(target, local);
      // Async-only policies can catch caller revocation during the target check,
      // but cannot provide an atomic snapshot of two independently changing grants.
      if (!isCurrent) await authorizeThread(id, local);
    }
    if (id !== target) await checkTarget();
    validate();
    if (!segment) reject("caller_not_authorized");
    // Citation anchors are desktop-local to the source thread; peer and MCP reads stay textual.
    const ownerQuery = query.view === "input" && !(local && grant.kind === "self")
      ? { threadId: query.threadId, view: query.view, inputId: query.inputId } : query;
    const page = await segment(ownerQuery, grant.kind === "reference" ? {
      maxEventRowId: grant.maxEventRowId,
      excludeDelegationResults: true,
      stripPeerPrivateMetadata: true,
    } : undefined);
    await authorizeThread(id, local);
    if (id !== target) await checkTarget();
    validate();
    if (!local && scope === "parent" && grant.kind === "member" && !query.view) {
      const detail = await readMemberDetail(caller, target);
      if (!detail.readable) reject("caller_not_authorized");
      await checkTarget();
      validate();
      return { ...page, member: detail.member, memberRuns: detail.runs };
    }
    return page;
  }

  return {
    checkout,
    isWriterBlocked: (cwd: string | null | undefined) => Boolean(cwd && isWriterBlockedForCwd?.(cwd)),
    async answer(parent: ParentCaller, input: {
      handle: string; boundRunId: string; attemptId: string; requestId: string;
      answers: Readonly<Record<string, string | readonly string[]>>;
    }) {
      const row = resolveOwned(parent.parentThreadId, input);
      if (!row || !decisions) throw new RuntimeError("Thread:NotFound");
      const recheck = async () => {
        await authorizeTarget(parent, row.childThreadId, false);
        requireCurrent(parent.parentThreadId, false);
        requireCurrent(row.childThreadId, false);
        const current = resolveOwned(parent.parentThreadId, input);
        if (current?.id !== row.id || current.childThreadId !== row.childThreadId || current.status !== "blocked" ||
            current.cancelRequestedAt || current.settledAt || current.boundRunId !== input.boundRunId ||
            current.boundAttemptId !== input.attemptId) throw new RuntimeError("Runtime:RequestExpired");
      };
      await recheck();
      const request = decisions.listPendingRequests(row.childThreadId)
        .find(item => item.id === input.requestId && item.attemptId === input.attemptId);
      if (!request) throw new RuntimeError("Runtime:RequestExpired");
      if (request.kind !== "user_input" || request.questions.some(q => q.isSecret)) reject("caller_not_authorized");
      await decisions.respondToRuntimeRequest(row.childThreadId, request.id,
        { kind: "user_input", attemptId: input.attemptId, answers: input.answers },
        { by: "agent", parentRunId: parent.parentRunId, recheck });
      return { status: "resolved" };
    },
    async listTargets(includeParentCapability = false, ceiling?: FirstExecutionContext["policy"]["runtimeMode"], requested?: ModelSelection, parent?: FirstExecutionContext) {
      ceiling = runtimeCeiling(ceiling, parent?.policy.maxRuntimeMode, parent && workspaceReadonly?.(parent) ? "read-only" : undefined);
      let snapshots = await Effect.runPromise(providers.listSnapshots);
      const selected = snapshots.find(item => item.instanceId === requested?.instanceId);
      if (requested && selected?.models.some(model => model.slug === requested.model && model.optionsPending)) {
        await providers.resolveModel(requested, undefined, true);
        snapshots = await Effect.runPromise(providers.listSnapshots);
      }
      return Promise.all(snapshots.map(async snapshot => {
        const { instanceId, driver, displayName, enabled, status, models } = snapshot;
        const reason = getProviderSnapshotUnavailableReason(snapshot, { requireModels: true });
        const capabilities = reason === undefined
          ? await Effect.runPromise(providers.resolveAdapter(instanceId).pipe(
            Effect.flatMap(adapter => adapter.getCapabilities()),
          )).catch(() => undefined)
          : undefined;
        const modes = capabilities ? delegationModes({
          ...capabilities,
          supportedRuntimeModes: capabilities.supportedRuntimeModes.filter(mode => snapshot.supportedRuntimeModes?.includes(mode) === true),
        }, ceiling) : [];
        const unavailableReason = reason ?? (!capabilities ? "capabilities_unavailable"
          : !modes.length ? "scope_not_enforceable" : undefined);
        return {
          instanceId, driver, displayName: displayName ?? instanceId, enabled, status,
          ...(includeParentCapability && { mcpReachable: !!capabilities && isMcpReachable(capabilities) }),
          available: unavailableReason === undefined,
          ...(unavailableReason && { unavailableReason, message: snapshot.message }),
          supportedRuntimeModes: modes,
          ...(capabilities?.canEnforceReadOnly !== undefined && { canEnforceReadOnly: capabilities.canEnforceReadOnly }),
          supportedInteractionModes: capabilities ? capabilities.supportedInteractionModes ?? ["default"] : [],
          models: models.map(model => ({
            slug: model.slug, isDefault: model.isDefault ?? false,
            ...(model.optionsPending && { optionsPending: true }),
            options: (model.capabilities?.optionDescriptors ?? []).map(option => ({
              id: option.id, type: option.type, currentValue: option.currentValue,
              ...(option.type === "select" && { options: option.options.map(({ id, isDefault }) => ({ id, isDefault })) }),
            })),
          })),
        };
      }));
    },

    async recheckParent(parent: ParentCaller) {
      await authorizeThread(parent.parentThreadId, false);
      parent.recheck();
    },

    async listMembers(
      parent: string | ParentCaller,
      { accessOnly, ...query }: Omit<MemberDirectoryQuery, "parentThreadId"> & { readonly accessOnly?: true } = {},
    ): Promise<MemberDirectoryResponse> {
      const parentThreadId = typeof parent === "string" ? parent : parent.parentThreadId;
      const httpCaller = typeof parent === "string";
      const parsed = memberDirectoryQuerySchema.safeParse({ parentThreadId, ...query });
      if (!parsed.success) reject("invalid_arguments");
      await authorizeThread(parentThreadId, httpCaller);
      if (typeof parent !== "string") parent.recheck();

      const source = accessOnly
        ? { directory: loadMemberAccess(parsed.data) }
        : loadMemberSource(parent, parsed.data);
      const { childThreadId } = parsed.data;
      const owned = () => {
        if (childThreadId !== undefined) {
          return new Set(kernel.ownsChild(parentThreadId, childThreadId) ? [childThreadId] : []);
        }
        return new Set(kernel.listByParent(parentThreadId).map(row => row.childThreadId));
      };
      const initialOwned = accessOnly ? undefined : owned();
      const ownedMembers = initialOwned
        ? source.directory.members.filter(member => initialOwned.has(member.childThreadId))
        : source.directory.members;
      if (ownedMembers.length === 0) {
        return memberDirectoryResponseSchema.parse({ parentThreadId, members: [] });
      }
      let snapshotsPromise: Promise<Effect.Success<typeof providers.listSnapshots> | null> | undefined;
      const getSnapshots = () => {
        snapshotsPromise ??= Effect.runPromise(providers.listSnapshots).catch(() => null);
        return snapshotsPromise;
      };
      const capabilityPromises = new Map<string, Promise<ProviderCapabilities | null>>();
      const getCapabilities = (instanceId: string) => {
        let pending = capabilityPromises.get(instanceId);
        if (!pending) {
          pending = Effect.runPromise(
            providers.resolveAdapter(instanceId).pipe(Effect.flatMap(adapter => adapter.getCapabilities())),
          ).catch(() => null);
          capabilityPromises.set(instanceId, pending);
        }
        return pending;
      };
      const evaluated = await Promise.all(
        ownedMembers.map(async member => {
          if (!("factsByChild" in source)) {
            return { member, reuse: member.reuse, authorized: await isChildThreadAuthorized(authorize, member.childThreadId) };
          }
          const { reuse, authorized } = await evaluateMemberReuse(
            member,
            source.factsByChild.get(member.childThreadId),
            { authorize, providers, getSnapshots, getCapabilities },
          );
          return { member, reuse, authorized };
        }),
      );
      await authorizeThread(parentThreadId, httpCaller);
      if (typeof parent !== "string") parent.recheck();
      const stillOwned = accessOnly ? undefined : owned();
      requireCurrent(parentThreadId, httpCaller);
      if (accessOnly && !currentMemberRead(parentThreadId)) throw new RuntimeError("Thread:ReadOnly");
      return memberDirectoryResponseSchema.parse({
        parentThreadId,
        members: evaluated
          .filter(({ member }) => stillOwned
            ? stillOwned.has(member.childThreadId)
            : kernel.ownsChild(parentThreadId, member.childThreadId))
          .map(entry =>
            entry.authorized && (accessOnly ? currentMemberRead(entry.member.childThreadId) : stillAuthorized(entry.member.childThreadId))
              ? { ...entry.member, reuse: entry.reuse }
              : withoutRestrictedCorrections(entry.member, unauthorizedReuseEligibility())),
      });
    },

    readMemberDetail,

    async readMemberAccess(parentThreadId: string, childThreadId: string, delegationId?: string): Promise<MemberAccessResponse> {
      await authorizeThread(parentThreadId, true);
      if (!kernel.ownsChild(parentThreadId, childThreadId)) throw new RuntimeError("Thread:NotFound");
      const authorized = await isChildThreadAuthorized(authorize, childThreadId);
      await authorizeThread(parentThreadId, true);
      if (!currentMemberRead(parentThreadId)) throw new RuntimeError("Thread:ReadOnly");

      // Take the projection after the async policy checks so task ownership is current at return.
      const member = loadMemberAccess({ parentThreadId, childThreadId }).members[0];
      if (!member || (delegationId !== undefined && !member.tasks.some(task => task.delegationId === delegationId))) {
        throw new RuntimeError("Thread:NotFound");
      }
      const readable = authorized && currentMemberRead(childThreadId);
      return memberAccessResponseSchema.parse({
        member: readable ? member : withoutRestrictedCorrections(member, unauthorizedReuseEligibility()),
        readable,
      });
    },

    async checkMemberReuse(parent: string | ParentCaller, childThreadId: string): Promise<MemberReuseEligibility> {
      await authorizeTarget(parent, childThreadId, false);
      const parentThreadId = typeof parent === "string" ? parent : parent.parentThreadId;
      const source = loadMemberSource(parent, { parentThreadId, childThreadId });
      const member = source.directory.members[0];
      if (!member) throw new RuntimeError("Thread:NotFound");
      const { reuse } = await evaluateMemberReuse(member, source.factsByChild.get(childThreadId), { authorize, providers });
      await authorizeTarget(parent, childThreadId, false);
      requireCurrent(parentThreadId, typeof parent === "string");
      requireCurrent(childThreadId, typeof parent === "string");
      return reuse;
    },

    async previewMemberFollowUpPolicy(parent: string, childThreadId: string, body: MemberFollowUpPolicyRequest) {
      await authorizeTarget(parent, childThreadId, false);
      if (!previewFollowUp) throw new RuntimeError("Thread:NotFound");
      const reuse = await checkFollowUpReuse(parent, childThreadId, true);
      if (!reuse.canFollowUp) return { status: "blocked" as const,
        blockedReason: reuse.reasonCode === "checkout_unavailable" ? "workspace_unavailable" as const : "member_unavailable" as const,
        sources: [], supportedRuntimeModes: [], allowedRuntimeModes: [] };
      const policy = await previewFollowUp(childThreadId, body);
      await authorizeTarget(parent, childThreadId, false);
      return policy;
    },

    async readMemberFollowUpReceipt(parent: string, childThreadId: string, commandId: string) {
      await authorizeTarget(parent, childThreadId, false);
      const receipt = readFollowUpReceipt?.(childThreadId, commandId);
      if (!receipt) throw new RuntimeError("Thread:NotFound");
      return receipt;
    },

    async sendFollowUp(parent: string | ParentCaller, body: FollowUpBody) {
      await authorizeTarget(parent, body.childThreadId, false);
      if (!send) reject("caller_not_authorized");
      const checkAdmission = async () => {
        const reuse = await checkFollowUpReuse(parent, body.childThreadId, Boolean(body.selection), typeof parent === "string");
        if (!reuse.canFollowUp && !(body.selection && reuse.reasonCode === "target_unavailable")) throwBlockedFollowUp(parent, reuse);
      };
      try {
        if (typeof parent === "string") return await send(body, undefined, checkAdmission);
        return await send(body, {
          ...parent,
          recheck() {
            parent.recheck();
            if (!callerSelection(parent).permitsFollowUp(body.childThreadId)) reject("scope_not_enforceable");
          },
        }, checkAdmission);
      } catch (error) {
        if (error instanceof Error && "code" in error && error.code === "scope_not_enforceable") reject(error.code);
        throw error;
      }
    },

    readThreadSegment,

    async spawn(caller: SpawnDelegationCaller, input: SpawnDelegationInput) {
      const { parentThreadId, parentRunId, instanceId, context, recheck } = caller;
      const { target, prompt, refs = [], requestKey, role, title, presetId, runtimeMode, interactionMode } = input;
      let rejectionTarget = target ?? context.selection;
      const failSpawn = (
        code: OrchestrationFacadeErrorCode,
        message?: string,
        diagnostics?: OrchestrationFacadeDiagnostics,
      ): OrchestrationFacadeError => {
        store?.recordRejection(parentThreadId, parentRunId, rejectionTarget, code, message, now(),
          requestKey ? { requestKey, ...(presetId && { presetId }) } : undefined);
        return new OrchestrationFacadeError(code, message, diagnostics);
      };

      const isolated = input.isolation === "worktree";
      const payloadHash = createHash("sha256").update(JSON.stringify({
        ...(presetId !== undefined && { presetId }),
        target: presetId !== undefined ? (target ?? null) : (target ?? context.selection),
        prompt, refs, role, title,
        runtimeMode, interactionMode,
        ...(isolated && { isolation: input.isolation }),
      })).digest("hex");
      const explicit: TargetResolutionOverride | undefined =
        target || runtimeMode !== undefined || interactionMode !== undefined || refs.length > 0
          ? {
            ...(target && {
              selection: {
                instanceId: target.instanceId,
                model: target.model,
                ...(target.options && { options: target.options }),
              },
            }),
            ...(runtimeMode !== undefined && { runtimeMode }),
            ...(interactionMode !== undefined && { interactionMode }),
            ...(refs.length > 0 && { refs }),
          }
          : undefined;
      recheck?.();
      const describe = (row: DelegationRecord) => ({
        checkout: checkout(row.childThreadId, row.boundRunId),
        childThreadId: row.childThreadId, delegationId: row.id, handle: row.shortHandle,
        status: row.status, requestedTarget: row.requestedTarget, actualTarget: row.actualTarget,
        runtimeMode: row.runtimeMode,
        ...(row.presetSource && { presetSource: row.presetSource }),
        ...(row.adoption && { adoption: row.adoption }),
      });
      const key = requestKey && JSON.stringify([parentThreadId, requestKey]);
      const previous = key && admissions.get(key);
      let release!: () => void;
      const turn = new Promise<void>(resolve => { release = resolve; });
      if (key) admissions.set(key, turn);
      try {
        if (previous) await previous;
        recheck?.();
        const prior = requestKey && kernel.getByRequestKey(parentThreadId, requestKey);
        if (prior) {
          if (prior.payloadHash !== payloadHash) throw failSpawn("request_key_conflict");
          return describe(prior);
        }

        const selection = callerSelection(caller, requestKey);
        const outsideSelection = (message = "Spawn is outside the user's selection for this Run") => {
          const cwd = context.policy.cwd;
          return failSpawn("scope_not_enforceable", message, buildTargetDiagnostics({
            cwd, canAgentReselect: false,
            issues: [{ code: "scope_not_enforceable", item: presetId ?? "target", cwd, message,
              repairAction: "Use the selected preset or target, follow up a named child, or ask the user to revise the selection" }],
          }, cwd));
        };
        if (!selection.permitsPreset(presetId)) throw outsideSelection();
        if (selection.callerKind === "autonomous") {
          const policy = routing?.(context.projectId);
          if (policy?.missing && !policy.presetIds.length) {
            throw outsideSelection("Team members are missing. Repair the team in settings before delegating.");
          }
          if (policy?.mode === "only" && (!presetId || target || !policy.presetIds.includes(presetId))) {
            throw outsideSelection();
          }
        }
        const presetResolver = resolvePreset ?? kernel.resolvePreset;
        const presetLookup = presetId !== undefined && presetResolver
          ? await presetResolver(presetId, context.projectId)
          : undefined;
        const presetSnapshot = presetLookup?.status === "available" ? presetLookup.preset : undefined;
        if (!selection.permitsTarget(presetId, target, presetSnapshot?.selection)) throw outsideSelection();
        if (presetSnapshot && !target) rejectionTarget = presetSnapshot.selection;

        const resolutionInput = {
          ...(explicit && { explicit }),
          ...(presetId !== undefined && { presetId }),
          ...(presetSnapshot && { preset: presetSnapshot }),
          inherited: {
            selection: context.selection,
            runtimeMode: context.policy.runtimeMode,
            interactionMode: context.policy.interactionMode,
            ...(context.policy.maxRuntimeMode !== undefined && { maxRuntimeMode: context.policy.maxRuntimeMode }),
          },
          callerKind: selection.callerKind,
        };

        if (!kernel.resolveExecutionSpec || !kernel.verifyWorkspaceContext) {
          throw new Error("Delegation kernel target resolution is not configured");
        }
        const spec = await kernel.resolveExecutionSpec(
          { ...resolutionInput, targetCwd: context.policy.cwd },
          { parentInstanceId: instanceId, requireMcp: true, projectId: context.projectId, slotReadonly: workspaceReadonly?.(context) === true },
        );
        if (spec.resolvedSelection) rejectionTarget = spec.resolvedSelection;
        if (spec.status !== "ready" || !spec.resolvedSelection || !spec.resolvedPolicy) {
          const diagnostics = buildTargetDiagnostics(spec, context.policy.cwd);
          throw failSpawn(
            diagnostics.issues[0]?.code ?? "scope_not_enforceable",
            formatTargetDiagnosticMessage(diagnostics),
            diagnostics,
          );
        }

        const prepare = async () => {
          if (!isolated) return;
          if (!isolate || !context.projectId) {
            const diagnostics = buildTargetDiagnostics({
              cwd: context.policy.cwd,
              resolvedSelection: spec.resolvedSelection,
              resolvedPolicy: spec.resolvedPolicy,
              canAgentReselect: false,
              issues: [{
                code: "scope_not_enforceable",
                item: "worktree",
                cwd: context.policy.cwd,
                message: `Isolated worktree cannot be created for '${context.policy.cwd}'`,
                repairAction: "Bind the thread to an active git project before spawning with isolation='worktree'",
              }],
            }, context.policy.cwd);
            throw failSpawn("scope_not_enforceable", formatTargetDiagnosticMessage(diagnostics), diagnostics);
          }
          return isolate(context.projectId, context.policy.cwd).catch(() => {
            const diagnostics = buildTargetDiagnostics({
              cwd: context.policy.cwd,
              resolvedSelection: spec.resolvedSelection,
              resolvedPolicy: spec.resolvedPolicy,
              canAgentReselect: false,
              issues: [{
                code: "scope_not_enforceable",
                item: "worktree",
                cwd: context.policy.cwd,
                message: `Failed to prepare isolated worktree from '${context.policy.cwd}'`,
                repairAction: `Ensure '${context.policy.cwd}' is a valid git workspace with available slots`,
              }],
            }, context.policy.cwd);
            throw failSpawn("scope_not_enforceable", formatTargetDiagnosticMessage(diagnostics), diagnostics);
          });
        };
        const created = await prepare();
        let pendingCleanup = created;
        try {
          const targetCwd = created ? created.path : context.policy.cwd;
          const verified = await kernel.verifyWorkspaceContext(
            spec,
            targetCwd,
            { prompt, sourceCwd: context.policy.cwd },
          );
          if (verified.resolvedSelection) rejectionTarget = verified.resolvedSelection;
          if (verified.status !== "ready" || !verified.resolvedSelection || !verified.resolvedPolicy) {
            const diagnostics = buildTargetDiagnostics(verified, targetCwd);
            throw new OrchestrationFacadeError(
              diagnostics.issues[0]?.code ?? "scope_not_enforceable",
              formatTargetDiagnosticMessage(diagnostics),
              diagnostics,
            );
          }
          const effectiveRefs = verified.refs.map(item => item.ref);
          const selectedSkills = verified.skills.map(skill => ({
            name: skill.name,
            source: skill.source,
            ...(skill.scope !== undefined && { scope: skill.scope }),
            ...(skill.path !== undefined && { path: skill.path }),
          }));
          const requestedRuntimeMode = runtimeMode ?? presetSnapshot?.runtimeMode ?? context.policy.runtimeMode;
          const memberPolicy = verified.resolvedPolicy;
          const firstContext: FirstExecutionContext = created ? {
            projectId: created.projectId, worktreeId: created.worktreeId,
            checkout: { root: created.path, branch: created.branch, head: created.head },
            selection: verified.resolvedSelection, policy: { ...memberPolicy, cwd: created.path },
          } : {
            ...context,
            selection: verified.resolvedSelection,
            policy: { ...memberPolicy, cwd: context.policy.cwd },
          };
          recheck?.();
          const reselectionReason = selection.reselectionReason(verified.resolvedSelection, presetId);
          const { kind, delegation } = kernel.admit({
            ...(reselectionReason && { reselectionReason }),
            isolated, firstContext,
            parentThreadId,
            parentRunId,
            requestKey: requestKey ?? randomUUID(),
            payloadHash,
            requestedTarget: verified.resolvedSelection,
            requestedRuntimeMode,
            ...(presetId !== undefined && { presetId }),
            ...(verified.presetSource && { presetSource: verified.presetSource }),
            ...(presetSnapshot?.prompt !== undefined && { presetPrompt: presetSnapshot.prompt }),
            ...(selectedSkills.length > 0 && { selectedSkills }),
            ...(effectiveRefs.length > 0 && { refs: effectiveRefs }),
            ...(role && { role }), ...(title && { title }),
            prompt: effectiveRefs.length ? prompt + "\n\nWorkspace refs: " + JSON.stringify(effectiveRefs) : prompt,
            at: now(),
          });
          pendingCleanup = undefined;
          if (created) {
            if (kind === "admitted") await created.unlock().catch(error => console.warn("Delegation unlock", created.path, error));
            else await created.rollback();
          }
          return describe(delegation);
        } catch (error) {
          await pendingCleanup?.rollback();
          if (error instanceof OrchestrationFacadeError) throw failSpawn(error.code, error.message, error.diagnostics);
          if (error instanceof Error && "code" in error && (error.code === "scope_not_enforceable" || error.code === "slot_or_depth_limit" || error.code === "request_key_conflict")) {
            throw failSpawn(error.code, error.message);
          }
          throw error;
        }
      } finally {
        release();
        if (key && admissions.get(key) === turn) admissions.delete(key);
      }
    },

    list(parentThreadId: string, options: DelegationFilters & { requestKey?: string } = {}): DelegationListResponse {
      let list: DelegationListResponse;
      if (options.requestKey !== undefined) {
        const active = readStore?.activeRun(parentThreadId);
        if (readStore && active === undefined) throw new RuntimeError("Thread:NotFound");
        const match = kernel.getByRequestKey(parentThreadId, options.requestKey, options);
        list = { items: match ? [toDelegationSummary(match, active?.runId, now())] : [], notDispatched: [] };
      } else {
        const snapshot = readStore?.snapshot(parentThreadId) ?? null;
        if (readStore && !snapshot) throw new RuntimeError("Thread:NotFound");
        list = snapshot?.delegations ?? projectDelegations(kernel.listByParent(parentThreadId), snapshot, now());
      }
      const reuseByChild = new Map<string, boolean>();
      const canFollowUpChild = (childThreadId: string) => {
        const cached = reuseByChild.get(childThreadId);
        if (cached !== undefined) return cached;
        const value = store?.memberReuse
          ? store.memberReuse(parentThreadId, childThreadId).canFollowUp
          : !list.items.some(item => item.childThreadId === childThreadId && item.status === "cancelled" && (item.followUpInputId == null));
        reuseByChild.set(childThreadId, value);
        return value;
      };
      const selected = options.requestKey !== undefined ? list.items : list.items.filter(row => matchesDelegation(row, options));
      const items = selected.map(row => ({ ...row, canFollowUp: row.canFollowUp !== false && canFollowUpChild(row.childThreadId) }));
      return decisions ? withChildRequests({ ...list, items }, decisions.listPendingRequests) : { ...list, items };
    },

    async readResult(
      parentThreadId: string,
      key: ReadDelegationKey,
      mode: "readonly_view" | { parentRunId: string; parentAttemptId?: string; readKey?: string; recheck: () => void },
    ): Promise<DelegationResultView> {
      const row = resolveOwned(parentThreadId, key);
      if (!row) reject("not_found");
      if (key.boundRunId !== undefined && key.boundRunId !== row.boundRunId) reject("not_found");
      const targetParent: string | ParentCaller = mode === "readonly_view"
        ? parentThreadId
        : { parentThreadId, parentRunId: mode.parentRunId, recheck: mode.recheck };
      await authorizeTarget(targetParent, row.childThreadId, false);
      const canFollowUpFor = async (target: DelegationRecord) => {
        const source = loadMemberSource(targetParent, { parentThreadId, childThreadId: target.childThreadId });
        const member = source.directory.members[0];
        if (!member) return false;
        const { reuse, authorized } = await evaluateMemberReuse(member, source.factsByChild.get(target.childThreadId), { authorize, providers });
        return authorized && reuse.canFollowUp;
      };
      if (!row.settledAt || !row.boundRunId) {
        const canFollowUp = await canFollowUpFor(row);
        await authorizeTarget(targetParent, row.childThreadId, false);
        return {
          delegationId: row.id,
          handle: row.shortHandle,
          readOnly: row.runtimeMode === "read-only", runtimeMode: row.runtimeMode, canFollowUp,
          status: row.status,
          resultReady: false,
          refs: [],
          deliverables: [],
        };
      }
      const body = await readBody(row);
      await authorizeTarget(targetParent, row.childThreadId, false);
      const canFollowUp = await canFollowUpFor(row);
      await authorizeTarget(targetParent, row.childThreadId, false);
      const effective = mode !== "readonly_view"
        ? kernel.readDelegationResult({
          delegationId: row.id,
          boundRunId: row.boundRunId,
          boundAttemptId: row.boundAttemptId,
        }, now(), mode.parentRunId, mode.parentAttemptId, mode.readKey) ?? reject("not_found")
        : row;
      const effectiveBoundRunId = effective.boundRunId!;
      const turnId = extractVerifiedTurnId(effective);
      const deliverables: DelegationDeliverable[] = [];
      if (readTurnCheckpointSummary) {
        const cwd = checkout(effective.childThreadId, effectiveBoundRunId)?.root ?? effective.adoption?.cwd;
        const summary = await readTurnCheckpointSummary(effective, cwd).catch(() => null);
        await authorizeTarget(targetParent, effective.childThreadId, false);
        if (summary && summary.source === "checkpoint" && summary.runId === effectiveBoundRunId) {
          for (const file of summary.files) {
            if (file.status === "deleted") continue;
            const normalized = normalizeDeliverableFilePath(file.path);
            if (!normalized) continue;
            deliverables.push({
              kind: "file",
              ref: normalized,
              source: "checkpoint",
              delegationId: effective.id,
              childThreadId: effective.childThreadId,
              boundRunId: effectiveBoundRunId,
              boundAttemptId: effective.boundAttemptId,
              ...(turnId ? { turnId } : {}),
              status: file.status,
            });
          }
        }
      }
      const registered = store?.listRegisteredDeliverables?.(effective.id, effectiveBoundRunId) ?? [];
      for (const entry of registered) {
        deliverables.push(entry);
      }
      const error = effective.errorCode ?? effective.errorMessage ?? (effective.status === "completed" && !body ? "artifact_unreadable" : undefined);
      return {
        delegationId: effective.id,
        handle: effective.shortHandle,
        readOnly: effective.runtimeMode === "read-only", runtimeMode: effective.runtimeMode, canFollowUp,
        status: effective.status,
        resultReady: true,
        ...(body !== undefined && { body }),
        refs: effective.resultRefJson ? [JSON.parse(effective.resultRefJson)] : [],
        deliverables,
        ...(effective.presetSource && { presetSource: effective.presetSource }),
        ...(effective.adoption && { adoption: effective.adoption }),
        ...(effective.resultDisposition && { resultDisposition: effective.resultDisposition }),
        ...(error !== undefined && { error }),
      };
    },

    async interrupt(
      parent: string | ParentCaller,
      key: CancelDelegationKey,
      body: InterruptDelegationBody,
    ): Promise<InterruptDelegationResult> {
      const local = typeof parent === "string";
      const parentThreadId = local ? parent : parent.parentThreadId;
      await authorizeThread(parentThreadId, local);
      const original = resolveOwned(parentThreadId, key) ?? reject("not_found");

      function currentRow() {
        requireCurrent(parentThreadId, local);
        requireCurrent(original.childThreadId, local);
        if (readStore?.records?.blocked(parentThreadId) || readStore?.records?.blocked(original.childThreadId))
          throw new RuntimeError("Thread:NotFound");
        if (!local) parent.recheck();
        const fresh = resolveOwned(parentThreadId, { delegationId: original.id });
        if (!fresh || fresh.childThreadId !== original.childThreadId) reject("not_found");
        return fresh;
      }
      async function authorizeInterrupt() {
        await authorizeTarget(parent, original.childThreadId, false);
        if (!isCurrent) await authorizeThread(parentThreadId, local);
      }
      await authorizeInterrupt();
      const row = currentRow();
      const { requestKey } = body;
      const scope = JSON.stringify(local ? ["member_interrupt", "local"] : ["member_interrupt", parentThreadId, parent.parentRunId]);
      const buildResult = (target: DelegationRecord, outcome: InterruptDelegationResult["outcome"], writerExitConfirmed: boolean,
        actualRunId: string | null, message?: string, runEnded?: boolean): InterruptDelegationResult => ({
        delegationId: target.id,
        handle: target.shortHandle,
        childThreadId: target.childThreadId,
        ...(target.role && { role: target.role }),
        ...(target.title && { title: target.title }),
        ...(target.taskSummary && { taskSummary: target.taskSummary }),
        expectedRunId: body.expectedRunId,
        actualRunId,
        outcome,
        canFollowUp: store?.memberReuse ? store.memberReuse(parentThreadId, target.childThreadId).canFollowUp : target.status !== "cancelled",
        ...(runEnded !== undefined && { runEnded }),
        writerExitConfirmed,
        ...(requestKey && { requestKey }),
        ...(message && { message }),
      });

      async function applyInterrupt(row: DelegationRecord, receiptScope?: string) {
        const childSnapshot = readStore?.snapshot(row.childThreadId) ?? null;
        const activeRunId = childSnapshot?.thread.activeRun?.runId ?? null;
        const expectedRun = childSnapshot?.runs.find(run => run.id === body.expectedRunId);
        const finalize = (outcome: InterruptDelegationResult["outcome"], writerExitConfirmed: boolean,
          actualRunId: string | null, message?: string, runEnded = expectedRun && "finishedAt" in expectedRun) => {
          const result = buildResult(row, outcome, writerExitConfirmed, actualRunId, message, runEnded);
          store?.recordInterruptReceipt?.(result, now(), body.reason, receiptScope);
          return result;
        };
        const isRunWriterExitConfirmed = (
          snapshot: ReturnType<NonNullable<typeof readStore>["snapshot"]>,
          targetRunId: string,
        ): boolean => {
          const run = snapshot?.runs.find(item => item.id === targetRunId);
          if (!run) return false;
          const runAttempts = (snapshot?.attempts ?? []).filter(item => item.runId === targetRunId);
          if (runAttempts.length === 0) {
            return run.status === "cancelled" || run.status === "failed";
          }
          if (run.firstContext && run.firstContext.policy.runtimeMode !== "read-only" && isWriterBlockedForCwd?.(run.firstContext.policy.cwd)) {
            return false;
          }
          const latest = runAttempts.at(-1)!;
          if (latest.dispatch.kind === "notSent" || latest.dispatch.kind === "rejected") {
            return true;
          }
          if (latest.native.kind === "terminal") {
            return true;
          }
          return false;
        };

        if (body.expectedChildThreadId !== undefined && body.expectedChildThreadId !== row.childThreadId) {
          return finalize("run_mismatch", false, null, "Expected child does not match the delegation.");
        }
        if (row.boundRunId !== body.expectedRunId || (activeRunId && activeRunId !== body.expectedRunId)) {
          if (activeRunId && activeRunId !== body.expectedRunId) {
            return finalize("run_mismatch", false, activeRunId, "Target Run has already been superseded by a newer active Run.");
          }
          if (expectedRun && "finishedAt" in expectedRun) {
            const exitConfirmed = isRunWriterExitConfirmed(childSnapshot, body.expectedRunId);
            return finalize(
              "already_ended",
              exitConfirmed,
              row.boundRunId,
              exitConfirmed
                ? "Expected Run has already ended."
                : "Expected Run ended without confirmed writer exit (connection lost or unconfirmed cancellation).",
            );
          }
          return finalize("run_mismatch", false, activeRunId ?? row.boundRunId, "Expected Run does not match delegation boundRunId.");
        }

        if (row.settledAt !== null || (expectedRun && "finishedAt" in expectedRun)) {
          const exitConfirmed = isRunWriterExitConfirmed(childSnapshot, body.expectedRunId);
          return finalize(
            "already_ended",
            exitConfirmed,
            row.boundRunId,
            exitConfirmed
              ? "Delegation Run has already ended."
              : "Delegation Run ended without confirmed writer exit; verify external writer before conflicting writes.",
          );
        }
        if (!interruptRun) reject("caller_not_authorized");

        try {
          const cancelled = await interruptRun(row.childThreadId, body.expectedRunId);
          const refreshedSnapshot = readStore?.snapshot(row.childThreadId) ?? null;
          const terminalRun = refreshedSnapshot?.runs.find(run => run.id === body.expectedRunId && "finishedAt" in run);
          const exitConfirmed = terminalRun
            ? isRunWriterExitConfirmed(refreshedSnapshot, body.expectedRunId)
            : !readStore && cancelled.status === "cancelled";
          if (terminalRun?.status === "succeeded" || terminalRun?.status === "failed") {
            return finalize("already_ended", exitConfirmed, row.boundRunId, "Expected Run ended without a confirmed interrupt.", true);
          }
          return finalize(
            "accepted",
            exitConfirmed,
            row.boundRunId,
            exitConfirmed
              ? "Run ended and writer exit is confirmed."
              : cancelled.status === "cancelled"
                ? "Run is cancelled in Host state, but writer exit could not be confirmed."
                : "Interrupt requested for active Run; confirm terminal state before conflicting writes.",
            !!terminalRun || cancelled.status === "cancelled",
          );
        } catch (error) {
          if (error instanceof RuntimeError) {
            if (error.code === "Runtime:CancelUnconfirmed") {
              return finalize("unknown", false, row.boundRunId, "Interrupt confirmation timed out; writer exit is unconfirmed.");
            }
            if (error.code === "Runtime:CancelRejected") {
              return finalize("rejected", false, row.boundRunId, "Provider rejected the interrupt request.");
            }
            if (error.code === "Runtime:RunNotCancellable") {
              const refreshed = resolveOwned(parentThreadId, { delegationId: row.id });
              const refreshedSnapshot = readStore?.snapshot(row.childThreadId) ?? null;
              if (refreshedSnapshot?.runs.some(run => run.id === body.expectedRunId && "finishedAt" in run)) {
                const exitConfirmed = isRunWriterExitConfirmed(refreshedSnapshot, body.expectedRunId);
                return finalize(
                  "already_ended",
                  exitConfirmed,
                  refreshed?.boundRunId ?? row.boundRunId,
                  exitConfirmed
                    ? "Delegation Run ended before interrupt took effect."
                    : "Delegation Run ended before interrupt took effect, but writer exit is unconfirmed.",
                  true,
                );
              }
              return finalize("rejected", false, refreshed?.boundRunId ?? row.boundRunId, "Run is not currently cancellable.");
            }
          }
          throw error;
        }
      }

      if (!requestKey) {
        try { return await applyInterrupt(row); }
        finally { await authorizeInterrupt(); currentRow(); }
      }
      const unavailable = () => buildResult(row, "replay_unavailable", false, null,
        "The original interrupt cannot be safely replayed. Check the expected Run.");
      if (!store?.claimInterrupt || !store.recordInterruptReceipt) return unavailable();
      const commandId = recoveryKeyId(requestKey);
      if (commandId === null) return unavailable();
      const payload = JSON.stringify([parentThreadId, row.childThreadId, row.id,
        body.expectedRunId, body.expectedChildThreadId ?? null, body.reason ?? null]);
      const admission = store.claimInterrupt(scope, commandId, row.childThreadId, payload,
        typeof requestKey === "string" ||
          (requestKey.epoch.toLowerCase() === recoveryCommandEpoch && body.expectedChildThreadId !== undefined));
      if (admission.kind === "conflict") reject("request_key_conflict");
      if (admission.kind === "unavailable") return unavailable();
      if (admission.kind === "settled") return admission.result;

      const flightKey = JSON.stringify([scope, commandId]);
      let flight = interrupts.get(flightKey);
      if (admission.kind === "execute") {
        flight = applyInterrupt(row, scope).finally(() => { interrupts.delete(flightKey); });
        interrupts.set(flightKey, flight);
      }
      if (!flight) return buildResult(row, "unknown", false, null, "Interrupt was admitted; delivery is unconfirmed.");
      try { return await flight; }
      finally { await authorizeInterrupt(); currentRow(); }
    },

    async registerDeliverables(
      parent: string | ParentCaller,
      key: CancelDelegationKey,
      body: RegisterDelegationDeliverablesBody,
    ): Promise<RegisterDelegationDeliverablesResult> {
      const parentThreadId = typeof parent === "string" ? parent : parent.parentThreadId;
      const row = resolveOwned(parentThreadId, key);
      if (!row) reject("not_found");
      await authorizeTarget(parent, row.childThreadId, false);
      if (!row.boundRunId || row.boundRunId !== body.boundRunId) {
        throw new RuntimeError("Runtime:QueueConflict", "boundRunId 与当前委派运行不匹配");
      }
      if (row.status === "cancelled") {
        throw new RuntimeError("Runtime:PolicyNotAllowed", "已取消的委派不可登记产出");
      }
      const root = checkout(row.childThreadId, row.boundRunId)?.root ?? row.adoption?.cwd;
      const normalized: { kind: "file" | "pr_link"; ref: string }[] = [];
      for (const item of body.items) {
        if (item.kind === "pr_link") {
          const url = normalizePlainPrUrl(item.ref);
          if (!url) reject("invalid_arguments", `Invalid PR URL: ${item.ref}`);
          normalized.push({ kind: "pr_link", ref: url });
          continue;
        }
        const relPath = normalizeDeliverableFilePath(item.ref);
        if (!relPath) reject("invalid_arguments", `Invalid deliverable file path: ${item.ref}`);
        if (!root) reject("artifact_unreadable", `Missing workspace root for deliverable: ${relPath}`);
        const snap = await readCheckpointFile(root, row.childThreadId, row.boundRunId, relPath, 50 * 1024 * 1024, "after")
          .catch(() => ({ kind: "not_found" as const }));
        if (snap.kind === "forbidden") reject("invalid_arguments", `Deliverable path outside workspace: ${relPath}`);
        if (snap.kind !== "ready" && snap.kind !== "too_large") {
          try {
            const opened = await openWorkspaceFile(root, relPath);
            await opened.handle.close();
          } catch (error) {
            const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
            if (code === "FORBIDDEN" || code === "ELOOP") {
              reject("invalid_arguments", `Deliverable path outside workspace: ${relPath}`);
            }
            reject("artifact_unreadable", `Deliverable file not found: ${relPath}`);
          }
        }
        normalized.push({ kind: "file", ref: relPath });
      }
      await authorizeTarget(parent, row.childThreadId, false);
      try {
        const deliverables = store?.registerDeliverables?.(row.id, {
          requestKey: body.requestKey,
          boundRunId: body.boundRunId,
          items: normalized,
        }, now());
        if (!deliverables) reject("not_found");
        return { delegationId: row.id, boundRunId: body.boundRunId, deliverables };
      } catch (error) {
        if (error instanceof Error && "code" in error && error.code === "request_key_conflict") {
          reject("request_key_conflict", error.message);
        }
        throw error;
      }
    },

    async recordDisposition(
      parent: string | ParentCaller,
      key: CancelDelegationKey,
      body: RecordDelegationDispositionBody,
    ): Promise<DelegationResultDispositionRecord> {
      const parentThreadId = typeof parent === "string" ? parent : parent.parentThreadId;
      const row = resolveOwned(parentThreadId, key);
      if (!row) reject("not_found");
      await authorizeTarget(parent, row.childThreadId, false);
      const recordedByRunId = typeof parent === "string" ? undefined : parent.parentRunId;
      const saved = store?.recordResultDisposition?.(row.id, body, now(), recordedByRunId);
      if (!saved) reject("not_found");
      return saved;
    },

    async cancel(parentThreadId: string, key: CancelDelegationKey): Promise<CancelDelegationResult> {
      const row = resolveOwned(parentThreadId, key);
      if (!row) reject("not_found");
      const alreadyTerminal = row.settledAt !== null;
      const updated = await kernel.cancel(row.id) ?? reject("not_found");
      return {
        delegationId: updated.id,
        handle: updated.shortHandle,
        status: updated.status,
        alreadyTerminal: alreadyTerminal || updated.status !== "cancelled",
        requestedTarget: updated.requestedTarget,
        actualTarget: updated.actualTarget,
      };
    },
  };
}

export type OrchestrationFacade = ReturnType<typeof createOrchestrationFacade>;
