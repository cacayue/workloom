import { memo, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import {
  parseUnifiedDiff,
  toSplitDiffRows,
  type DiffFileStat,
  type DiffPatchPayload,
  type DiffViewMode,
} from "@/lib/diff-tree";

import { inferInspectorFileFormat } from "@/lib/workspace-links";
import { HistoricalImageDiff } from "./diff-image-body";

export interface DiffFileBodyProps {
  readonly file: DiffFileStat;
  readonly payload?: DiffPatchPayload | undefined;
  readonly viewMode: DiffViewMode;
  readonly threadId?: string | undefined;
  readonly runId?: string | undefined;
  readonly onOpenSourceFile?: ((path: string) => void) | undefined;
  readonly onRetryPatch?: ((path: string, retry?: boolean) => void) | undefined;
}

export const DiffFileBody = memo(function DiffFileBody({
  file,
  payload,
  viewMode,
  threadId,
  runId,
  onOpenSourceFile,
  onRetryPatch,
}: DiffFileBodyProps) {
  const { t } = useTranslation("workbench");
  const lines = useMemo(() => parseUnifiedDiff(payload?.patch ?? ""), [payload?.patch]);
  const metadataLines = useMemo(
    () =>
      (payload?.patch ?? "")
        .split("\n")
        .filter(line => line.startsWith("rename ") || line.startsWith("similarity ")),
    [payload?.patch],
  );
  const scrollRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const measure = () => el.toggleAttribute("data-more-right", el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(el.firstElementChild!);
    el.addEventListener("scroll", measure, { passive: true });
    return () => { observer.disconnect(); el.removeEventListener("scroll", measure); };
  }, []);
  if (!payload || payload.status === "idle" || payload.status === "loading") {
    return (
      <div className="space-y-2 p-3">
        <div className="h-3 w-1/3 animate-pulse rounded-xs bg-subtle" />
        <div className="h-3 w-full animate-pulse rounded-xs bg-subtle" />
        <div className="h-3 w-5/6 animate-pulse rounded-xs bg-subtle" />
      </div>
    );
  }

  if (payload.status === "error") {
    return (
      <div className="flex items-center justify-between gap-3 bg-danger-soft/40 px-3 py-2.5 text-xs">
        <span className="flex items-center gap-2 text-danger">
          <AlertTriangle aria-hidden="true" className="size-3.5 shrink-0" />
          {payload.errorMessage ?? t("diffFileError")}
        </span>
        {onRetryPatch && (
          <Button size="sm" variant="outline" onClick={() => onRetryPatch(file.path, true)}>
            <RefreshCw aria-hidden="true" className="size-3" />
            {t("diffRetry")}
          </Button>
        )}
      </div>
    );
  }

  if (payload.skipReason === "not_found" || payload.skipReason === "not_git") {
    return <p className="px-3 py-2 text-xs text-secondary">{t(payload.skipReason === "not_git" ? "diffNotGit" : "diffPatchMissing")}</p>;
  }

  if (payload.skipReason === "binary" || file.isBinary) {
    if (threadId && runId && inferInspectorFileFormat(file.path) === "image") {
      return <HistoricalImageDiff threadId={threadId} runId={runId} file={file} />;
    }
    return (
      <div className="flex items-center justify-between gap-3 bg-subtle/50 px-3 py-3 text-xs text-secondary">
        <span>{t("diffBinaryHint")}</span>
        {onOpenSourceFile && <Button size="sm" variant="outline" onClick={() => onOpenSourceFile(file.path)}>
          {t("diffOpenFile")}
        </Button>}
      </div>
    );
  }

  if (payload.skipReason === "too_large") {
    return (
      <div className="flex items-center justify-between gap-3 bg-amber-soft/50 px-3 py-3 text-xs text-secondary">
        <span>{t("diffLarge")}</span>
        {onOpenSourceFile && <Button size="sm" variant="outline" onClick={() => onOpenSourceFile(file.path)}>
          {t("diffSource")}
        </Button>}
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="px-3 py-2.5 text-xs text-muted">
        {t("diffNoLines")}
      </div>
    );
  }

  return (
    <div className="min-w-0 bg-surface font-mono text-[11px] leading-5">
      {payload.truncated && (
        <div className="flex items-center justify-between gap-2 border-b border-hairline bg-amber-soft/50 px-3 py-1.5 text-[11px] text-secondary">
          <span>{t("diffTruncated")}</span>
          {onOpenSourceFile && <Button size="sm" variant="ghost" onClick={() => onOpenSourceFile(file.path)}>
            {t("diffFullFile")}
          </Button>}
        </div>
      )}

      {metadataLines.length > 0 && (
        <div className="border-b border-hairline bg-subtle/70 px-3 py-1 font-mono text-[11px] text-secondary">
          {metadataLines.map(line => (
            <div key={line}>{line}</div>
          ))}
        </div>
      )}
      <div ref={scrollRef} className="diff-code-scroll max-w-full overflow-x-auto motion-safe:scroll-smooth">
      {viewMode === "unified" ? (
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => {
              if (line.kind === "hunk") {
                return (
                  <tr key={idx} className="bg-subtle/80 text-muted">
                    <td colSpan={3} className="px-3 py-1 text-[11px]">
                      {line.text}
                    </td>
                  </tr>
                );
              }
              return (
                <tr
                  key={idx}
                  className={cn(
                    line.kind === "add" && "bg-sage-soft/60",
                    line.kind === "del" && "bg-danger-soft/60",
                  )}
                >
                  <td className="w-10 select-none border-r border-hairline/60 px-2 text-right text-muted tabular-nums">
                    {line.oldLine ?? ""}
                  </td>
                  <td className="w-10 select-none border-r border-hairline/60 px-2 text-right text-muted tabular-nums">
                    {line.newLine ?? ""}
                  </td>
                  <td className="whitespace-pre px-2.5 text-primary">
                    <span
                      className={cn(
                        "mr-1.5 inline-block w-2.5 select-none",
                        line.kind === "add" && "text-sage",
                        line.kind === "del" && "text-danger",
                        line.kind === "context" && "text-muted",
                      )}
                    >
                      {line.kind === "add" ? "+" : line.kind === "del" ? "-" : " "}
                    </span>
                    {line.text || " "}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <table className="w-full border-collapse">
          <tbody>
            {toSplitDiffRows(lines).map((row, idx) => {
              if (row.kind === "hunk") {
                return (
                  <tr key={idx} className="bg-subtle/80 text-muted">
                    <td colSpan={4} className="px-3 py-1 text-[11px]">
                      {row.hunkText}
                    </td>
                  </tr>
                );
              }
              return (
                <tr key={idx}>
                  <td
                    className={cn(
                      "w-9 select-none border-r border-hairline/60 px-1.5 text-right text-muted tabular-nums",
                      row.left?.kind === "del" && "bg-danger-soft/60",
                    )}
                  >
                    {row.left?.line ?? ""}
                  </td>
                  <td
                    className={cn(
                      "w-1/2 whitespace-pre border-r border-hairline px-2 text-primary",
                      row.left?.kind === "del" && "bg-danger-soft/60",
                    )}
                  >
                    {row.left && (row.left.text || <br />)}
                  </td>
                  <td
                    className={cn(
                      "w-9 select-none border-r border-hairline/60 px-1.5 text-right text-muted tabular-nums",
                      row.right?.kind === "add" && "bg-sage-soft/60",
                    )}
                  >
                    {row.right?.line ?? ""}
                  </td>
                  <td
                    className={cn(
                      "w-1/2 whitespace-pre px-2 text-primary",
                      row.right?.kind === "add" && "bg-sage-soft/60",
                    )}
                  >
                    {row.right && (row.right.text || <br />)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      </div>
    </div>
  );
});
