import { agentRequests } from "../runtime/child-decisions.ts";
import { Schema, SchemaIssue } from "effect";
import { RuntimeError } from "../shared/runtime-errors.ts";
import { BoardError, type WorkingBoardStore } from "../shared/ports/working-board.ts";
import { boardReadSchema, boardWriteSchema, RUNTIME_MODES, followUpBodySchema, presetCatalogQuerySchema, threadSegmentQuerySchema } from "@workloom/contracts";
import type { ExecutionPresetsService } from "../runtime/execution-presets.ts";
import type { ProviderRegistry } from "../providers/provider-registry.ts";
import type { createDelegationKernel } from "../runtime/delegation-kernel.ts";
import {
  createOrchestrationFacade,
  isMcpReachable,
  OrchestrationFacadeError,
  type OrchestrationFacade,
  type OrchestrationFacadeDiagnostics,
  type OrchestrationFacadeErrorCode,
} from "../runtime/orchestration-facade.ts";
import type { DelegationRecord, DelegationStore } from "../shared/ports/delegations.ts";
import type { McpSessionRegistry } from "./mcp-session-registry.ts";

const text = Schema.NonEmptyString;
const targetQuery = Schema.Struct({
  instanceId: Schema.optionalKey(text), model: Schema.optionalKey(text),
  offset: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
});
const strict = { onExcessProperty: "error" } as const;
const argumentHints: Record<string, string> = {
  agent_spawn: 'Use {"prompt":"...","presetId":"...","target":{"instanceId":"...","model":"...","options":[{"id":"...","value":"..."}]}}. Omit presetId/target to inherit.',
  agent_ps: 'Use {} to list tasks or {"requestKey":"..."} for an exact lookup in this parent thread.',
  agent_read_result: 'Use {"handle":"d1"} with the handle returned by agent_spawn or agent_ps, not delegationId.',
  agent_targets: 'Use {} for instances, {instanceId,offset?} for models or {instanceId,model} for options.',
  agent_presets: 'Use {} or {"view":"catalog"} to list, {"view":"crew","crewId":"..."} for crew, or {"view":"preset","presetId":"..."} for preset.',
};
const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1();

const spawnArgs = Schema.Struct({
  presetId: Schema.optionalKey(text),
  target: Schema.optionalKey(Schema.Struct({
    instanceId: text, model: text,
    options: Schema.optionalKey(Schema.Array(Schema.Struct({ id: text, value: Schema.Union([Schema.String, Schema.Boolean]) }))),
  })),
  role: Schema.optionalKey(Schema.String.check(Schema.isPattern(/\S/))),
  title: Schema.optionalKey(Schema.String.check(Schema.isPattern(/\S/))),
  isolation: Schema.optionalKey(Schema.Literals(["shared", "worktree"])),
  runtimeMode: Schema.optionalKey(Schema.Literals(RUNTIME_MODES)),
  interactionMode: Schema.optionalKey(Schema.Literals(["default", "plan"])),
  prompt: text, refs: Schema.optionalKey(Schema.Array(text)), requestKey: Schema.optionalKey(text),
});
const answerArgs = Schema.Struct({
  handle: text, boundRunId: text, attemptId: text, requestId: text,
  answers: Schema.Array(Schema.Struct({ id: text, values: Schema.Array(text) })),
});
const readArgs = Schema.Struct({ handle: text, boundRunId: Schema.optionalKey(text) });
const killArgs = Schema.Struct({ handle: text, reason: Schema.optionalKey(Schema.String) });
const psArgs = Schema.Struct({
  requestKey: Schema.optionalKey(text),
  handle: Schema.optionalKey(text), delegationId: Schema.optionalKey(text), boundRunId: Schema.optionalKey(text),
  includeTerminal: Schema.optionalKey(Schema.Boolean) });

