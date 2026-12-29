import type { DelegationDeliverable, DelegationSummary } from "@workloom/contracts";
import { inferInspectorFileFormat } from "@/lib/workspace-links";

export type ArtifactKind = "html" | "report" | "image";
type ArtifactStatus = "ready" | "auth_expired" | "missing";

export interface DeliverableArtifactItem {
  readonly sourceKey: string;
  readonly kind: ArtifactKind;
  readonly title: string;
  readonly pathOrRef: string;
  readonly sourceThreadId: string;
  readonly delegationId: string;
  readonly sourceLabel: string;
  readonly source: DelegationDeliverable["source"];
  readonly originRunId?: string | undefined;
  readonly isHistorical: boolean;
  readonly status: ArtifactStatus;
  readonly statusReasonKey?: "artifactUnauthorizedReason" | "artifactMissingSnapshotReason" | "artifactInvalidRefReason";
  readonly refCount: number;
}

export interface PlainPrLinkRef {
  readonly key: string;
  readonly url: string;
  readonly label: string;
  readonly sourceLabel: string;
}

const PR_URL_RE = /^https?:\/\/[^/\s]+\/([^/\s]+\/[^/\s]+)\/(?:pull|merge_requests)\/(\d+)(?:[/?#].*)?$/i;

function normalizeWorkspacePath(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("\0") || /^[a-z][a-z\d+.-]*:/i.test(trimmed) || trimmed.startsWith("//") || trimmed.startsWith("/")) {
    return null;
  }
  const slashPath = trimmed.replaceAll("\\", "/");
  if (/^[a-z]:/i.test(slashPath)) return null;
  const segments = slashPath.split("/");
  const out: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === ".") continue;
    if (seg === ".." || seg.toLowerCase() === ".git") return null;
    out.push(seg);
  }
  return out.length > 0 ? out.join("/") : null;
}

function classifyRefKind(path: string): ArtifactKind | null {
  const format = inferInspectorFileFormat(path);
  if (format === "html") return "html";
  if (format === "image") return "image";
  if (format === "markdown") return "report";
  return null;
}

function fileTitle(path: string): string {
  const clean = path.replaceAll("\\", "/");
  return clean.split("/").pop() || clean;
}

function artifactSourceKey(
  kind: ArtifactKind,
  sourceThreadId: string,
  boundRunId: string,
  boundAttemptId: string,
  turnId: string,
  pathOrRef: string,
): string {
  return JSON.stringify([kind, sourceThreadId, boundRunId, boundAttemptId, turnId, pathOrRef]);
}

function parsePlainPrLink(raw: string, sourceLabel: string, keyPrefix: string): PlainPrLinkRef | null {
  const trimmed = raw.trim();
  const match = PR_URL_RE.exec(trimmed);
  if (!match) return null;
  const repo = match[1]!;
  const num = match[2]!;
  return {
    key: `${keyPrefix}:${trimmed}`,
    url: trimmed,
    label: `${repo}#${num}`,
    sourceLabel,
  };
}

/**
 * Projects structured Host delegation deliverables into deduplicated artifact cards and plain PR links.
 * - NEVER reads pre-dispatch `adoption.refs` or native identity `result.refs` as deliverables.
 * - Deduplicates strictly by (kind, childThreadId, boundRunId, boundAttemptId, turnId, normalizedPath).
 * - Different members, runs, attempts, or turns with the same filename NEVER collide.
 * - Checkpoint-sourced and historical deliverables always carry `originRunId` to lock reads to immutable snapshots.
 * - PR URLs are strictly downgraded to ordinary unverified links until a Host PR creation receipt exists.
 */
export function buildDeliverableArtifacts({
  task,
  deliverables,
  sourceLabel,
  isHistorical,
  unauthorized = false,
}: {
  readonly task: Pick<DelegationSummary, "id" | "childThreadId" | "boundRunId" | "boundAttemptId">;
  readonly deliverables: readonly DelegationDeliverable[];
  readonly sourceLabel: string;
  readonly isHistorical: boolean;
  readonly unauthorized?: boolean;
}): {
  readonly artifacts: readonly DeliverableArtifactItem[];
  readonly prLinks: readonly PlainPrLinkRef[];
} {
  const artifactMap = new Map<string, DeliverableArtifactItem>();
  const prMap = new Map<string, PlainPrLinkRef>();

  for (const entry of deliverables) {
    if (entry.delegationId !== task.id || entry.childThreadId !== task.childThreadId) continue;
    if (task.boundRunId !== null && entry.boundRunId !== task.boundRunId) continue;

    if (entry.kind === "pr_link") {
      const prLink = parsePlainPrLink(entry.ref, sourceLabel, `${entry.childThreadId}:${entry.boundRunId}`);
      if (prLink && !prMap.has(prLink.url)) prMap.set(prLink.url, prLink);
      continue;
    }

    const normalizedPath = normalizeWorkspacePath(entry.ref);
    const kind = classifyRefKind(normalizedPath ?? entry.ref);
    if (!kind) continue;

    const boundRunId = entry.boundRunId || task.boundRunId || `missing:${task.id}`;
    const boundAttemptId = entry.boundAttemptId ?? task.boundAttemptId ?? "";
    const turnId = entry.turnId ?? "";
    const displayPath = normalizedPath ?? entry.ref.trim();
    const key = artifactSourceKey(kind, entry.childThreadId, boundRunId, boundAttemptId, turnId, displayPath);
    const lockedOriginRunId = (isHistorical || entry.source === "checkpoint") && task.boundRunId
      ? task.boundRunId
      : undefined;

    const existing = artifactMap.get(key);
    if (existing) {
      const preferCheckpoint = entry.source === "checkpoint" && existing.source !== "checkpoint";
      artifactMap.set(key, {
        ...existing,
        source: preferCheckpoint ? "checkpoint" : existing.source,
        originRunId: existing.originRunId ?? lockedOriginRunId,
        refCount: existing.refCount + 1,
      });
      continue;
    }

    const safe = normalizedPath !== null;
    const status: ArtifactStatus = unauthorized
      ? "auth_expired"
      : !safe
        ? "missing"
        : isHistorical && !task.boundRunId
          ? "missing"
          : "ready";

    const statusReasonKey = status === "auth_expired"
      ? "artifactUnauthorizedReason"
      : !safe
        ? "artifactInvalidRefReason"
        : isHistorical && !task.boundRunId
          ? "artifactMissingSnapshotReason"
          : undefined;

    artifactMap.set(key, {
      sourceKey: key,
      kind,
      title: fileTitle(displayPath),
      pathOrRef: displayPath,
      sourceThreadId: entry.childThreadId,
      delegationId: entry.delegationId,
      sourceLabel,
      source: entry.source,
      ...(lockedOriginRunId ? { originRunId: lockedOriginRunId } : {}),
      isHistorical,
      status,
      ...(statusReasonKey ? { statusReasonKey } : {}),
      refCount: 1,
    });
  }

  return {
    artifacts: [...artifactMap.values()],
    prLinks: [...prMap.values()],
  };
}
