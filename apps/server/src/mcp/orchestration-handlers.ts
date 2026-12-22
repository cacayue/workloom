import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { agentRequests } from "../runtime/child-decisions.ts";
import { classifyDelegationRecoveryPhase } from "../runtime/context-continuity.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import { BoardError, type WorkingBoardStore } from "../shared/ports/working-board.ts";
import { boardReadSchema, boardWriteSchema, handoffReadQuerySchema, handoffTransferBodySchema, recordDelegationDispositionBodySchema, RUNTIME_MODES, followUpBodySchema, presetCatalogQuerySchema, threadSegmentQuerySchema, type HandoffReadQuery, type HandoffReadResponse, type HandoffTransferBody, type HandoffTransferResult } from "@workloom/contracts";
import type { ExecutionPresetsService } from "../runtime/execution-presets.ts";
import {
  isMcpReachable,
  OrchestrationFacadeError,
  type OrchestrationFacade,
  type OrchestrationFacadeDiagnostics,
  type OrchestrationFacadeErrorCode,
} from "../runtime/orchestration-facade.ts";
import type { DelegationStore } from "../shared/ports/delegations.ts";
import type { McpSessionRegistry } from "./mcp-session-registry.ts";
import { runDetailsQuerySchema } from "@workloom/contracts";
import type { QueryRunDetails } from "../shared/ports/run-details.ts";
import type { RuntimeStores } from "../shared/ports/runtime-stores.ts";

const text = z.string().min(1);
const nonBlankText = z.string().regex(/\S/);
function normalizeCheckoutCwd(cwd: string | null | undefined): string | null {
  if (!cwd) return null;
  try {
    return realpathSync(cwd);
  } catch {
    return resolve(cwd);
  }
}

const PARENT_CHECKOUT_QUEUE_NOTICE =
  "Shared writable child is queued behind your active write turn on this checkout; end this turn so it can start, or use isolation:'worktree' for parallel writes.";
const OTHER_WRITER_QUEUE_NOTICE =
  "Queued behind another active writer on the same checkout directory.";

function describeCheckoutQueueWait(
  status: string,
  runtimeMode: string | undefined,
  childCwd: string | null,
  parentRuntimeMode: string,
  parentCwd: string | null,
  activeSiblingWriterCwds?: ReadonlySet<string>,
): { readonly waitingForCheckout: "parent_turn" | "other_writer"; readonly queueNotice: string } | undefined {
  if (status !== "queued" || runtimeMode === "read-only" || !childCwd) return undefined;
  if (parentRuntimeMode !== "read-only" && parentCwd && childCwd === parentCwd) {
    return { waitingForCheckout: "parent_turn", queueNotice: PARENT_CHECKOUT_QUEUE_NOTICE };
  }
  if (activeSiblingWriterCwds?.has(childCwd)) {
    return { waitingForCheckout: "other_writer", queueNotice: OTHER_WRITER_QUEUE_NOTICE };
  }
  return undefined;
}

