import type { RuntimeMode, ServerProvider } from "@workloom/contracts";

type LegacyDriver = "antigravity" | "codex" | "pi";
export type ProviderDriverRef = Pick<ServerProvider, "instanceId" | "driver">;

/** Marker attached only during v0/v1 -> v2 upgrade; cleared once resolved by exact instanceId. */
export interface LegacyPermissionMarker {
  readonly fullAccessPolicy?: "turn" | undefined;
}

/** Marker attached only to frozen commands carried across v0/v1 -> v2 upgrade. */
export interface LegacyFrozenCommandMarker {
  readonly kind: "draft_pending" | "thread_pending_command" | "thread_pending_retry";
  readonly key: string;
  readonly commandId: string;
}

export interface LegacyDraftState {
  lastRuntimeMode?: RuntimeMode | undefined;
  legacyFrozenCommands?: readonly LegacyFrozenCommandMarker[] | undefined;
  drafts?: Record<string, Record<string, unknown>> | undefined;
  threadInputs?: Record<string, Record<string, unknown>> | undefined;
}

const KNOWN_DRIVERS: ReadonlySet<string> = new Set<LegacyDriver>(["antigravity", "codex", "pi"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function readInstanceId(selection: unknown): string | undefined {
  if (!isRecord(selection)) return undefined;
  const id = selection.instanceId;
  return typeof id === "string" && /\S/.test(id) ? id : undefined;
}

/** Resolve driver strictly by exact `selection.instanceId === provider.instanceId`. */
function resolveLegacyDriver(
  instanceId: string | undefined,
  providers: readonly ProviderDriverRef[],
): LegacyDriver | undefined {
  if (!instanceId) return undefined;
  const matched = new Set<string>();
  for (const provider of providers) {
    if (provider.instanceId === instanceId) matched.add(provider.driver);
  }
  if (matched.size !== 1) return undefined;
  const [driver] = matched;
  return driver && KNOWN_DRIVERS.has(driver) ? (driver as LegacyDriver) : undefined;
}

function markEditableForV2(
  record: Record<string, unknown>,
  fallbackPolicy?: Record<string, unknown>,
): Record<string, unknown> {
  const hasFlag = hasOwn(record, "fullAccessPolicy");
  const hadTurn = record.fullAccessPolicy === "turn" || fallbackPolicy?.fullAccessPolicy === "turn";
  const needsCheck =
    record.runtimeMode === "full-access" || fallbackPolicy?.runtimeMode === "full-access";
  if (!hasFlag && !needsCheck) return record;
  const next = { ...record };
  delete next.fullAccessPolicy;
  if (needsCheck) {
    next.legacyPermission = hadTurn ? { fullAccessPolicy: "turn" as const } : {};
  }
  return next;
}

function markContainerForV2(
  record: Record<string, unknown>,
  key: string,
  frozenField: "pending" | "pendingCommand",
  frozenKind: "draft_pending" | "thread_pending_command",
  markers: LegacyFrozenCommandMarker[],
): Record<string, unknown> {
  const frozen = isRecord(record[frozenField]) ? record[frozenField] : undefined;
  const frozenPolicy = isRecord(frozen?.policy) ? frozen.policy : undefined;
  if (
    frozen &&
    typeof frozen.commandId === "string" &&
    /\S/.test(frozen.commandId) &&
    frozenPolicy?.runtimeMode === "full-access"
  ) {
    markers.push({ kind: frozenKind, key, commandId: frozen.commandId });
  }
  if (frozenKind === "thread_pending_command" && isRecord(record.pendingRetries)) {
    for (const [inputId, retry] of Object.entries(record.pendingRetries)) {
      const retryPolicy = isRecord(retry) && isRecord(retry.policy) ? retry.policy : undefined;
      if (
        isRecord(retry) &&
        typeof retry.commandId === "string" &&
        /\S/.test(retry.commandId) &&
        retryPolicy?.runtimeMode === "full-access"
      ) {
        markers.push({ kind: "thread_pending_retry", key: `${key}:${inputId}`, commandId: retry.commandId });
      }
    }
  }

  const inheritsFrozen = !record.editedSinceSend && isRecord(record.submitted);
  let next = markEditableForV2(record, inheritsFrozen ? frozenPolicy : undefined);
  if (isRecord(next.presetBaseline)) {
    const baseline = markEditableForV2(next.presetBaseline);
    if (baseline !== next.presetBaseline) next = { ...next, presetBaseline: baseline };
  }
  if (Array.isArray(next.savedDrafts)) {
    let savedChanged = false;
    const saved = next.savedDrafts.map(item => {
      if (!isRecord(item)) return item;
      const marked = markEditableForV2(item);
      if (marked !== item) savedChanged = true;
      return marked;
    });
    if (savedChanged) next = { ...next, savedDrafts: saved };
  }
  return next;
}

/**
 * One-time v1 -> v2 persist upgrade (runs inside Zustand `persist.migrate` without providers).
 * - Drops legacy `lastRuntimeMode: "full-access"` (no instanceId/grant evidence) to `approval-required`.
 * - Preserves unknown-driver editable `full-access` values with `legacyPermission` for later exact resolution.
 * - Never mutates frozen commands; only records `legacyFrozenCommands` markers for upgraded full-access commands.
 */
export function upgradeDraftStateToV2<T extends LegacyDraftState>(state: T): T {
  const markers: LegacyFrozenCommandMarker[] = [];
  let changed = false;

  const nextLastRuntimeMode = state.lastRuntimeMode === "full-access" ? "approval-required" : state.lastRuntimeMode;
  if (nextLastRuntimeMode !== state.lastRuntimeMode) changed = true;

  let nextDrafts = state.drafts;
  if (isRecord(state.drafts)) {
    let draftsChanged = false;
    const mapped: Record<string, Record<string, unknown>> = {};
    for (const [id, draft] of Object.entries(state.drafts)) {
      if (!isRecord(draft)) { mapped[id] = draft; continue; }
      const updated = markContainerForV2(draft, id, "pending", "draft_pending", markers);
      mapped[id] = updated;
      if (updated !== draft) draftsChanged = true;
    }
    if (draftsChanged) { nextDrafts = mapped; changed = true; }
  }

  let nextThreadInputs = state.threadInputs;
  if (isRecord(state.threadInputs)) {
    let inputsChanged = false;
    const mapped: Record<string, Record<string, unknown>> = {};
    for (const [id, input] of Object.entries(state.threadInputs)) {
      if (!isRecord(input)) { mapped[id] = input; continue; }
      const updated = markContainerForV2(input, id, "pendingCommand", "thread_pending_command", markers);
      mapped[id] = updated;
      if (updated !== input) inputsChanged = true;
    }
    if (inputsChanged) { nextThreadInputs = mapped; changed = true; }
  }

  if (!changed && markers.length === 0) return state;
  const next: T = { ...state, lastRuntimeMode: nextLastRuntimeMode, drafts: nextDrafts, threadInputs: nextThreadInputs };
  if (markers.length > 0) next.legacyFrozenCommands = markers;
  return next;
}

function resolveEditable(
  record: Record<string, unknown>,
  providers: readonly ProviderDriverRef[],
  fallbackSelection?: unknown,
): Record<string, unknown> {
  if (!isRecord(record.legacyPermission)) return record;
  const instanceId = readInstanceId(record.selection) ?? readInstanceId(fallbackSelection);
  const driver = resolveLegacyDriver(instanceId, providers);
  // Keep original runtimeMode and marker intact until the provider driver is known.
  if (!driver) return record;
  const hadTurn = record.legacyPermission.fullAccessPolicy === "turn";
  const next = { ...record };
  delete next.legacyPermission;
  if (next.runtimeMode === "full-access" && driver === "antigravity" && !hadTurn) {
    next.runtimeMode = "approval-required";
  }
  return next;
}

function resolveContainer(
  record: Record<string, unknown>,
  frozenField: "pending" | "pendingCommand",
  providers: readonly ProviderDriverRef[],
): Record<string, unknown> {
  const frozen = !record.editedSinceSend && isRecord(record.submitted) && isRecord(record[frozenField]) ? record[frozenField] : undefined;
  let next = resolveEditable(record, providers, frozen?.selection);
  if (isRecord(next.presetBaseline)) {
    const baseline = resolveEditable(next.presetBaseline, providers);
    if (baseline !== next.presetBaseline) next = { ...next, presetBaseline: baseline };
  }
  if (Array.isArray(next.savedDrafts)) {
    let savedChanged = false;
    const saved = next.savedDrafts.map(item => {
      if (!isRecord(item)) return item;
      const resolved = resolveEditable(item, providers);
      if (resolved !== item) savedChanged = true;
      return resolved;
    });
    if (savedChanged) next = { ...next, savedDrafts: saved };
  }
  return next;
}

export function hasLegacyFrozenCommand(
  markers: readonly LegacyFrozenCommandMarker[] | undefined,
  kind: LegacyFrozenCommandMarker["kind"],
  key: string,
  commandId: string,
): boolean {
  return Boolean(markers?.some(m => m.kind === kind && m.key === key && m.commandId === commandId));
}

export function pruneLegacyFrozenCommand(
  markers: readonly LegacyFrozenCommandMarker[] | undefined,
  kind: LegacyFrozenCommandMarker["kind"],
  key: string,
  commandId: string,
): readonly LegacyFrozenCommandMarker[] | undefined {
  if (!markers?.length) return undefined;
  const next = markers.filter(m => !(m.kind === kind && m.key === key && m.commandId === commandId));
  return next.length > 0 ? next : undefined;
}

function isFrozenMarkerLive(state: LegacyDraftState, marker: LegacyFrozenCommandMarker): boolean {
  if (marker.kind === "draft_pending") {
    const pending = state.drafts?.[marker.key]?.pending;
    return isRecord(pending) && pending.commandId === marker.commandId;
  }
  if (marker.kind === "thread_pending_command") {
    const pending = state.threadInputs?.[marker.key]?.pendingCommand;
    return isRecord(pending) && pending.commandId === marker.commandId;
  }
  const sep = marker.key.indexOf(":");
  if (sep <= 0) return false;
  const threadId = marker.key.slice(0, sep);
  const inputId = marker.key.slice(sep + 1);
  const retries = state.threadInputs?.[threadId]?.pendingRetries;
  const retry = isRecord(retries) ? retries[inputId] : undefined;
  return isRecord(retry) && retry.commandId === marker.commandId;
}

/**
 * Resolve ONLY records still carrying `legacyPermission` markers from v0/v1 -> v2 upgrade.
 * Never scans unmarked v2 records and never mutates frozen commands.
 */
export function resolveLegacyPermissions<T extends LegacyDraftState>(
  state: T,
  providers: readonly ProviderDriverRef[],
): { readonly state: T; readonly changed: boolean } {
  let changed = false;

  let nextDrafts = state.drafts;
  if (isRecord(state.drafts)) {
    let draftsChanged = false;
    const mapped: Record<string, Record<string, unknown>> = {};
    for (const [id, draft] of Object.entries(state.drafts)) {
      if (!isRecord(draft)) { mapped[id] = draft; continue; }
      const updated = resolveContainer(draft, "pending", providers);
      mapped[id] = updated;
      if (updated !== draft) draftsChanged = true;
    }
    if (draftsChanged) { nextDrafts = mapped; changed = true; }
  }

  let nextThreadInputs = state.threadInputs;
  if (isRecord(state.threadInputs)) {
    let inputsChanged = false;
    const mapped: Record<string, Record<string, unknown>> = {};
    for (const [id, input] of Object.entries(state.threadInputs)) {
      if (!isRecord(input)) { mapped[id] = input; continue; }
      const updated = resolveContainer(input, "pendingCommand", providers);
      mapped[id] = updated;
      if (updated !== input) inputsChanged = true;
    }
    if (inputsChanged) { nextThreadInputs = mapped; changed = true; }
  }

  let nextMarkers = state.legacyFrozenCommands;
  if (state.legacyFrozenCommands?.length) {
    const kept = state.legacyFrozenCommands.filter(marker => isFrozenMarkerLive(state, marker));
    if (kept.length !== state.legacyFrozenCommands.length) {
      nextMarkers = kept.length > 0 ? kept : undefined;
      changed = true;
    }
  }

  if (!changed) return { state, changed: false };
  const next: T = { ...state, drafts: nextDrafts, threadInputs: nextThreadInputs };
  if (nextMarkers?.length) next.legacyFrozenCommands = nextMarkers;
  else delete next.legacyFrozenCommands;
  return { state: next, changed: true };
}
