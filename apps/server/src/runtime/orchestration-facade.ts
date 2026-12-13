import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { access, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { Effect } from "effect";
import {
  ACTIVE_RUN_STATUSES,
  type CancelDelegationResult,
  type DelegationConsumptionState,
  type DelegationListResponse,
  type DelegationNotDispatched,
  type DelegationResultView,
  type DelegationSummary,
  type DelegationTarget,
  type FirstExecutionContext,
  type OrchestrationErrorCode,
  type ProviderCapabilities,
  type ThreadSnapshot,
} from "@workloom/contracts";
import type { ProviderRegistry } from "../providers/provider-registry.ts";
import type { DelegationRecord, DelegationStore } from "../shared/ports/delegations.ts";
import type { ThreadReadStore } from "../shared/ports/runtime-stores.ts";
import { RuntimeError } from "../shared/runtime-errors.ts";
import type { createDelegationKernel } from "./delegation-kernel.ts";
import { resolveDelegationReadOnlyPolicy } from "./policy-resolver.ts";
import { captureWorktreeFingerprint } from "./worktree-fingerprint.ts";

export type OrchestrationFacadeErrorCode =
  | OrchestrationErrorCode
  | "caller_not_authorized"
  | "not_found"
  | "invalid_arguments"
  | "request_key_conflict";

export class OrchestrationFacadeError extends Error {
  readonly code: OrchestrationFacadeErrorCode;

  constructor(code: OrchestrationFacadeErrorCode, message?: string) {
    super(message ?? code);
    this.name = "OrchestrationFacadeError";
    this.code = code;
  }
}

export function isMcpReachable(capabilities: ProviderCapabilities) {
  return capabilities.supportsMcpConfig === true && capabilities.mcpToolsReachable === true;
}

function reject(code: OrchestrationFacadeErrorCode, message?: string): never {
  throw new OrchestrationFacadeError(code, message);
}

async function validateRefs(cwd: string, refs: readonly string[]) {
  if (!refs.length) return;
  try {
    const root = await realpath(cwd);
    for (const ref of refs) {
      const path = await realpath(resolve(root, ref));
      const rel = relative(root, path);
      if (isAbsolute(ref) || isAbsolute(rel) || rel === ".." || rel.startsWith(".." + sep) || !(await stat(path)).isFile()) {
        reject("artifact_unreadable");
      }
      await access(path, constants.R_OK);
    }
  } catch (error) {
    if (error instanceof OrchestrationFacadeError) throw error;
    reject("artifact_unreadable");
  }
}

const activeRunStatusSet = new Set<string>(ACTIVE_RUN_STATUSES);

function deriveConsumptionState(
  row: DelegationRecord,
  snapshot: Pick<ThreadSnapshot, "runs" | "inputs"> | null,
): DelegationConsumptionState | null {
  if (!row.settledAt) return null;
  if (row.consumedAt) return "consumed";
  if (!row.readAt) return "awaiting_read";
  const runs = snapshot?.runs ?? [];
  const consumerRun = row.notifiedInputId
    ? runs.findLast(run => run.inputId === row.notifiedInputId)
    : undefined;
  if (consumerRun && activeRunStatusSet.has(consumerRun.status)) return "processing";
  if (consumerRun && !activeRunStatusSet.has(consumerRun.status)) return "interrupted_rereadable";
  const anyActiveParentRun = runs.some(run => activeRunStatusSet.has(run.status));
  return anyActiveParentRun ? "processing" : "interrupted_rereadable";
}

function toDelegationSummary(
  row: DelegationRecord,
  snapshot: Pick<ThreadSnapshot, "runs" | "inputs"> | null,
  nowIso: string,
): DelegationSummary {
  const elapsedMs = Math.max(0, Date.parse(row.settledAt ?? nowIso) - Date.parse(row.createdAt));
  return {
    id: row.id,
    parentThreadId: row.parentThreadId,
    parentRunId: row.parentRunId,
    handle: row.shortHandle,
    childThreadId: row.childThreadId,
    boundRunId: row.boundRunId,
    boundAttemptId: row.boundAttemptId,
    readOnly: true,
    requestedTarget: row.requestedTarget,
    actualTarget: row.actualTarget,
    status: row.status,
    blockedReason: row.status === "blocked" ? (row.errorCode ?? "awaiting_request") : null,
    readonlyVerification: row.readonlyVerification,
    resultReady: row.settledAt !== null,
    consumptionState: deriveConsumptionState(row, snapshot),
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    settledAt: row.settledAt,
    readAt: row.readAt,
    consumedAt: row.consumedAt,
    elapsedMs,
  };
}

function projectDelegations(
  records: readonly DelegationRecord[],
  snapshot: Pick<ThreadSnapshot, "runs" | "inputs" | "systemMarkers"> | null,
  nowIso: string,
  includeTerminal = true,
): DelegationListResponse {
  const items = records
    .filter(row => includeTerminal || !row.settledAt)
    .map(row => toDelegationSummary(row, snapshot, nowIso));

  const spawnedRuns = new Set(records.map(row => row.parentRunId));
  const runs = snapshot?.runs ?? [];
  const runByInputId = new Map(runs.map(run => [run.inputId, run]));
  const runById = new Map(runs.map(run => [run.id, run]));
  const markers = snapshot?.systemMarkers ?? [];

  const rejectionsByRun = new Map<string, { target: DelegationTarget; errorCode: string; errorMessage?: string }>();
  for (const { marker } of markers) {
    if (marker.markerKind === "delegation_rejected") {
      rejectionsByRun.set(marker.parentRunId, {
        target: marker.target,
        errorCode: marker.errorCode,
        ...(marker.errorMessage !== undefined && { errorMessage: marker.errorMessage }),
      });
    }
  }

  const notDispatched: DelegationNotDispatched[] = [];
  const coveredRuns = new Set<string>();

  for (const { marker } of markers) {
    if (marker.markerKind !== "delegation_requested") continue;
    const run = runByInputId.get(marker.inputId);
    if (run && spawnedRuns.has(run.id)) continue;
    const rejection = run ? rejectionsByRun.get(run.id) : undefined;
    if (run) coveredRuns.add(run.id);
    if (rejection) {
      notDispatched.push({
        inputId: marker.inputId,
        parentRunId: run!.id,
        requestedTarget: marker.target,
        status: "not_dispatched",
        reasonCode: rejection.errorCode,
        reasonMessage: rejection.errorMessage ?? null,
        at: ("finishedAt" in run! ? run!.finishedAt : undefined) ?? run!.createdAt,
      });
      continue;
    }
    if (run && !activeRunStatusSet.has(run.status)) {
      notDispatched.push({
        inputId: marker.inputId,
        parentRunId: run.id,
        requestedTarget: marker.target,
        status: "not_dispatched",
        reasonCode: "agent_did_not_spawn",
        reasonMessage: null,
        at: ("finishedAt" in run ? run.finishedAt : undefined) ?? run.createdAt,
      });
    }
  }

  for (const [parentRunId, rejection] of rejectionsByRun) {
    if (coveredRuns.has(parentRunId) || spawnedRuns.has(parentRunId)) continue;
    const run = runById.get(parentRunId);
    notDispatched.push({
      inputId: run?.inputId ?? parentRunId,
      parentRunId,
      requestedTarget: rejection.target,
      status: "not_dispatched",
      reasonCode: rejection.errorCode,
      reasonMessage: rejection.errorMessage ?? null,
      at: (run && "finishedAt" in run ? run.finishedAt : undefined) ?? run?.createdAt ?? nowIso,
    });
  }

  return { items, notDispatched };
}

export interface SpawnDelegationCaller {
  readonly parentThreadId: string;
  readonly parentRunId: string;
  readonly instanceId: string;
  readonly context: FirstExecutionContext;
  readonly recheck?: () => void;
}

export interface SpawnDelegationInput {
  readonly target: DelegationTarget;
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

interface OrchestrationFacadeDeps {
  readonly store?: Pick<DelegationStore, "getById" | "recordRejection">;
  readonly kernel: ReturnType<typeof createDelegationKernel>;
  readonly readStore?: Pick<ThreadReadStore, "snapshot">;
  readonly providers: Pick<typeof ProviderRegistry.Service, "resolveAdapter" | "resolveModel">;
  readonly readBody: (row: DelegationRecord) => Promise<string | undefined>;
  readonly now: () => string;
}

export function createOrchestrationFacade({ store, kernel, readStore, providers, readBody, now }: OrchestrationFacadeDeps) {
  function resolveOwned(parentThreadId: string, key: { delegationId?: string; handle?: string }): DelegationRecord | null {
    if (key.delegationId) {
      const row = store?.getById(key.delegationId) ?? kernel.listByParent(parentThreadId).find(r => r.id === key.delegationId) ?? null;
      return row && row.parentThreadId === parentThreadId ? row : null;
    }
    if (key.handle) return kernel.getByHandle(parentThreadId, key.handle);
    return null;
  }

  return {
    async spawn(caller: SpawnDelegationCaller, input: SpawnDelegationInput) {
      const { parentThreadId, parentRunId, instanceId, context, recheck } = caller;
      const { target, prompt, refs = [], requestKey } = input;
      const failSpawn = (code: OrchestrationFacadeErrorCode, message?: string): OrchestrationFacadeError => {
        store?.recordRejection(parentThreadId, parentRunId, target, code, message, now());
        return new OrchestrationFacadeError(code, message);
      };

      const resolveAdapter = (id: string) =>
        Effect.runPromise(providers.resolveAdapter(id)).catch(() => { throw failSpawn("driver_not_registered"); });
      const child = await resolveAdapter(target.instanceId);
      const parent = await resolveAdapter(instanceId);
      if (!isMcpReachable(await Effect.runPromise(parent.getCapabilities()).catch(() => { throw failSpawn("mcp_unavailable"); }))) {
        throw failSpawn("mcp_unavailable");
      }
      const capabilities = await Effect.runPromise(child.getCapabilities()).catch(() => { throw failSpawn("scope_not_enforceable"); });
      const { selection } = await providers.resolveModel(target).catch(() => { throw failSpawn("driver_not_registered"); });
      if (selection.instanceId !== target.instanceId || selection.model !== target.model) {
        throw failSpawn("driver_not_registered");
      }
      let policy: ReturnType<typeof resolveDelegationReadOnlyPolicy>;
      try {
        policy = resolveDelegationReadOnlyPolicy({
          parentRuntimeMode: context.policy.runtimeMode,
          cwd: context.policy.cwd,
          capabilities,
          selectedOptions: [...(target.options ?? []), ...(selection.options ?? [])],
        });
      } catch (error) {
        if (error instanceof Error && error.message === "scope_not_enforceable") {
          throw failSpawn("scope_not_enforceable");
        }
        throw failSpawn("scope_not_enforceable", error instanceof Error ? error.message : String(error));
      }
      try {
        await validateRefs(policy.cwd, refs);
      } catch (error) {
        if (error instanceof OrchestrationFacadeError) {
          throw failSpawn(error.code, error.message);
        }
        throw failSpawn("artifact_unreadable");
      }
      const before = await captureWorktreeFingerprint(policy.cwd);
      const payloadHash = createHash("sha256").update(JSON.stringify({ target, prompt, refs })).digest("hex");
      recheck?.();
      try {
        const { delegation } = kernel.admit({
          parentThreadId,
          parentRunId,
          requestKey: requestKey ?? randomUUID(),
          payloadHash,
          requestedTarget: target,
          firstContext: { ...context, selection, policy },
          prompt: refs.length ? prompt + "\n\nWorkspace refs: " + JSON.stringify(refs) : prompt,
          beforeFingerprint: before.kind === "captured" ? before.fingerprint : null,
          at: now(),
        });
        return {
          delegationId: delegation.id,
          handle: delegation.shortHandle,
          status: delegation.status,
          requestedTarget: delegation.requestedTarget,
          actualTarget: delegation.actualTarget,
        };
      } catch (error) {
        if (error instanceof Error && "code" in error && (error.code === "slot_or_depth_limit" || error.code === "request_key_conflict")) {
          throw failSpawn(error.code, error.message);
        }
        throw error;
      }
    },

    list(parentThreadId: string, options?: { includeTerminal?: boolean }): DelegationListResponse {
      const snapshot = readStore ? readStore.snapshot(parentThreadId) : null;
      if (readStore && !snapshot) throw new RuntimeError("Thread:NotFound");
      const records = kernel.listByParent(parentThreadId);
      return projectDelegations(records, snapshot, now(), options?.includeTerminal ?? true);
    },

    async readResult(
      parentThreadId: string,
      key: ReadDelegationKey,
      mode: "mcp_consume" | "readonly_view",
      recheck?: () => void,
    ): Promise<DelegationResultView> {
      const row = resolveOwned(parentThreadId, key);
      if (!row) reject("not_found");
      if (key.boundRunId !== undefined && key.boundRunId !== row.boundRunId) reject("not_found");
      if (!row.settledAt || !row.boundRunId) {
        return {
          delegationId: row.id,
          handle: row.shortHandle,
          readOnly: true,
          status: row.status,
          resultReady: false,
          refs: [],
        };
      }
      const effective = mode === "mcp_consume"
        ? kernel.readDelegationResult({
          delegationId: row.id,
          boundRunId: row.boundRunId,
          boundAttemptId: row.boundAttemptId,
        }, now()) ?? reject("not_found")
        : row;
      const body = effective.resultRefJson ? await readBody(effective) : undefined;
      recheck?.();
      const error = effective.errorCode ?? (effective.status === "completed" && !body ? "artifact_unreadable" : undefined);
      return {
        delegationId: effective.id,
        handle: effective.shortHandle,
        readOnly: true,
        status: effective.status,
        resultReady: true,
        ...(effective.readonlyVerification !== null && { readonlyVerification: effective.readonlyVerification }),
        ...(body !== undefined && { body }),
        refs: effective.resultRefJson ? [JSON.parse(effective.resultRefJson)] : [],
        ...(error !== undefined && { error }),
      };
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