const targetQuerySchema = z.strictObject({
  instanceId: text.exactOptional(),
  model: text.exactOptional(),
  offset: z.number().int().min(0).exactOptional(),
});
const argumentHints: Record<string, string> = {
  agent_spawn: 'Use {"prompt":"...","presetId":"...","deliverableRef":"...","target":{"instanceId":"...","model":"...","options":[{"id":"...","value":"..."}]}}. Omit presetId/target to inherit.',
  agent_ps: 'Use {} to list tasks or {"requestKey":"..."} for an exact lookup in this parent thread.',
  agent_read_result: 'Use {"handle":"d1"} with the handle returned by agent_spawn or agent_ps, not delegationId.',
  agent_follow_up: 'Use {"childThreadId":"...","commandId":"...","prompt":"...","deliveryMode":"queue|steer","expectedRunId":"...","selection":{"instanceId":"...","model":"..."},"deliverableRef":"..."}.',
  agent_read_thread: 'Use {"threadId":"...","view":"rounds","limit":10} or {"threadId":"...","view":"input","inputId":"..."} or omit view for runs.',
  agent_interrupt: 'First verify handle, title/taskSummary/deliverableRef, and boundRunId via agent_ps; then use {"handle":"d1","expectedRunId":"...","requestKey":"...","reason":"..."} to interrupt only that active Run.',
  agent_record_disposition: 'Use {"handle":"d1","disposition":"adopted|rejected|pending_review","basisInputId":"...","boardBlockId":"...","candidateRef":"...","note":"..."}.',
  handoff_read: 'Use {} to list responsibilities, or pass {"deliverableRef":"..."}, {"ownerThreadId":"..."} or {"includeCandidate":true} to inspect the authoritative candidate.',
  handoff_transfer: 'Use {"deliverableRef":"...","expectedVersion":0,"requestKey":"...","authorizationBasis":"...","fromThreadId":"...","toThreadId":"...","candidateBaseline":{...},"associatedDelegationIds":[...]}. Omit shared parent inputs from associatedInputIds when transferring only a subset of delegations.',
  agent_targets: 'Use {} for instances, {instanceId,offset?} for models or {instanceId,model} for options.',
  agent_presets: 'Use {} or {"view":"catalog"} to list, {"view":"crew","crewId":"..."} for crew, or {"view":"preset","presetId":"..."} for preset.',
};

function zodIssueField(error: z.ZodError): string | undefined {
  const issue = error.issues[0];
  if (!issue) return undefined;
  if (issue.code === "unrecognized_keys") {
    const firstKey = issue.keys[0];
    return [...issue.path.map(String), ...(firstKey ? [firstKey] : [])].join(".") || undefined;
  }
  return issue.path.map(String).join(".") || undefined;
}

const spawnArgsSchema = z.strictObject({
  presetId: text.exactOptional(),
  target: z.strictObject({
    instanceId: text,
    model: text,
    options: z.array(z.strictObject({
      id: text,
      value: z.union([z.string(), z.boolean()]),
    })).exactOptional(),
  }).exactOptional(),
  role: nonBlankText.exactOptional(),
  title: nonBlankText.exactOptional(),
  isolation: z.enum(["shared", "worktree"]).exactOptional(),
  runtimeMode: z.enum(RUNTIME_MODES).exactOptional(),
  interactionMode: z.enum(["default", "plan"]).exactOptional(),
  prompt: text,
  refs: z.array(text).exactOptional(),
  deliverableRef: text.exactOptional(),
  requestKey: text.exactOptional(),
});
const answerArgsSchema = z.object({
  handle: text,
  boundRunId: text,
  attemptId: text,
  requestId: text,
  answers: z.array(z.object({ id: text, values: z.array(text) })),
});
const readArgsSchema = z.strictObject({
  handle: text,
  boundRunId: text.exactOptional(),
});
const killArgsSchema = z.object({
  handle: text,
  reason: z.string().exactOptional(),
});
const interruptArgsSchema = z.strictObject({
  handle: text,
  expectedRunId: text,
  requestKey: text.exactOptional(),
  reason: z.string().exactOptional(),
});
const dispositionArgsSchema = recordDelegationDispositionBodySchema.extend({
  handle: text,
});
const psArgsSchema = z.strictObject({
  requestKey: text.exactOptional(),
  handle: text.exactOptional(),
  delegationId: text.exactOptional(),
  boundRunId: text.exactOptional(),
  includeTerminal: z.boolean().exactOptional(),
});

type Dependencies = {
  runDetails?: { queryRunDetails: QueryRunDetails; authorizeAgent: RuntimeStores["authorizeAgent"] };
  board: WorkingBoardStore;
  now: () => string;
  sessions: McpSessionRegistry;
  store: Pick<DelegationStore, "activeCaller" | "rootCollaborationEnabled">;
  facade: OrchestrationFacade;
  presets?: Pick<ExecutionPresetsService, "discoverCatalog">;
  handoff?: {
    readonly read: (
      threadId: string,
      query: HandoffReadQuery,
      caller?: { readonly callerKind: "agent" | "user"; readonly callerRunId?: string; readonly recheck?: () => void },
    ) => Promise<HandoffReadResponse>;
    readonly transfer: (
      threadId: string,
      body: HandoffTransferBody,
      caller?: {
        readonly callerKind: "agent" | "user";
        readonly callerRunId?: string;
        readonly verifiedDelegationIds?: ReadonlySet<string>;
        readonly onTargetsPresented?: (delegationIds: readonly string[]) => void;
        readonly recheck?: () => void;
      },
    ) => Promise<HandoffTransferResult>;
  };
};

