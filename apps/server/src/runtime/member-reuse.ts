import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { Effect } from "effect";
import type {
  DelegationMemberSummary,
  FirstExecutionContext,
  MemberDetailResponse,
  MemberDirectoryResponse,
  MemberReuseEligibility,
} from "@workloom/contracts";
import type { ProviderRegistry } from "../providers/provider-registry.ts";
import { delegationModes } from "./policy-resolver.ts";
import { getProviderSnapshotUnavailableReason } from "./provider-availability.ts";

export interface MemberReuseFactInput {
  readonly childThreadId: string;
  readonly projectId: string | null;
  readonly worktreeId: string | null;
  readonly checkoutRoot: string | null;
  readonly cwd: string | null;
  readonly selection: FirstExecutionContext["selection"] | null;
  readonly interactionMode: FirstExecutionContext["policy"]["interactionMode"];
  readonly runtimeMode: FirstExecutionContext["policy"]["runtimeMode"];
  readonly parentRuntimeMode: FirstExecutionContext["policy"]["runtimeMode"] | undefined;
}

export interface MemberDirectorySourceResult {
  readonly directory: MemberDirectoryResponse;
  readonly factsByChild: ReadonlyMap<string, MemberReuseFactInput>;
}

export interface MemberDetailSourceResult {
  readonly detail: MemberDetailResponse;
  readonly fact: MemberReuseFactInput;
}

export interface MemberReuseDeps {
  readonly authorize?: ((threadId: string) => Promise<void>) | undefined;
  readonly providers: Pick<typeof ProviderRegistry.Service, "resolveAdapter" | "resolveModel" | "listSnapshots">;
}

async function isDirectoryAccessible(dir: string): Promise<boolean> {
  try {
    if (!(await stat(dir)).isDirectory()) return false;
    await access(dir, constants.R_OK | constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function selectionsMatch(
  expected: FirstExecutionContext["selection"],
  resolved: FirstExecutionContext["selection"],
): boolean {
  if (resolved.instanceId !== expected.instanceId || resolved.model !== expected.model) return false;
  return !expected.options?.some(({ id, value }) =>
    !resolved.options?.some(option => option.id === id && option.value === value),
  );
}

async function verifyTargetAvailability(
  selection: FirstExecutionContext["selection"],
  runtimeMode: FirstExecutionContext["policy"]["runtimeMode"],
  interactionMode: FirstExecutionContext["policy"]["interactionMode"],
  parentRuntimeMode: FirstExecutionContext["policy"]["runtimeMode"] | undefined,
  providers: MemberReuseDeps["providers"],
): Promise<MemberReuseEligibility> {
  const snapshots = await Effect.runPromise(providers.listSnapshots).catch(() => null);
  const snapshot = snapshots?.find(item => item.instanceId === selection.instanceId);
  if (!snapshot) {
    return {
      canFollowUp: false,
      reasonCode: "target_unavailable",
      reasonMessage: `Target provider instance ${selection.instanceId} is not available`,
    };
  }
  const unavailable = getProviderSnapshotUnavailableReason(snapshot);
  if (unavailable !== undefined) {
    return {
      canFollowUp: false,
      reasonCode: "target_unavailable",
      reasonMessage: snapshot.message ?? `Target provider unavailable: ${unavailable}`,
    };
  }
  const capabilities = await Effect.runPromise(
    providers.resolveAdapter(selection.instanceId).pipe(Effect.flatMap(adapter => adapter.getCapabilities())),
  ).catch(() => null);
  if (!capabilities || !delegationModes(capabilities, parentRuntimeMode).includes(runtimeMode)) {
    return {
      canFollowUp: false,
      reasonCode: "target_unavailable",
      reasonMessage: `Target provider cannot enforce runtimeMode ${runtimeMode}`,
    };
  }
  const resolved = await providers.resolveModel(selection, interactionMode).catch(() => null);
  if (!resolved || !selectionsMatch(selection, resolved.selection)) {
    return {
      canFollowUp: false,
      reasonCode: "target_unavailable",
      reasonMessage: `Target model ${selection.model} or options are unavailable`,
    };
  }
  return { canFollowUp: true };
}

export function unauthorizedReuseEligibility(): MemberReuseEligibility {
  return {
    canFollowUp: false,
    reasonCode: "caller_not_authorized",
    reasonMessage: "Caller is not authorized to access this member thread",
  };
}

async function isChildThreadAuthorized(
  authorize: ((threadId: string) => Promise<void>) | undefined,
  childThreadId: string,
): Promise<boolean> {
  if (!authorize) return true;
  try {
    await authorize(childThreadId);
    return true;
  } catch {
    return false;
  }
}

export async function evaluateMemberReuse(
  member: DelegationMemberSummary,
  fact: MemberReuseFactInput | undefined,
  deps: MemberReuseDeps,
): Promise<{ readonly reuse: MemberReuseEligibility; readonly authorized: boolean }> {
  if (!(await isChildThreadAuthorized(deps.authorize, member.childThreadId))) {
    return {
      authorized: false,
      reuse: unauthorizedReuseEligibility(),
    };
  }
  if (!member.reuse.canFollowUp) {
    return { reuse: member.reuse, authorized: true };
  }
  const dir = fact?.checkoutRoot ?? (fact?.projectId !== null ? fact?.cwd : null);
  let reuse: MemberReuseEligibility;
  if (dir && !(await isDirectoryAccessible(dir))) {
    reuse = {
      canFollowUp: false,
      reasonCode: "checkout_unavailable",
      reasonMessage: `Checkout directory is unavailable: ${dir}`,
    };
  } else {
    const selection = fact?.selection ?? member.actualTarget ?? member.requestedTarget;
    reuse = await verifyTargetAvailability(
      selection,
      fact?.runtimeMode ?? member.runtimeMode,
      fact?.interactionMode ?? "default",
      fact?.parentRuntimeMode,
      deps.providers,
    );
  }
  // Re-verify child authorization after async directory/driver checks before exposing reuse or corrections.
  if (!(await isChildThreadAuthorized(deps.authorize, member.childThreadId))) {
    return {
      authorized: false,
      reuse: unauthorizedReuseEligibility(),
    };
  }
  return { reuse, authorized: true };
}

export function withoutRestrictedCorrections(
  member: DelegationMemberSummary,
  reuse: MemberReuseEligibility,
): DelegationMemberSummary {
  const { corrections: _omitted, ...rest } = member;
  return { ...rest, reuse };
}