type Dependencies = { board: WorkingBoardStore; now: () => string } & (
  | {
    sessions: McpSessionRegistry;
    store: Pick<DelegationStore, "activeCaller" | "rootCollaborationEnabled">;
    facade: OrchestrationFacade;
    presets?: Pick<ExecutionPresetsService, "discoverCatalog">;
  }
  | {
    sessions: McpSessionRegistry;
    store: Pick<DelegationStore, "activeCaller" | "rootCollaborationEnabled">;
    kernel: ReturnType<typeof createDelegationKernel>;
    providers: Pick<typeof ProviderRegistry.Service, "resolveAdapter" | "resolveModel" | "listSnapshots">;
    readBody: (row: DelegationRecord) => Promise<string | undefined>;
    presets?: Pick<ExecutionPresetsService, "discoverCatalog">;
  });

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
  const { sessions, store } = deps;
  const facade = "facade" in deps
    ? deps.facade
    : createOrchestrationFacade({
      kernel: deps.kernel,
      providers: deps.providers,
      readBody: deps.readBody,
      now: deps.now,
    });
  return async (token: string, name: string, args: unknown) => {
    const session = sessions.lookup(token) ?? reject("caller_not_authorized");
    const { threadId: parentThreadId, providerSessionId, instanceId } = session;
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
    const { runId: parentRunId, context } = authorize();
    function recheck() {
      if (authorize().runId !== parentRunId) reject("caller_not_authorized");
    }
    try {
      if (name === "agent_targets") {
        const { instanceId: filter, model, offset } = Schema.decodeUnknownSync(targetQuery, strict)(args);
        if ((!filter && (model || offset !== undefined)) || (model && offset !== undefined))
          throw new ToolError("invalid_arguments", argumentHints.agent_targets, filter ? "offset" : "instanceId");
        const targets = await facade.listTargets(false, context.policy.runtimeMode);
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
        const input = Schema.decodeUnknownSync(spawnArgs, strict)(args);
        const receipt = await facade.spawn(
          { parentThreadId, parentRunId, instanceId, context, recheck },
          input,
        );
        return { ...receipt, readResult: { name: "agent_read_result", arguments: { handle: receipt.handle } } };
      }
      const parent = { parentThreadId, parentRunId, recheck };
      if (name === "agent_follow_up") {
        const parsed = followUpBodySchema.safeParse(args);
        if (!parsed.success) reject("invalid_arguments");
        return await facade.sendFollowUp(parent, parsed.data);
      }
      if (name === "agent_read_thread") {
        const parsed = threadSegmentQuerySchema.safeParse(args);
        if (!parsed.success) reject("invalid_arguments");
        const segment = await facade.readThreadSegment(parent, parsed.data);
        if (parsed.data.threadId !== parentThreadId && !parsed.data.view) {
          const detail = await facade.readMemberDetail(parent, parsed.data.threadId);
          if (!detail.readable) reject("caller_not_authorized");
          return { ...segment, member: detail.member, memberRuns: detail.runs };
        }
        return segment;
      }
      if (name === "agent_ps") {
        const query = Schema.decodeUnknownSync(psArgs, strict)(args);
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
        return items.map(row => {
          const member = membersByChild.get(row.childThreadId);
          const canFollowUp = member ? row.canFollowUp !== false && member.reuse.canFollowUp : row.canFollowUp;
          return {
            ...(query.requestKey !== undefined && { requestKey: query.requestKey }),
            delegationId: row.id, consumptionState: row.consumptionState, errorCode: row.errorCode,
            handle: row.handle, role: row.role, title: row.title,
            status: row.status,
            requestedTarget: row.requestedTarget,
            actualTarget: row.actualTarget,
            ...(row.presetId && { presetId: row.presetId }),
            ...(row.presetSource && { presetSource: row.presetSource }),
            ...(row.adoption && { adoption: row.adoption }),
            childThreadId: row.childThreadId, followUpInputId: row.followUpInputId, boundRunId: row.boundRunId,
            runtimeMode: row.runtimeMode, canFollowUp, readOnly: row.readOnly,
            checkout: facade.checkout(row.childThreadId, row.boundRunId),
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
        const { answers, ...key } = Schema.decodeUnknownSync(answerArgs)(args);
        if (new Set(answers.map(item => item.id)).size !== answers.length) reject("invalid_arguments");
        return await facade.answer(parent, { ...key, answers: Object.fromEntries(answers.map(item => [item.id, item.values])) });
      }
      if (name === "agent_kill") {
        const { handle } = Schema.decodeUnknownSync(killArgs)(args);
        return await facade.cancel(parentThreadId, { handle });
      }
      if (name === "agent_presets") {
        const parsed = presetCatalogQuerySchema.safeParse(args);
        if (!parsed.success) {
          const field = parsed.error.issues[0]?.path.join(".") || undefined;
          throw new ToolError("invalid_arguments", argumentHints.agent_presets, field);
        }
        if (!deps.presets) reject("not_found");
        const catalog = await deps.presets.discoverCatalog(parsed.data, context.projectId);
        recheck();
        return catalog;
      }
      if (name !== "agent_read_result") reject("invalid_arguments");
      const { handle, boundRunId } = Schema.decodeUnknownSync(readArgs, strict)(args);
      return await facade.readResult(
        parentThreadId,
        { handle, ...(boundRunId !== undefined && { boundRunId }) },
        { parentRunId, recheck },
      );
    } catch (error) {
      if (Schema.isSchemaError(error) && Object.hasOwn(argumentHints, name)) {
        const field = formatIssues(error.issue).issues[0]?.path?.join(".");
        throw new ToolError("invalid_arguments", argumentHints[name], field || undefined);
      }
      if (error instanceof RuntimeError) throw new ToolError(error.code === "Thread:NotFound" ? "not_found" : error.code);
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
