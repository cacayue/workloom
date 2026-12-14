import type {
  DelegationResultView, DelegationSummary, FollowUpBody,
  RespondRuntimeRequestBody, ThreadSnapshotWithHistory, ThreadLiveSnapshot,
} from "@workloom/contracts";
import { GitBranch, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ServerConversation } from "./conversation-stream";
import { api } from "@/api/orpc-client";
import { useQuery } from "@tanstack/react-query";
import { groupRuns } from "./stream-merge";

export type MemberView =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; snapshot: ThreadSnapshotWithHistory; live: ThreadLiveSnapshot | null };

export interface MemberActions {
  onRespond: (threadId: string, requestId: string, body: RespondRuntimeRequestBody) => Promise<void>;
  onFollowUp: (command: FollowUpBody) => void | Promise<boolean>;
  onRetry: (id: string) => void;
}

function MemberPatch({ threadId, runId, path }: { threadId: string; runId: string; path: string }) {
  const { t } = useTranslation("workbench");
  const patch = useQuery({
    queryKey: ["member-patch", threadId, runId, path],
    queryFn: ({ signal }) => api.threads.gitDiffPatch({ params: { threadId }, query: { scope: "turn", runId, path } }, { signal }),
  });
  return <div className="space-y-1">
    <p data-i18n-preserve className="break-all font-mono-code text-xs">{path}</p>
    <pre data-i18n-preserve className="overflow-x-auto font-mono-code text-xs leading-5 text-secondary">
      {patch.isPending ? t("loading") : patch.data?.patch ?? t("diffUnavailable")}
    </pre>
    {patch.data?.truncated && <p className="text-xs text-secondary">{t("streamIncomplete")}</p>}
  </div>;
}

function MemberDiff({ snapshot, runId, path, onClose }: {
  snapshot: ThreadSnapshotWithHistory;
  runId: string;
  path?: string | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation("workbench");
  const threadId = snapshot.thread.id;
  const summary = useQuery({
    queryKey: ["turn-diff", threadId, runId], staleTime: Infinity,
    queryFn: ({ signal }) => api.threads.gitDiffSummary({ params: { threadId }, query: { scope: "turn", runId } }, { signal }),
  });
  const files = summary.data?.kind === "ready" ? summary.data.summary.files.filter(file => !path || path === file.path) : [];
  const calls = [...groupRuns(snapshot).toolsByRun.get(runId)?.values() ?? []]
    .filter(call => call.actionKind === "edit" && (!path || call.detail?.files?.some(file => file.path === path)));
  return <section className="rounded-md border border-hairline bg-canvas px-3 py-2">
    <header className="flex items-center justify-between gap-2 text-xs">
      <h2 className="truncate">{t("delegationDiff")}</h2>
      <Button size="iconSm" onClick={onClose} aria-label={t("delegationCloseDiff")}><X aria-hidden="true" /></Button>
    </header>
    {summary.isPending ? <output>{t("loading")}</output> : files.length ? files.map(file =>
      <MemberPatch key={file.path} threadId={threadId} runId={runId} path={file.path} />)
      : !calls.length ? <p>{t("diffUnavailable")}</p> : calls.map(call => {
      return <div key={call.toolCallId} className="space-y-1">
        <p data-i18n-preserve className="break-all font-mono-code text-xs">{call.target}</p>
        <pre data-i18n-preserve className="overflow-x-auto font-mono-code text-xs leading-5 text-secondary">{call.detail?.diff ?? t("streamIncomplete")}</pre>
      </div>;
    })}
  </section>;
}

export function DelegationMember({ task, view, result, onRetry }: {
  task: DelegationSummary;
  view: MemberView;
  result: DelegationResultView | undefined;
  onRetry: MemberActions["onRetry"];
}) {
  const { t } = useTranslation("workbench");
  const [diff, setDiff] = useState<{ runId: string; path?: string | undefined }>();
  if (view.status === "loading") return <output className="m-auto text-sm text-secondary">{t("loading")}</output>;
  if (view.status === "error") return <div role="alert" className="m-auto space-y-2 p-4 text-center text-sm">
    <p data-i18n-preserve>{view.message}</p>
    <Button variant="outline" onClick={() => onRetry(task.id)}>{t("delegationResultRetry")}</Button>
  </div>;

  const { snapshot } = view;
  const run = snapshot.runs.find(item => item.id === task.boundRunId);
  const checkout = run?.firstContext?.checkout;
  const queue = snapshot.inputs?.filter(input => input.status === "queued") ?? [];
  return <>
    {checkout && <details className="text-xs text-secondary">
      <summary className="flex cursor-pointer items-center gap-2">
        <GitBranch className="size-3.5 shrink-0" aria-hidden="true" />
        <span data-i18n-preserve className="min-w-0 truncate font-mono-code">{checkout.branch ?? checkout.root}</span>
        <span data-i18n-preserve className="ml-auto shrink-0 font-mono-code">{checkout.head?.slice(0, 8)}</span>
      </summary>
      <p data-i18n-preserve className="mt-2 break-all font-mono-code">{checkout.root}</p>
    </details>}
    {task.readonlyVerification === "unverifiable" && <p role="alert" className="text-xs text-amber">{t("delegationVerifyUnverifiable")}</p>}
    {task.readonlyVerification === "violation" && <p role="alert" className="text-xs text-danger">{t("delegationVerifyViolationHint")}</p>}
    {snapshot.runs.length ?
      <ServerConversation snapshot={snapshot} providers={[]} notices={[]} live={view.live} error={null}
        isStopping={() => false} pendingMessage={undefined}
        onOpenDiff={(runId, path) => setDiff({ runId, path })} />
    : <p className="text-center text-sm text-secondary">{task.errorMessage ?? t("delegationNoHistory")}</p>}
    {diff && <MemberDiff snapshot={snapshot} {...diff} onClose={() => setDiff(undefined)} />}
    {result && result.refs.length > 0 && <details className="space-y-1 text-xs text-secondary">
      <summary className="cursor-pointer">{t("delegationRefsHeading")} · {result.refs.length}</summary>
      {result.refs.map(ref => {
        const label = typeof ref === "string" ? ref : JSON.stringify(ref);
        return <p data-i18n-preserve className="break-all font-mono-code" key={label}>{label}</p>;
      })}
    </details>}
    {queue.map(input => <p key={input.id} className="break-words text-xs text-secondary">{t("delegationQueuedMessage", { text: input.prompt })}</p>)}
  </>;
}
