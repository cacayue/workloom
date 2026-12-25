import type { ThreadToolCall } from "@workloom/contracts";
import { ToolReport } from "./turn-evidence";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { RunDiffSummary } from "@workloom/contracts";
import { api } from "@/api/orpc-client";
import { sum, type aggregateChanges } from "./aggregate-changes";
import { TurnDiffTreeCard } from "./turn-diff-tree-card";
import { Button } from "@/components/ui/button";

type Props = ReturnType<typeof aggregateChanges> & {
  compact?: boolean;
  duration?: string | null;
  defaultOpen?: boolean;
  onOpenDiff?: (path?: string) => void;
  onSelectFile?: (path: string) => void;
};

export function TurnChangedFilesCard({ files, incomplete, duration, defaultOpen = false, onOpenDiff, onSelectFile, summary, compact }: Props & { summary?: RunDiffSummary }) {
  const { t } = useTranslation("workbench");
  const additions = sum(files.map(f => f.additions));
  const deletions = sum(files.map(f => f.deletions));
  const fallback: RunDiffSummary = { source: "tool-report", files: files.map(f => ({ ...f, status: "modified" })),
    total: { fileCount: files.length, truncated: false, ...(!incomplete && additions !== undefined && { additions }), ...(!incomplete && deletions !== undefined && { deletions }) } };
  return <><TurnDiffTreeCard summary={summary ?? fallback} duration={duration} compact={compact} defaultOpen={defaultOpen} onOpenDiff={() => onOpenDiff?.()} onSelectFile={p => (onSelectFile ?? onOpenDiff)?.(p)} />
    {!summary && incomplete && <p className="text-xs text-secondary">{t("streamIncomplete")}</p>}</>;
}

export function RunChangedFilesCard({ threadId, runId, tools, ...props }: Props & { threadId: string; runId: string; tools: readonly ThreadToolCall[] }) {
  const { t } = useTranslation("workbench");
  const result = useQuery({ queryKey: ["turn-diff", threadId, runId], staleTime: Infinity, refetchOnWindowFocus: false,
    queryFn: ({ signal }) => api.threads.gitDiffSummary({ params: { threadId }, query: { scope: "turn", runId } }, { signal }) });
  const summary = !result.isError && !result.isFetching && result.data?.kind === "ready" ? result.data.summary : undefined;
  if (summary?.source === "checkpoint" && summary.runId === runId) {
    return <TurnChangedFilesCard {...props} summary={summary} />;
  }
  const report = !result.isPending && (props.files.length > 0 || props.incomplete) &&
    <ToolReport count={props.files.length} tools={tools.filter(call => call.status === "completed" && call.actionKind === "edit")} />;
  if (props.compact) {
    if (result.isFetching) return <output className="text-xs text-secondary">{t("diffLoading")}</output>;
    const message = result.error?.message ?? (result.data?.kind === "not_git" ? undefined : t("diffUnavailable"));
    return <>{message && <div className="flex flex-wrap items-center gap-x-2 text-xs">
      <span role="alert" className="text-danger">{message}</span>
      <Button size="xs" variant="ghost" className="min-h-8" onClick={() => void result.refetch()}>{t("inspectRetry")}</Button>
    </div>}{report}</>;
  }
  return <>
    {result.isError && <p role="alert" className="text-xs text-danger">{result.error.message}</p>}
    {report}
  </>;
}
