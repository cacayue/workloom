import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { ThreadBinding } from "@workloom/contracts";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api, ApiClientError } from "@/api/orpc-client";
import { inferInspectorFileFormat } from "@/lib/workspace-links";
import { useRightPanelStore } from "@/stores/right-panel-store";
import type { DiffFileStat, DiffPatchPayload } from "@/lib/diff-tree";
import type { InspectorDiffTab } from "./types";
import { DiffTabView } from "./diff-tab-view";

function useDiffPatches(threadId: string, tab: Pick<InspectorDiffTab, "scope" | "runId">, files: readonly DiffFileStat[] | undefined, seq: number, unavailableMessage: string) {
  const [record, setRecord] = useState<{ files: typeof files; patches: Record<string, DiffPatchPayload> }>({ files, patches: {} });
  if (record.files !== files) {
    const paths = new Set(files?.map(file => file.path));
    setRecord({ files, patches: Object.fromEntries(Object.entries(record.patches).filter(([path]) => paths.has(path))) });
  }
  const request = useRef<(path: string, retry?: boolean) => void>(() => {});
  const requested = useRef(new Set<string>());
  useLayoutEffect(() => {
    const controller = new AbortController();
    const paths = new Set(files?.map(file => file.path));
    const seen = new Set([...requested.current].filter(path => paths.has(path)));
    requested.current = seen;
    const pending = new Set(seen);
    const loading = new Set<string>();
    let active = 0;
    const pump = () => {
      while (active < 2 && pending.size && !controller.signal.aborted) {
        const path = pending.values().next().value!;
        pending.delete(path);
        loading.add(path);
        active++;
        const put = (value: DiffPatchPayload) => {
          if (!controller.signal.aborted) setRecord(old => ({ ...old, patches: { ...old.patches, [path]: value } }));
        };
        void api.threads.gitDiffPatch({ params: { threadId }, query: { scope: tab.scope, ...(tab.runId && { runId: tab.runId }), path } }, { signal: controller.signal })
          .then(result => put(result.path === path ? { ...result, status: "ready" } : { status: "error", errorMessage: unavailableMessage }), () => { put({ status: "error", errorMessage: unavailableMessage }); })
          .finally(() => { loading.delete(path); active--; pump(); });
      }
    };
    request.current = (path, retry) => {
      if (!paths.has(path) || loading.has(path) || (seen.has(path) && !retry)) return;
      seen.add(path); pending.add(path); pump();
    };
    pump();
    return () => controller.abort();
  }, [threadId, tab.scope, tab.runId, files, seq, unavailableMessage]);
  return { patches: record.patches, request: useCallback((path: string, retry?: boolean) => request.current(path, retry), []) };
}

type Props = {
  binding: ThreadBinding;
  threadId: string;
  tab: InspectorDiffTab;
  narrow: boolean;
  switchTurn?: { readonly label: string; readonly onSwitch: () => void } | undefined;
};

export function DiffReview(props: Props) {
  const { threadId, binding, tab } = props;
  return <ScopedDiffReview key={JSON.stringify([threadId, binding.projectId, binding.worktreeId, tab.id, tab.scope, tab.runId])} {...props} />;
}

function ScopedDiffReview({ threadId, binding, tab, narrow, switchTurn }: Props) {
  const { t } = useTranslation("workbench");
  const actions = useRightPanelStore.getState();
  const result = useQuery({ queryKey: ["inspector-diff", threadId, tab.scope, tab.runId, binding.projectId, binding.worktreeId], refetchOnWindowFocus: false, refetchOnReconnect: false, refetchOnMount: "always",
    queryFn: ({ signal }) => api.threads.gitDiffSummary({ params: { threadId }, query: { scope: tab.scope, ...(tab.runId && { runId: tab.runId }) } }, { signal }) });
  const openSourceFile = useCallback((p: string) => {
    if (tab.scope === "turn" && tab.runId) {
      actions.openFileTab(threadId, p, undefined, undefined, {
        originRunId: tab.runId,
        originTabId: tab.id,
        staticPreview: inferInspectorFileFormat(p) === "html",
      });
    } else {
      actions.openFileTab(threadId, p);
    }
  }, [actions, tab.id, tab.runId, tab.scope, threadId]);
  const offline = result.error instanceof ApiClientError && result.error.errorInfo.code === "Client:NetworkError";
  const candidate = (!result.isError || offline) && result.data?.kind === "ready" ? result.data.summary : undefined;
  const mismatch = !!candidate && (tab.scope === "turn"
    ? !tab.runId || candidate.runId !== tab.runId : candidate.source === "checkpoint");
  const summary = mismatch ? undefined : candidate;
  // A successful refresh can change patch text without changing any file counts.
  const { patches, request } = useDiffPatches(threadId, tab, summary?.files, result.dataUpdatedAt, t("diffReadFailed"));
  return <>{result.isError && summary && <p role="alert" className="px-3 py-2 text-xs text-danger">{t("diffReadFailed")}</p>}
    <DiffTabView scope={tab.scope} threadId={threadId} runId={tab.scope === "turn" ? tab.runId : undefined} switchTurn={switchTurn}
    allowTurn={!!tab.runId} viewMode={tab.viewMode} narrow={narrow}
    focusPath={tab.focusPath} revealRequestId={tab.revealRequestId} summary={summary} patches={patches}
    summaryStatus={mismatch || result.isError && !summary || result.data?.kind === "unavailable" ? "error" : result.isPending ? "loading" : result.data?.kind === "not_git" ? "not_git" : "ready"}
    errorMessage={result.isError || mismatch ? t("diffReadFailed") : result.data?.kind === "unavailable" ? t("diffUnavailable") : undefined}
    onRequestPatch={request} onRefresh={() => void result.refetch()} onOpenSourceFile={openSourceFile}
    onCopyPath={p => navigator.clipboard.writeText(p)} onChangeScope={s => actions.setDiffScope(threadId, tab.id, s)}
    onChangeViewMode={m => actions.setDiffViewMode(threadId, tab.id, m)} /></>;
}
