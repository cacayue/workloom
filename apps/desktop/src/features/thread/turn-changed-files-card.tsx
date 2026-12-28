import type { Run, RunDiffSummary, ThreadToolCall } from "@workloom/contracts";
import { ToolReport } from "./turn-evidence";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "@/api/orpc-client";
import { sum, type aggregateChanges } from "./aggregate-changes";
import { TurnDiffTreeCard, type TurnDiffTreeCardProps } from "./turn-diff-tree-card";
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

type RunProps = Props & {
  threadId: string; runId: string; frame?: TurnDiffTreeCardProps["frame"];
};

export function RunChangedFilesCard({ context, tools, ...props }: RunProps & {
  context: Run["firstContext"]; tools: readonly ThreadToolCall[];
}) {
  const report = (props.files.length > 0 || props.incomplete) &&
    <ToolReport count={props.files.length} tools={tools.filter(call => call.status === "completed" && call.actionKind === "edit")} />;
  // Match Host checkpoint capture. Older runs without a recorded context still need a lookup.
  if (context && (!context.checkout || context.policy.runtimeMode === "read-only")) {
    return <>{props.frame?.()}{report}</>;
  }
  return <CheckpointCard {...props} report={report} />;
}

function CheckpointCard({ threadId, runId, frame, report: fallback, ...props }: RunProps & { report: React.ReactNode }) {
  const { t } = useTranslation("workbench");
  const result = useQuery({ queryKey: ["turn-diff", threadId, runId], staleTime: Infinity, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      // Let the transcript paint before starting one Git request per finished turn.
      await new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
      signal.throwIfAborted();
      return api.threads.gitDiffSummary({ params: { threadId }, query: { scope: "turn", runId } }, { signal });
    } });

  const summary = !result.isError && !result.isFetching && result.data?.kind === "ready" ? result.data.summary : undefined;
  const checkpoint = summary?.source === "checkpoint" && summary.runId === runId ? summary : undefined;
  if (checkpoint && !frame) {
    return <TurnChangedFilesCard {...props} summary={checkpoint} />;
  }
  const report = !result.isPending && fallback;
  if (props.compact || frame) {
    const message = result.error?.message ?? (result.data?.kind === "not_git" ? undefined : t("diffUnavailable"));
    const notice = result.isFetching ? <output className="text-xs text-secondary">{t("diffLoading")}</output> : <>
      {message && <div className="flex flex-wrap items-center gap-x-2 text-xs">
        <span role="alert" className="text-danger">{message}</span>
        <Button size="xs" variant="ghost" className="min-h-8" onClick={() => void result.refetch()}>{t("inspectRetry")}</Button>
      </div>}{report}</>;
    if (!frame) return notice;
    return <>
      {checkpoint ? <TurnDiffTreeCard frame={frame} summary={checkpoint} defaultOpen={false}
        onOpenDiff={() => props.onOpenDiff?.()} onSelectFile={path => (props.onSelectFile ?? props.onOpenDiff)?.(path)} /> : frame()}
      {!checkpoint && notice}
    </>;
  }
  return <>
    {result.isError && <p role="alert" className="text-xs text-danger">{result.error.message}</p>}
    {report}
  </>;
}
