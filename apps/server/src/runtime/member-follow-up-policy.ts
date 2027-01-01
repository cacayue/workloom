import { delegationModes, isRuntimeModeAbove, type MemberFollowUpPolicy, type MemberFollowUpPolicyRequest,
  type MemberFollowUpPolicyReason } from "@workloom/contracts";
import { Effect } from "effect";
import type { ProviderRegistry } from "../providers/provider-registry.ts";
import type { MemberFollowUpAuthority } from "../shared/ports/delegations.ts";
import { memberFollowUpCeiling } from "../shared/runtime-mode-limits.ts";
import { DelegationScopeError, resolveRuntimePolicy } from "./policy-resolver.ts";

export async function resolveMemberFollowUpPolicy(
  authority: MemberFollowUpAuthority | undefined,
  request: MemberFollowUpPolicyRequest,
  providers: Pick<typeof ProviderRegistry.Service, "resolveModel" | "resolveAdapter">,
): Promise<MemberFollowUpPolicy> {
  const sources: MemberFollowUpPolicy["sources"][number][] = [];
  const blank = { supportedRuntimeModes: [], allowedRuntimeModes: [], sources };
  const blocked = (blockedReason: MemberFollowUpPolicyReason, context: Omit<MemberFollowUpPolicy, "status"> = blank): MemberFollowUpPolicy =>
    ({ ...context, status: "blocked", blockedReason });
  if (authority?.originalIdentityUnknown) return blocked("original_identity_unknown");
  if (!authority?.parentPolicy) return blocked("parent_policy_missing");
  const { parentPolicy, presetRuntimeMode, explicitReadOnly, legacyMode, workspaceReadonly, childContext } = authority;
  if (!childContext) return blocked("member_unavailable");
  const { interactionMode, cwd } = childContext.policy;
  const { runtimeMode, maxRuntimeMode } = parentPolicy;
  sources.push({ kind: "parent", runId: authority.parentRunId, runtimeMode, ...(maxRuntimeMode && { maxRuntimeMode }) });
  sources.push({ kind: "preset", ...(presetRuntimeMode && { runtimeMode: presetRuntimeMode }) });
  if (explicitReadOnly) sources.push({ kind: "explicit_read_only", runtimeMode: "read-only" });
  if (workspaceReadonly) sources.push({ kind: "workspace_read_only", runtimeMode: "read-only" });
  if (legacyMode) sources.push({ kind: "legacy_continuation", runtimeMode: legacyMode });
  sources.push({ kind: "previous_run", runtimeMode: childContext.policy.runtimeMode });

  const ceilingRuntimeMode = memberFollowUpCeiling(authority)!;
  const selection = request.selection ?? childContext.selection;
  const base = { ...blank, ceilingRuntimeMode, selection };
  const model = await providers.resolveModel(selection, interactionMode).catch(() => null);
  if (!model || model.selection.instanceId !== selection.instanceId || model.selection.model !== selection.model)
    return blocked("target_unavailable", base);
  const capabilities = await Effect.runPromise(providers.resolveAdapter(selection.instanceId).pipe(
    Effect.flatMap(adapter => adapter.getCapabilities()),
  )).catch(() => null);
  if (!capabilities) return blocked("capabilities_unavailable", base);
  const actual = { ...capabilities, supportedRuntimeModes: model.supportedRuntimeModes };
  const supportedRuntimeModes = delegationModes(actual);
  const allowedRuntimeModes = delegationModes(actual, ceilingRuntimeMode);
  const context = { ...base, selection: model.selection, supportedRuntimeModes, allowedRuntimeModes };
  if (request.runtimeMode && isRuntimeModeAbove(request.runtimeMode, ceilingRuntimeMode))
    return blocked("mode_above_ceiling", context);
  const desired = request.runtimeMode ?? ceilingRuntimeMode;
  if ((request.runtimeMode || ceilingRuntimeMode === "full-access") && !allowedRuntimeModes.includes(desired))
    return blocked("mode_not_supported", context);
  try {
    const policy = resolveRuntimePolicy({
      mode: "delegation", inheritedMode: runtimeMode, maxRuntimeMode: ceilingRuntimeMode,
      requestedMode: request.runtimeMode, capabilities: actual, interactionMode, cwd,
      selectedOptions: model.selection.options,
    });
    return { ...context, status: "ready", effectiveRuntimeMode: policy.runtimeMode };
  } catch (error) {
    if (!(error instanceof DelegationScopeError)) throw error;
    return blocked("policy_not_enforceable", context);
  }
}