export const reachable = isMcpReachable;

const detailedFacadeErrorCodes = new Set<OrchestrationFacadeErrorCode>([
  "skill_missing",
  "skill_unreadable",
  "preset_missing",
  "preset_forbidden",
]);

function reject(
  code: OrchestrationFacadeErrorCode,
  hint?: string,
  diagnostics?: OrchestrationFacadeDiagnostics,
): never {
  throw new ToolError(code, hint, undefined, diagnostics);
}

export class ToolError extends Error {
  readonly code: string;

  readonly hint: string | undefined;
  readonly field: string | undefined;
  readonly diagnostics: OrchestrationFacadeDiagnostics | undefined;

  constructor(code: string, hint?: string, field?: string, diagnostics?: OrchestrationFacadeDiagnostics) {
    super(code);
    this.code = code;
    this.hint = hint;
    this.field = field;
    this.diagnostics = diagnostics;
  }
}

export function createOrchestrationHandler(deps: Dependencies) {
  const { sessions, store, facade } = deps;
  const MAX_VERIFIED_RUNS = 256;
  const verifiedDelegationsByRun = new Map<string, Set<string>>();
  const verificationKey = (threadId: string, runId: string) => `${threadId}:${runId}`;
  const recordVerifiedDelegations = (threadId: string, runId: string, ids: Iterable<string>) => {
    const collected = [...ids];
    if (!collected.length) return;
    const key = verificationKey(threadId, runId);
    let set = verifiedDelegationsByRun.get(key);
    if (!set) {
      if (verifiedDelegationsByRun.size >= MAX_VERIFIED_RUNS) {
        const oldest = verifiedDelegationsByRun.keys().next().value;
        if (oldest !== undefined) verifiedDelegationsByRun.delete(oldest);
      }
      set = new Set<string>();
      verifiedDelegationsByRun.set(key, set);
    }
    for (const id of collected) set.add(id);
  };
  return async (token: string, name: string, args: unknown, rpcId?: string | number) => {
    const session = sessions.lookup(token) ?? reject("caller_not_authorized");
    const { threadId: parentThreadId, providerSessionId, instanceId } = session;
    if (name === "agent_query_run_details") {
      const access = deps.runDetails;
      if (!access || !providerSessionId) reject("caller_not_authorized");
      const query = runDetailsQuerySchema.safeParse(args);
      if (!query.success) throw new ToolError("invalid_arguments",
        'Use {"by":"command|thread|input|run","id":"...","limit":100} with optional cursor, limit 1–500.');
      const caller = { threadId: parentThreadId, instanceId, providerSessionId };
      const authorize = () => {
        if (sessions.lookup(token) !== session) reject("caller_not_authorized");
        const scope = access.authorizeAgent(caller);
        if ((session.scope === "board") !== (scope.rootId !== parentThreadId) ||
            (session.scope === "parent" && !store.rootCollaborationEnabled(parentThreadId))) reject("caller_not_authorized");
        return scope;
      };
      try {
        let scope = authorize();
        const { runId, attemptId } = scope;
        const recheck = () => {
          scope = authorize();
          if (scope.runId !== runId || scope.attemptId !== attemptId) reject("caller_not_authorized");
        };
        // A time-bounded reference to another thread is not a grant to inspect its whole ledger.
        const page = await access.queryRunDetails(query.data, query.data.cursor, query.data.limit, {
          key: JSON.stringify([session.sessionKey, runId, attemptId]),
          threadId: parentThreadId,
          canRead: id => id === parentThreadId || (session.scope === "parent" && scope.members.has(id)),
          recheck,
        });
        recheck();
        return page;
      } catch (cause) {
        if (cause instanceof BoardError) reject("caller_not_authorized");
        if (cause instanceof RuntimeError && cause.code === "Run:NotFound") reject("not_found");
        throw cause;
      }
    }
    if (name === "board_read" || name === "board_write") {
      if (providerSessionId === undefined) reject("caller_not_authorized");
      const caller = { threadId: parentThreadId, instanceId, providerSessionId };
      try {
        if (name === "board_read") {
          const query = boardReadSchema.safeParse(args);
          if (!query.success) reject("invalid_arguments");
          return deps.board.read(caller, query.data);
        }
        const input = boardWriteSchema.safeParse(args);
        if (!input.success) reject("invalid_arguments");
        return deps.board.write(caller, input.data, deps.now());
      } catch (error) {
        if (error instanceof BoardError) throw new ToolError(error.code);
        throw error;
      }
    }
    if (name === "handoff_read" || name === "handoff_transfer") {
      if (session.scope !== "root" && session.scope !== "parent") reject("caller_not_authorized");
      if (providerSessionId === undefined || sessions.lookup(token) !== session) reject("caller_not_authorized");
      if (store.rootCollaborationEnabled(parentThreadId) === undefined) reject("caller_not_authorized");
      const caller = store.activeCaller(parentThreadId, providerSessionId, instanceId);
      if (!caller || caller.context.selection.instanceId !== instanceId) reject("caller_not_authorized");
      if (!deps.handoff) reject("not_found");
      const recheck = () => {
        if (sessions.lookup(token) !== session) reject("caller_not_authorized");
        if (store.rootCollaborationEnabled(parentThreadId) === undefined) reject("caller_not_authorized");
        const current = store.activeCaller(parentThreadId, providerSessionId, instanceId);
        if (!current || current.runId !== caller.runId || current.context.selection.instanceId !== instanceId) {
          reject("caller_not_authorized");
        }
      };
      const agentCaller = { callerKind: "agent" as const, callerRunId: caller.runId, recheck };
      try {
        if (name === "handoff_read") {
          const parsed = handoffReadQuerySchema.safeParse(args ?? {});
          if (!parsed.success) {
            throw new ToolError("invalid_arguments", argumentHints.handoff_read, zodIssueField(parsed.error));
          }
          const result = await deps.handoff.read(parentThreadId, parsed.data, agentCaller);
          recheck();
          return result;
        }
        const parsed = handoffTransferBodySchema.safeParse(args);
        if (!parsed.success) {
          throw new ToolError("invalid_arguments", argumentHints.handoff_transfer, zodIssueField(parsed.error));
        }
        const presentedDelegationIds: string[] = [];
        const verifiedDelegationIds = verifiedDelegationsByRun.get(verificationKey(parentThreadId, caller.runId));
        const result = await deps.handoff.transfer(parentThreadId, parsed.data, {
          ...agentCaller,
          ...(verifiedDelegationIds && { verifiedDelegationIds }),
          onTargetsPresented: ids => { presentedDelegationIds.push(...ids); },
        });
        recheck();
        if (presentedDelegationIds.length > 0) {
          recordVerifiedDelegations(parentThreadId, caller.runId, presentedDelegationIds);
        }
        return result;
      } catch (error) {
        if (error instanceof RuntimeError) {
          const code = error.code === "Thread:NotFound"
            ? "not_found"
            : error.code === "Thread:ReadOnly"
              ? "caller_not_authorized"
              : error.code;
          throw new ToolError(code);
        }
        throw error;
      }
    }
    if (name === "agent_read_thread" && (session.scope === "board" || session.scope === "root")) {
      if (providerSessionId === undefined || sessions.lookup(token) !== session) reject("caller_not_authorized");
      if (session.scope === "root" && store.rootCollaborationEnabled(parentThreadId) === undefined) {
        reject("caller_not_authorized");
      }
      const caller = store.activeCaller(parentThreadId, providerSessionId, instanceId);
      if (!caller || caller.context.selection.instanceId !== instanceId) reject("caller_not_authorized");
      const parsed = threadSegmentQuerySchema.safeParse(args);
      if (!parsed.success) {
        throw new ToolError("invalid_arguments", argumentHints.agent_read_thread, zodIssueField(parsed.error));
      }
      const targetThreadId = parsed.data.threadId;
      if (session.scope === "board") {
        // Managed child members may strictly self-read only; cross-thread reads are always forbidden.
        if (targetThreadId !== parentThreadId) reject("caller_not_authorized");
      } else if (targetThreadId !== parentThreadId && !facade.isAuthorizedReference(parentThreadId, targetThreadId)) {
        reject("caller_not_authorized");
      }
      const scopedCaller = {
        parentThreadId,
        parentRunId: caller.runId,
        recheck() {
          if (sessions.lookup(token) !== session) reject("caller_not_authorized");
          if (session.scope === "root" && store.rootCollaborationEnabled(parentThreadId) === undefined) {
            reject("caller_not_authorized");
          }
          const current = store.activeCaller(parentThreadId, providerSessionId, instanceId);
          if (!current || current.runId !== caller.runId || current.context.selection.instanceId !== instanceId) {
            reject("caller_not_authorized");
          }
        },
      };
      try {
        return await facade.readThreadSegment(scopedCaller, parsed.data);
      } catch (error) {
        if (error instanceof RuntimeError) {
          throw new ToolError(error.code === "Thread:NotFound" ? "not_found" : error.code);
        }
        if (error instanceof OrchestrationFacadeError) {
          reject(error.code);
        }
        throw error;
      }
    }
    if (session.scope !== "parent") reject("caller_not_authorized");
    function authorize() {
      if (providerSessionId === undefined || sessions.lookup(token) !== session) reject("caller_not_authorized");
      const enabled = store.rootCollaborationEnabled(parentThreadId);
      if (enabled === undefined) reject("slot_or_depth_limit");
      if (!enabled) reject("caller_not_authorized");
      const caller = store.activeCaller(parentThreadId, providerSessionId, instanceId);
      if (!caller || caller.context.selection.instanceId !== instanceId) reject("caller_not_authorized");
      return caller;
    }
    const { runId: parentRunId, attemptId, context } = authorize();
    function recheck() {
      if (authorize().runId !== parentRunId) reject("caller_not_authorized");
    }
    try {
      if (name === "agent_targets") {
        const { instanceId: filter, model, offset } = targetQuerySchema.parse(args);
        if ((!filter && (model || offset !== undefined)) || (model && offset !== undefined))
          throw new ToolError("invalid_arguments", argumentHints.agent_targets, filter ? "offset" : "instanceId");
        const targets = await facade.listTargets(false, context.policy.runtimeMode, filter && model ? { instanceId: filter, model } : undefined);
        recheck();
        const start = offset ?? 0;
        const end = start + (filter ? 20 : 3);
        return targets.filter(t => !filter || t.instanceId === filter).map(({ models, ...instance }) => ({
          ...instance,
          modelCount: models.length,
          models: model ? models.filter(m => m.slug === model)
            : models.slice(start, end).map(({ slug, isDefault }) => ({ slug, isDefault })),
          ...(!model && end < models.length && { nextOffset: end }),
        }));
      }
      if (name === "agent_spawn") {
        const input = spawnArgsSchema.parse(args);
        const receipt = await facade.spawn(
          { parentThreadId, parentRunId, instanceId, context, recheck },
          input,
        );
        const childRuntimeMode = input.runtimeMode ?? context.policy.runtimeMode;
        const childCwd = normalizeCheckoutCwd(
          receipt.checkout?.root ?? receipt.adoption?.cwd ?? (input.isolation === "worktree" ? null : context.policy.cwd),
        );
        const queueWait = describeCheckoutQueueWait(
          receipt.status,
          childRuntimeMode,
          childCwd,
          context.policy.runtimeMode,
          normalizeCheckoutCwd(context.policy.cwd),
        );
        return {
          ...receipt,
          ...(queueWait && queueWait),
          readResult: { name: "agent_read_result", arguments: { handle: receipt.handle } },
        };
      }
      const parent = { parentThreadId, parentRunId, recheck };
      if (name === "agent_follow_up") {
        const parsed = followUpBodySchema.safeParse(args);
        if (!parsed.success) {
          throw new ToolError("invalid_arguments", argumentHints.agent_follow_up, zodIssueField(parsed.error));
        }
        return await facade.sendFollowUp(parent, parsed.data);
      }
      if (name === "agent_read_thread") {
        const parsed = threadSegmentQuerySchema.safeParse(args);
        if (!parsed.success) {
          throw new ToolError("invalid_arguments", argumentHints.agent_read_thread, zodIssueField(parsed.error));
        }
        const segment = await facade.readThreadSegment(parent, parsed.data);
        if (parsed.data.threadId !== parentThreadId && !parsed.data.view && facade.ownsChild(parentThreadId, parsed.data.threadId)) {
          const detail = await facade.readMemberDetail(parent, parsed.data.threadId);
          if (!detail.readable) reject("caller_not_authorized");
          return { ...segment, member: detail.member, memberRuns: detail.runs };
        }
        return segment;
      }
      if (name === "agent_ps") {
        const query = psArgsSchema.parse(args);
        const { items } = facade.list(parentThreadId, query);
        const match = query.requestKey !== undefined ? items[0] : undefined;
        if (query.requestKey !== undefined && !match) {
          await facade.recheckParent(parent);
          return [];
        }
        const directory = await facade.listMembers(parent, {
          ...(match && { childThreadId: match.childThreadId }),
          ...(query.includeTerminal !== undefined && { includeTerminal: query.includeTerminal }),
        });
        const membersByChild = new Map(directory.members.map(member => [member.childThreadId, member]));
        if (match && !membersByChild.has(match.childThreadId)) return [];
        recheck();
        recordVerifiedDelegations(parentThreadId, parentRunId, items.map(row => row.id));
        const parentCwd = normalizeCheckoutCwd(context.policy.cwd);
        const checkoutsById = new Map(items.map(row => [row.id, facade.checkout(row.childThreadId, row.boundRunId)]));
        const activeSiblingWriterCwds = new Set<string>();
        for (const row of items) {
          if (row.runtimeMode === "read-only") continue;
          if (row.status !== "starting" && row.status !== "running" && row.status !== "blocked") continue;
          const cwd = normalizeCheckoutCwd(checkoutsById.get(row.id)?.root ?? row.adoption?.cwd);
          if (cwd) activeSiblingWriterCwds.add(cwd);
        }
        return items.map(row => {
          const member = membersByChild.get(row.childThreadId);
          const canFollowUp = member ? row.canFollowUp !== false && member.reuse.canFollowUp : row.canFollowUp;
          const rowCheckout = checkoutsById.get(row.id);
          const rowCwd = normalizeCheckoutCwd(rowCheckout?.root ?? row.adoption?.cwd);
          const queueWait = describeCheckoutQueueWait(
            row.status,
            row.runtimeMode,
            rowCwd,
            context.policy.runtimeMode,
            parentCwd,
            activeSiblingWriterCwds,
          );
          const checkoutWriterBlocked = row.runtimeMode !== "read-only" && facade.isWriterBlocked(rowCheckout?.root ?? row.adoption?.cwd);
          return {
            ...(query.requestKey !== undefined && { requestKey: query.requestKey }),
            delegationId: row.id, consumptionState: row.consumptionState, errorCode: row.errorCode,
            recoveryPhase: classifyDelegationRecoveryPhase(row),
            readAt: row.readAt,
            consumedAt: row.consumedAt,
            ...(row.resultDisposition && { resultDisposition: row.resultDisposition }),
            handle: row.handle, role: row.role, title: row.title,
            ...(row.deliverableRef && { deliverableRef: row.deliverableRef }),
            ...(row.taskSummary && { taskSummary: row.taskSummary }),
            status: row.status,
            ...(checkoutWriterBlocked && { checkoutWriterBlocked: true }),
            ...(queueWait && queueWait),
            requestedTarget: row.requestedTarget,
            actualTarget: row.actualTarget,
            ...(row.presetId && { presetId: row.presetId }),
            ...(row.presetSource && { presetSource: row.presetSource }),
            ...(row.adoption && { adoption: row.adoption }),
            childThreadId: row.childThreadId, followUpInputId: row.followUpInputId, boundRunId: row.boundRunId,
            runtimeMode: row.runtimeMode, canFollowUp, readOnly: row.readOnly,
            checkout: rowCheckout,
            pendingRequests: agentRequests(row),
            resultReady: row.resultReady,
            elapsedMs: row.elapsedMs,
            ...(row.blockedReason !== null && { blockedReason: row.blockedReason }),
            ...(member && {
              memberDisplayName: member.displayName,
              reuse: member.reuse,
              ...(member.corrections !== undefined && { corrections: member.corrections }),
            }),
          };
        });
      }
      if (name === "agent_answer") {
        const { answers, ...key } = answerArgsSchema.parse(args);
        if (new Set(answers.map(item => item.id)).size !== answers.length) reject("invalid_arguments");
        return await facade.answer(parent, { ...key, answers: Object.fromEntries(answers.map(item => [item.id, item.values])) });
      }
      if (name === "agent_kill") {
        const { handle } = killArgsSchema.parse(args);
        return await facade.cancel(parentThreadId, { handle });
      }
      if (name === "agent_interrupt") {
        const { handle, expectedRunId, requestKey, reason } = interruptArgsSchema.parse(args);
        return await facade.interrupt(parent, { handle }, {
          expectedRunId,
          ...(requestKey !== undefined && { requestKey }),
          ...(reason !== undefined && { reason }),
        });
      }
      if (name === "agent_record_disposition") {
        const parsed = dispositionArgsSchema.safeParse(args);
        if (!parsed.success) {
          throw new ToolError("invalid_arguments", argumentHints.agent_record_disposition, zodIssueField(parsed.error));
        }
        const { handle, ...body } = parsed.data;
        return await facade.recordDisposition(parent, { handle }, body);
      }
      if (name === "agent_presets") {
        const parsed = presetCatalogQuerySchema.safeParse(args);
        if (!parsed.success) {
          throw new ToolError("invalid_arguments", argumentHints.agent_presets, zodIssueField(parsed.error));
        }
        if (!deps.presets) reject("not_found");
        const catalog = await deps.presets.discoverCatalog(parsed.data, context.projectId);
        recheck();
        return catalog;
      }
      if (name !== "agent_read_result") reject("invalid_arguments");
      const { handle, boundRunId } = readArgsSchema.parse(args);
      return await facade.readResult(
        parentThreadId,
        { handle, ...(boundRunId !== undefined && { boundRunId }) },
        {
          parentRunId, recheck,
          ...(attemptId && { parentAttemptId: attemptId }),
          // Scope replay to this mount; never persist bearer tokens or client-supplied RPC strings.
          ...(rpcId !== undefined && { readKey: createHash("sha256")
            .update(JSON.stringify([session.sessionKey, parentRunId, attemptId, rpcId])).digest("hex") }),
        },
      );
    } catch (error) {
      if (error instanceof z.ZodError && Object.hasOwn(argumentHints, name)) {
        throw new ToolError("invalid_arguments", argumentHints[name], zodIssueField(error));
      }
      if (error instanceof RuntimeError) {
        const hint = error.code === "Runtime:PolicyNotAllowed" && error.referenceId && error.referenceId !== error.code
          ? error.referenceId
          : undefined;
        throw new ToolError(
          error.code === "Thread:NotFound" ? "not_found" : error.code,
          hint,
        );
      }
      if (error instanceof OrchestrationFacadeError) {
        const hasMessage = error.message !== "" && error.message !== error.code;
        const includeDetails = error.diagnostics !== undefined || (detailedFacadeErrorCodes.has(error.code) && hasMessage);
        reject(
          error.code,
          includeDetails && hasMessage ? error.message : undefined,
          error.diagnostics,
        );
      }
      throw error;
    }
  };
}
