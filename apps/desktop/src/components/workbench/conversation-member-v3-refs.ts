import type {
  DelegationDeliverable,
  DelegationSummary,
} from "@workloom/contracts";
import {
  buildDeliverableArtifacts,
  type DeliverableArtifactItem,
  type PlainPrLinkRef,
} from "@/features/thread/artifact-projection";
import {
  filterSafeMemberRefs,
  type SafeMemberRefItem,
} from "@/features/thread/member-safe-refs";
import type { TurnArtifactItem } from "@/features/thread/turn-reading-layout";
import {
  findV3DeniedTarget,
  type V3DeniedFileTarget,
} from "./conversation-stream-v3-fixtures";

export type { SafeMemberRefItem };

/**
 * Projects structured deliverables via the existing `buildDeliverableArtifacts` rule and
 * filters supplementary `result.refs` strictly to safe, human-readable, deduplicated entries.
 * - Opaque internal values, bare IDs, UUIDs, unsafe schemes, traversal paths, and raw JSON
 *   are excluded from the reading flow while staying untouched in diagnostic data.
 * - Genuine deliverable failures (`auth_expired` / `missing`) remain visible.
 * - Optional `deniedTargets` applies single-target `(threadId + normalizedPath)` denial
 *   on top of ready items without overwriting unrelated failures (e.g. invalid paths).
 */
export function projectMemberArtifactsAndRefs({
  task,
  deliverables,
  rawRefs,
  sourceLabel,
  isHistorical,
  unauthorized = false,
  deniedTargets,
  onOpenArtifact,
}: {
  readonly task: Pick<
    DelegationSummary,
    "id" | "childThreadId" | "boundRunId" | "boundAttemptId"
  >;
  readonly deliverables: readonly DelegationDeliverable[];
  readonly rawRefs: readonly unknown[];
  readonly sourceLabel: string;
  readonly isHistorical: boolean;
  readonly unauthorized?: boolean | undefined;
  readonly deniedTargets?: readonly V3DeniedFileTarget[] | undefined;
  readonly onOpenArtifact?:
    | ((item: DeliverableArtifactItem, trigger: HTMLButtonElement) => void)
    | undefined;
}): {
  readonly artifactItems: readonly TurnArtifactItem[];
  readonly prLinks: readonly PlainPrLinkRef[];
  readonly safeRefs: readonly SafeMemberRefItem[];
  readonly opaqueRefCount: number;
} {
  const projected = buildDeliverableArtifacts({
    task,
    deliverables,
    sourceLabel,
    isHistorical,
    unauthorized,
  });

  const artifactItems: TurnArtifactItem[] = projected.artifacts.map((item) => {
    const deniedMatch =
      item.status === "ready"
        ? findV3DeniedTarget(item.pathOrRef, item.sourceThreadId, deniedTargets)
        : undefined;
    const isDenied = Boolean(deniedMatch);
    const disabled =
      isDenied || item.status !== "ready" || (item.isHistorical && !item.originRunId);
    const statusMeta = isDenied
      ? "权限已失效"
      : item.status === "ready"
        ? undefined
        : item.status === "auth_expired"
          ? "权限已失效"
          : item.statusReasonKey === "artifactInvalidRefReason"
            ? "路径不可用"
            : "快照缺失";
    return {
      id: item.sourceKey,
      kind: item.kind === "report" || item.kind === "html" ? "report" : "file",
      label: item.title,
      meta: statusMeta,
      disabled,
      onOpen:
        disabled || !onOpenArtifact
          ? undefined
          : (trigger) => onOpenArtifact(item, trigger),
    };
  });

  const seenPaths = new Set(projected.artifacts.map((item) => item.pathOrRef));
  const seenUrls = new Set(
    projected.prLinks.map((item) => {
      try {
        const u = new URL(item.url);
        return `url:${u.origin}${u.pathname}`;
      } catch {
        return `url:${item.url}`;
      }
    }),
  );

  const { safeRefs, opaqueRefCount } = filterSafeMemberRefs({
    rawRefs,
    seenPaths,
    seenUrls,
  });

  return {
    artifactItems,
    prLinks: projected.prLinks,
    safeRefs,
    opaqueRefCount,
  };
}
