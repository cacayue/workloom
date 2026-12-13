import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { access, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { Effect, Schema } from "effect";
import type { OrchestrationErrorCode, ProviderCapabilities } from "@workloom/contracts";
import type { ProviderRegistry } from "../providers/provider-registry.ts";
import type { createDelegationKernel } from "../runtime/delegation-kernel.ts";
import { resolveDelegationReadOnlyPolicy } from "../runtime/policy-resolver.ts";
import { captureWorktreeFingerprint } from "../runtime/worktree-fingerprint.ts";
import type { DelegationRecord, DelegationStore } from "../shared/ports/delegations.ts";
import type { McpSessionRegistry } from "./mcp-session-registry.ts";

const text = Schema.NonEmptyString;
const spawnArgs = Schema.Struct({
  target: Schema.Struct({
    instanceId: text, model: text,
    options: Schema.optionalKey(Schema.Array(Schema.Struct({ id: text, value: Schema.Union([Schema.String, Schema.Boolean]) }))),
  }),
  prompt: text, refs: Schema.optionalKey(Schema.Array(text)), requestKey: Schema.optionalKey(text),
});
const readArgs = Schema.Struct({ handle: text, boundRunId: Schema.optionalKey(text) });
const killArgs = Schema.Struct({ handle: text, reason: Schema.optionalKey(Schema.String) });
const psArgs = Schema.Struct({ includeTerminal: Schema.optionalKey(Schema.Boolean) });

interface Dependencies {
  sessions: McpSessionRegistry;
  store: Pick<DelegationStore, "activeCaller" | "isRoot">;
  kernel: ReturnType<typeof createDelegationKernel>;
  providers: Pick<typeof ProviderRegistry.Service, "resolveAdapter" | "resolveModel">;
  readBody: (row: DelegationRecord) => Promise<string | undefined>;
  now: () => string;
}

export function reachable(capabilities: ProviderCapabilities) {
  return capabilities.supportsMcpConfig === true && capabilities.mcpToolsReachable === true;
}

function reject(code: OrchestrationErrorCode | "caller_not_authorized" | "not_found" | "invalid_arguments" | "request_key_conflict"): never {
  throw new ToolError(code);
}

export class ToolError extends Error {}

async function validateRefs(cwd: string, refs: readonly string[]) {
  if (!refs.length) return;
  try {
    const root = await realpath(cwd);
    for (const ref of refs) {
      const path = await realpath(resolve(root, ref));
      const rel = relative(root, path);
      if (isAbsolute(ref) || isAbsolute(rel) || rel === ".." || rel.startsWith(".." + sep) || !(await stat(path)).isFile())
        reject("artifact_unreadable");
      await access(path, constants.R_OK);
    }
  } catch { reject("artifact_unreadable"); }
}

function brief(row: DelegationRecord) {
  return { handle: row.shortHandle, status: row.status, requestedTarget: row.requestedTarget, actualTarget: row.actualTarget };
}

export function createOrchestrationHandler({ sessions, store, kernel, providers, readBody, now }: Dependencies) {
  return async (token: string, name: string, args: unknown) => {
    const session = sessions.lookup(token) ?? reject("caller_not_authorized");
    const { parentThreadId, providerSessionId, instanceId } = session;
    function authorize() {
      if (providerSessionId === undefined || sessions.lookup(token) !== session) reject("caller_not_authorized");
      if (!store.isRoot(parentThreadId)) reject("slot_or_depth_limit");
      const caller = store.activeCaller(parentThreadId, providerSessionId, instanceId);
      if (!caller || caller.context.selection.instanceId !== instanceId) reject("caller_not_authorized");
      return caller;
    }
    const { runId: parentRunId, context } = authorize();
    function recheck() {
      if (authorize().runId !== parentRunId) reject("caller_not_authorized");
    }
    if (name === "agent_spawn") {
      const { target, prompt, refs = [], requestKey } = Schema.decodeUnknownSync(spawnArgs)(args);
      const resolveAdapter = (id: string) => Effect.runPromise(providers.resolveAdapter(id)).catch(() => reject("driver_not_registered"));
      const child = await resolveAdapter(target.instanceId);
      const parent = await resolveAdapter(instanceId);
      if (!reachable(await Effect.runPromise(parent.getCapabilities()).catch(() => reject("mcp_unavailable"))))
        reject("mcp_unavailable");
      const capabilities = await Effect.runPromise(child.getCapabilities()).catch(() => reject("scope_not_enforceable"));
      const { selection } = await providers.resolveModel(target).catch(() => reject("driver_not_registered"));
      if (selection.instanceId !== target.instanceId || selection.model !== target.model) reject("driver_not_registered");
      const policy = resolveDelegationReadOnlyPolicy({
        parentRuntimeMode: context.policy.runtimeMode, cwd: context.policy.cwd, capabilities,
        selectedOptions: [...(target.options ?? []), ...(selection.options ?? [])],
      });
      await validateRefs(policy.cwd, refs);
      const before = await captureWorktreeFingerprint(policy.cwd);
      const payloadHash = createHash("sha256").update(JSON.stringify({ target, prompt, refs })).digest("hex");
      recheck();
      try {
        const { delegation } = kernel.admit({
          parentThreadId, parentRunId, requestKey: requestKey ?? randomUUID(), payloadHash,
          requestedTarget: target, firstContext: { ...context, selection, policy },
          prompt: refs.length ? prompt + "\n\nWorkspace refs: " + JSON.stringify(refs) : prompt,
          beforeFingerprint: before.kind === "captured" ? before.fingerprint : null, at: now(),
        });
        return { ...brief(delegation), delegationId: delegation.id };
      } catch (error) {
        if (error instanceof Error && "code" in error && (error.code === "slot_or_depth_limit" || error.code === "request_key_conflict"))
          reject(error.code);
        throw error;
      }
    }
    if (name === "agent_ps") {
      const { includeTerminal } = Schema.decodeUnknownSync(psArgs)(args);
      return kernel.listByParent(parentThreadId).filter(row => includeTerminal !== false || !row.settledAt)
        .map(row => ({ ...brief(row), readOnly: true, resultReady: !!row.settledAt,
          elapsedMs: Date.parse(row.settledAt ?? now()) - Date.parse(row.createdAt),
          ...(row.status === "blocked" && { blockedReason: row.errorCode ?? "awaiting_request" }) }));
    }
    if (name === "agent_kill") {
      const { handle } = Schema.decodeUnknownSync(killArgs)(args);
      const row = kernel.getByHandle(parentThreadId, handle) ?? reject("not_found");
      return brief(await kernel.cancel(row.id) ?? reject("not_found"));
    }
    if (name !== "agent_read_result") reject("invalid_arguments");
    const { handle, boundRunId } = Schema.decodeUnknownSync(readArgs)(args);
    const row = kernel.getByHandle(parentThreadId, handle) ?? reject("not_found");
    if (boundRunId !== undefined && boundRunId !== row.boundRunId) reject("not_found");
    if (!row.settledAt || !row.boundRunId) return { handle, readOnly: true, status: row.status, resultReady: false };
    const result = kernel.readDelegationResult({
      delegationId: row.id, boundRunId: row.boundRunId, boundAttemptId: row.boundAttemptId,
    }, now()) ?? reject("not_found");
    const body = result.resultRefJson ? await readBody(result) : undefined;
    recheck();
    return { handle, readOnly: true, status: result.status, resultReady: true, readonlyVerification: result.readonlyVerification,
      body, refs: result.resultRefJson ? [JSON.parse(result.resultRefJson)] : [],
      error: result.errorCode ?? (result.status === "completed" && !body ? "artifact_unreadable" : undefined) };
  };
}
