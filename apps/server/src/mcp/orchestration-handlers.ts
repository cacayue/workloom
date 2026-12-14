import { agentRequests } from "../runtime/child-decisions.ts";
import { Schema } from "effect";
import { RuntimeError } from "../shared/runtime-errors.ts";
import { RUNTIME_MODES, followUpBodySchema, threadSegmentQuerySchema, type OrchestrationErrorCode } from "@workloom/contracts";
import type { ProviderRegistry } from "../providers/provider-registry.ts";
import type { createDelegationKernel } from "../runtime/delegation-kernel.ts";
import {
  createOrchestrationFacade,
  isMcpReachable,
  OrchestrationFacadeError,
  type OrchestrationFacade,
} from "../runtime/orchestration-facade.ts";
import type { DelegationRecord, DelegationStore } from "../shared/ports/delegations.ts";
import type { McpSessionRegistry } from "./mcp-session-registry.ts";

const text = Schema.NonEmptyString;
const spawnArgs = Schema.Struct({
  target: Schema.optionalKey(Schema.Struct({
    instanceId: text, model: text,
    options: Schema.optionalKey(Schema.Array(Schema.Struct({ id: text, value: Schema.Union([Schema.String, Schema.Boolean]) }))),
  })),
  role: Schema.optionalKey(Schema.String.check(Schema.isPattern(/\S/))),
  title: Schema.optionalKey(Schema.String.check(Schema.isPattern(/\S/))),
  isolation: Schema.optionalKey(Schema.Literals(["shared", "worktree"])),
  writeScope: Schema.optionalKey(Schema.Literals(["read-only", "workspace-write"])),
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
  handle: Schema.optionalKey(text), delegationId: Schema.optionalKey(text), boundRunId: Schema.optionalKey(text),
  includeTerminal: Schema.optionalKey(Schema.Boolean) });

type Dependencies =
  | {
    sessions: McpSessionRegistry;
    store: Pick<DelegationStore, "activeCaller" | "rootCollaborationEnabled">;
    facade: OrchestrationFacade;
  }
  | {
    sessions: McpSessionRegistry;
    store: Pick<DelegationStore, "activeCaller" | "rootCollaborationEnabled">;
    kernel: ReturnType<typeof createDelegationKernel>;
    providers: Pick<typeof ProviderRegistry.Service, "resolveAdapter" | "resolveModel" | "listSnapshots">;
    readBody: (row: DelegationRecord) => Promise<string | undefined>;
    now: () => string;
  };

export const reachable = isMcpReachable;

function reject(code: OrchestrationErrorCode | "caller_not_authorized" | "not_found" | "invalid_arguments" | "request_key_conflict"): never {
  throw new ToolError(code);
}

export class ToolError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.code = code;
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
    const { parentThreadId, providerSessionId, instanceId } = session;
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
        const targets = await facade.listTargets();
        recheck();
        return targets;
      }
      if (name === "agent_spawn") {
        const parsed = Schema.decodeUnknownSync(spawnArgs)(args);
        return await facade.spawn(
          { parentThreadId, parentRunId, instanceId, context, recheck },
          parsed,
        );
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
        return await facade.readThreadSegment(parent, parsed.data);
      }
      if (name === "agent_ps") {
        const query = Schema.decodeUnknownSync(psArgs)(args);
        const { items } = facade.list(parentThreadId, query);
        return items.map(row => ({
          delegationId: row.id, consumptionState: row.consumptionState, errorCode: row.errorCode,
          handle: row.handle, role: row.role, title: row.title,
          status: row.status,
          requestedTarget: row.requestedTarget,
          actualTarget: row.actualTarget,
          childThreadId: row.childThreadId, followUpInputId: row.followUpInputId, boundRunId: row.boundRunId,
          writeScope: row.writeScope, canFollowUp: row.canFollowUp, readOnly: row.readOnly,
          checkout: facade.checkout(row.childThreadId, row.boundRunId),
          pendingRequests: agentRequests(row),
          resultReady: row.resultReady,
          elapsedMs: row.elapsedMs,
          ...(row.blockedReason !== null && { blockedReason: row.blockedReason }),
        }));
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
      if (name !== "agent_read_result") reject("invalid_arguments");
      const { handle, boundRunId } = Schema.decodeUnknownSync(readArgs)(args);
      return await facade.readResult(
        parentThreadId,
        { handle, ...(boundRunId !== undefined && { boundRunId }) },
        { parentRunId, recheck },
      );
    } catch (error) {
      if (error instanceof RuntimeError) throw new ToolError(error.code === "Thread:NotFound" ? "not_found" : error.code);
      if (error instanceof OrchestrationFacadeError) reject(error.code);
      throw error;
    }
  };
}
