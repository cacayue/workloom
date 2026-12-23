import { useContext } from "react";
import type { ThreadToolCall } from "@workloom/contracts";
import { CheckpointFiles, ToolReport, TurnPatch } from "./turn-evidence";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { RunDiffSummary } from "@workloom/contracts";
import { api } from "@/api/orpc-client";
import { sum, type aggregateChanges } from "./aggregate-changes";
import { TurnDiffTreeCard } from "./turn-diff-tree-card";

type Props = ReturnType<typeof aggregateChanges> & {
  duration?: string | null;
  defaultOpen?: boolean;
  onOpenDiff?: (path?: string) => void;
  onSelectFile?: (path: string) => void;
};

export function TurnChangedFilesCard({ files, incomplete, duration, defaultOpen = false, onOpenDiff, onSelectFile, summary }: Props & { summary?: RunDiffSummary }) {
  const { t } = useTranslation("workbench");
  const additions = sum(files.map(f => f.additions));
  const deletions = sum(files.map(f => f.deletions));
  const fallback: RunDiffSummary = { source: "tool-report", files: files.map(f => ({ ...f, status: "modified" })),
    total: { fileCount: files.length, truncated: false, ...(!incomplete && additions !== undefined && { additions }), ...(!incomplete && deletions !== undefined && { deletions }) } };
  return <><TurnDiffTreeCard summary={summary ?? fallback} duration={duration} defaultOpen={defaultOpen} onOpenDiff={() => onOpenDiff?.()} onSelectFile={p => (onSelectFile ?? onOpenDiff)?.(p)} />
    {!summary && incomplete && <p className="text-xs text-secondary">{t("streamIncomplete")}</p>}</>;
}

export function RunChangedFilesCard({ threadId, runId, tools, ...props }: Props & { threadId: string; runId: string; tools: readonly ThreadToolCall[] }) {
  const Patch = useContext(TurnPatch);
  const result = useQuery({ queryKey: ["turn-diff", threadId, runId], staleTime: Infinity, refetchOnWindowFocus: false,
    queryFn: ({ signal }) => api.threads.gitDiffSummary({ params: { threadId }, query: { scope: "turn", runId } }, { signal }) });
  const summary = !result.isError && !result.isFetching && result.data?.kind === "ready" ? result.data.summary : undefined;
  if (summary?.source === "checkpoint" && summary.runId === runId) {
    const open = props.onOpenDiff;
    if (Patch && open) return <CheckpointFiles key={JSON.stringify([threadId, runId])} summary={summary}
      duration={props.duration} open={open} renderFiles={(files, all) => <Patch key={all ? "all" : "file:" + files[0]?.path} threadId={threadId} runId={runId} files={files} all={all} open={open} />} />;
    return <TurnChangedFilesCard {...props} summary={summary} />;
  }
  if (result.isPending || (!props.files.length && !props.incomplete)) return null;
  return <ToolReport count={props.files.length} tools={tools.filter(call => call.status === "completed" && call.actionKind === "edit")} />;
}
