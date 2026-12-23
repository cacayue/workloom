import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { ThreadBinding } from "@workloom/contracts";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "@/api/orpc-client";
import { useRightPanelStore } from "@/stores/right-panel-store";
import type { DiffPatchPayload } from "@/lib/diff-tree";
import type { InspectorDiffTab } from "./types";
import { DiffTabView } from "./diff-tab-view";

export function useDiffPatches(threadId: string, tab: Pick<InspectorDiffTab, "scope" | "runId">, seq: number) {
  const [record, setRecord] = useState<{ seq: number; patches: Record<string, DiffPatchPayload> }>({ seq, patches: {} });
  const request = useRef<(path: string, retry?: boolean) => void>(() => {});
  const generation = useRef(0);
  useLayoutEffect(() => {
    const current = ++generation.current;
    const controller = new AbortController();
    const pending = new Set<string>();
    const seen = new Set<string>();
    let active = 0;
    const pump = () => {
      while (active < 2 && pending.size && !controller.signal.aborted) {
        const path = pending.values().next().value!;
        pending.delete(path);
        active++;
        const put = (value: DiffPatchPayload) => {
          if (current === generation.current) setRecord(old => ({ seq, patches: { ...(old.seq === seq ? old.patches : {}), [path]: value } }));
        };
        put({ status: "loading" });
        void api.threads.gitDiffPatch({ params: { threadId }, query: { scope: tab.scope, ...(tab.runId && { runId: tab.runId }), path } }, { signal: controller.signal })
          .then(result => put({ ...result, status: "ready" }), (error: Error) => { put({ status: "error", errorMessage: error.message }); })
          .finally(() => { active--; pump(); });
      }
    };
    request.current = (path, retry) => {
      if (retry) seen.delete(path);
      if (!seen.has(path)) { seen.add(path); pending.add(path); pump(); }
    };
    return () => { generation.current++; controller.abort(); };
  }, [threadId, tab.scope, tab.runId, seq]);
  return { patches: record.seq === seq ? record.patches : {}, request: useCallback((path: string, retry?: boolean) => request.current(path, retry), [seq]) };
}

export function DiffReview({ threadId, binding, tab, narrow }: { binding: ThreadBinding; threadId: string; tab: InspectorDiffTab; narrow: boolean }) {
  const { t } = useTranslation("workbench");
  const actions = useRightPanelStore.getState();
  const result = useQuery({ queryKey: ["inspector-diff", threadId, tab.scope, tab.runId, binding.projectId, binding.worktreeId], refetchOnWindowFocus: false, refetchOnReconnect: false, refetchOnMount: "always",
    queryFn: ({ signal }) => api.threads.gitDiffSummary({ params: { threadId }, query: { scope: tab.scope, ...(tab.runId && { runId: tab.runId }) } }, { signal }) });
  const { patches, request } = useDiffPatches(threadId, tab, result.dataUpdatedAt);
  const openSourceFile = useCallback((p: string) => actions.openFileTab(threadId, p), [actions, threadId]);
  const summary = result.data?.kind === "ready" ? result.data.summary : undefined;
  return <>{result.isError && summary && <p role="alert" className="px-3 py-2 text-xs text-danger">{result.error.message}</p>}
    <DiffTabView key={tab.id} scope={tab.scope} allowTurn={!!tab.runId} viewMode={tab.viewMode} narrow={narrow}
    focusPath={tab.focusPath} revealRequestId={tab.revealRequestId} summary={summary} patches={patches}
    summaryStatus={result.isError && !summary || result.data?.kind === "unavailable" ? "error" : result.isPending ? "loading" : result.data?.kind === "not_git" ? "not_git" : "ready"}
    errorMessage={result.error?.message ?? (result.data?.kind === "unavailable" ? t("diffUnavailable") : undefined)}
    onRequestPatch={request} onRefresh={() => void result.refetch()} onOpenSourceFile={openSourceFile}
    onCopyPath={p => void navigator.clipboard.writeText(p)} onChangeScope={s => actions.setDiffScope(threadId, tab.id, s)}
    onChangeViewMode={m => actions.setDiffViewMode(threadId, tab.id, m)} /></>;
}
