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

export function RunChangedFilesCard({ threadId, runId, ...props }: Props & { threadId: string; runId: string }) {
  const result = useQuery({ queryKey: ["turn-diff", threadId, runId], staleTime: Infinity, refetchOnWindowFocus: false,
    queryFn: ({ signal }) => api.threads.gitDiffSummary({ params: { threadId }, query: { scope: "turn", runId } }, { signal }) });
  return <TurnChangedFilesCard {...props} {...(result.data?.kind === "ready" && { summary: result.data.summary })} />;
}
