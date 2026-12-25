import {
  AlertTriangle,
  ExternalLink,
  FileCode2,
  GitPullRequest,
  Globe,
  Image as ImageIcon,
  Lock,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type {
  ArtifactKind,
  Batch4ArtifactItem,
  DeduplicatedArtifact,
  PlainPrLinkRef,
} from "./reply-batch4-fixtures";

function ArtifactIcon({ kind, status }: { kind: ArtifactKind; status: Batch4ArtifactItem["status"] }) {
  if (status === "auth_expired") return <Lock aria-hidden className="size-4 shrink-0 text-amber" />;
  if (status === "missing") return <AlertTriangle aria-hidden className="size-4 shrink-0 text-danger" />;
  if (kind === "html") return <Globe aria-hidden className="size-4 shrink-0 text-sage" />;
  if (kind === "report") return <FileCode2 aria-hidden className="size-4 shrink-0 text-blue" />;
  if (kind === "image") return <ImageIcon aria-hidden className="size-4 shrink-0 text-amber" />;
  return <GitPullRequest aria-hidden className="size-4 shrink-0 text-sage" />;
}

const KIND_LABEL: Record<ArtifactKind, string> = {
  html: "HTML",
  report: "报告",
  image: "图片",
  pr: "PR",
};

function Batch4ArtifactCard({
  entry,
  active,
  onOpen,
}: {
  entry: DeduplicatedArtifact;
  active: boolean;
  onOpen: (item: Batch4ArtifactItem, button: HTMLButtonElement) => void;
}) {
  const { item, refCount } = entry;
  const blocked = item.status !== "ready";

  return (
    <article
      data-artifact-card={entry.sourceKey}
      data-artifact-status={item.status}
      data-artifact-ref-count={refCount}
      className={cn(
        "flex h-full flex-col gap-1.5 rounded-lg border p-3 text-xs transition-colors",
        item.status === "auth_expired"
          ? "border-amber/40 bg-amber-soft/20"
          : item.status === "missing"
            ? "border-danger/35 bg-danger-soft/20"
            : active
              ? "border-strong bg-active/60"
              : "border-hairline bg-subtle/40 hover:bg-hover/60",
      )}
    >
      <div className="flex items-start gap-2">
        <ArtifactIcon kind={item.kind} status={item.status} />
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate font-medium text-primary">{item.title}</span>
            <Badge tone={blocked ? (item.status === "auth_expired" ? "amber" : "danger") : "neutral"}>
              {item.status === "auth_expired"
                ? "无权限"
                : item.status === "missing"
                  ? "已失效"
                  : KIND_LABEL[item.kind]}
            </Badge>
            {refCount > 1 && (
              <Badge tone="sage" data-dedupe-badge={entry.sourceKey}>
                {refCount} 处引用
              </Badge>
            )}
          </div>
          <p className="truncate text-[11px] text-muted" title={item.sourceLabel}>
            {item.sourceLabel}
          </p>
        </div>
      </div>

      {blocked ? (
        <p className={cn("leading-5", item.status === "auth_expired" ? "text-amber" : "text-danger")}>
          {item.statusReason}
        </p>
      ) : (
        <p className="leading-5 text-secondary">{item.summary}</p>
      )}

      {!blocked && (
        <div className="mt-auto flex items-center gap-2 pt-1">
          {item.kind === "pr" && (
            <span className="text-[11px] text-muted">未核实创建回执</span>
          )}
          <Button
            type="button"
            size="xs"
            variant="outline"
            className="ml-auto"
            data-artifact-open={entry.sourceKey}
            onClick={(e) => onOpen(item, e.currentTarget)}
          >
            {item.kind === "image" ? "查看图片" : item.kind === "pr" ? "查看详情" : "打开"}
          </Button>
        </div>
      )}
    </article>
  );
}

export function Batch4ArtifactGrid({
  entries,
  activeSourceKey,
  onOpen,
}: {
  entries: readonly DeduplicatedArtifact[];
  rawCount?: number;
  activeSourceKey: string | null;
  onOpen: (item: Batch4ArtifactItem, button: HTMLButtonElement) => void;
}) {
  return (
    <section aria-label="相关成果" className="space-y-2">
      <p className="text-xs font-medium text-secondary">相关成果</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {entries.map((entry, idx) => (
          <div
            key={entry.sourceKey}
            className={cn(
              entries.length % 2 === 1 && idx === entries.length - 1 && "sm:col-span-2",
            )}
          >
            <Batch4ArtifactCard
              entry={entry}
              active={activeSourceKey === entry.sourceKey}
              onOpen={onOpen}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

/** Ordinary PR URL mentioned in prose; strictly never styled as a created PR card. */
export function Batch4PlainPrLink({ link }: { link: PlainPrLinkRef }) {
  return (
    <div
      data-plain-pr-link=""
      className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-hairline bg-subtle/30 px-3 py-2 text-xs text-secondary"
    >
      <ExternalLink aria-hidden className="size-3.5 shrink-0 text-muted" />
      <span className="font-mono text-primary underline decoration-muted/60 underline-offset-2">
        {link.label}
      </span>
      <Badge tone="neutral">普通链接</Badge>
      <span className="text-[11px] text-muted">{link.reason}</span>
    </div>
  );
}
