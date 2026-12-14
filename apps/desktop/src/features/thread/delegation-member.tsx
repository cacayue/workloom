import {
  delegationPermissions, type DelegationResultView, type DelegationSummary, type FollowUpBody,
  type RespondRuntimeRequestBody, type ThreadSnapshotWithHistory, type ThreadLiveSnapshot,
} from "@workloom/contracts";
import { ArrowUp, GitBranch, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ServerConversation } from "./conversation-stream";
import { RuntimeRequestView } from "./runtime-request-card";
import { groupRuns } from "./stream-merge";

export type MemberView =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; snapshot: ThreadSnapshotWithHistory; live: ThreadLiveSnapshot | null };

export interface MemberActions {
  onRespond: (threadId: string, requestId: string, body: RespondRuntimeRequestBody) => Promise<void>;
  onFollowUp: (command: FollowUpBody) => void;
  onRetry: (id: string) => void;
}

function MemberDiff({ snapshot, runId, path, onClose }: {
  snapshot: ThreadSnapshotWithHistory;
  runId: string;
  path?: string | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation("workbench");
  const calls = groupRuns(snapshot).toolsByRun.get(runId);
  return <section className="rounded-md border border-hairline bg-canvas px-3 py-2">
    <header className="flex items-center justify-between gap-2 text-xs">
      <h2 className="truncate">{t("delegationDiff")}</h2>
      <Button size="iconSm" onClick={onClose} aria-label={t("delegationCloseDiff")}><X aria-hidden="true" /></Button>
    </header>
    {Array.from(calls?.values() ?? []).map(call => {
      if (call.actionKind !== "edit" || (path && !call.detail?.files?.some(file => file.path === path))) return null;
      return <div key={call.toolCallId} className="space-y-1">
        <p data-i18n-preserve className="break-all font-mono-code text-xs">{call.target}</p>
        <pre data-i18n-preserve className="overflow-x-auto font-mono-code text-xs leading-5 text-secondary">{call.detail?.diff ?? t("streamIncomplete")}</pre>
      </div>;
    })}
  </section>;
}

export function DelegationMember({ task, view, result, draft, onDraft, onRetry, onFollowUp, onRespond, onBack }: MemberActions & {
  task: DelegationSummary;
  view: MemberView;
  result: DelegationResultView | undefined;
  draft: string;
  onDraft: (text: string) => void;
  onBack: () => void;
}) {
  const { t, i18n } = useTranslation("workbench");
  const [mode, setMode] = useState<"queue" | "steer">("queue");
  const [diff, setDiff] = useState<{ runId: string; path?: string | undefined }>();
  if (view.status === "loading") return <output className="m-auto text-sm text-secondary">{t("loading")}</output>;
  if (view.status === "error") return <div role="alert" className="m-auto space-y-2 p-4 text-center text-sm">
    <p data-i18n-preserve>{view.message}</p>
    <Button variant="outline" onClick={() => onRetry(task.id)}>{t("delegationResultRetry")}</Button>
  </div>;

  const { snapshot } = view;
  const { thread } = snapshot;
  const run = snapshot.runs.find(item => item.id === task.boundRunId);
  const checkout = run?.firstContext?.checkout;
  const pending = snapshot.pendingRequests.filter(request => request.attemptId && request.attemptId === task.boundAttemptId);
  const canSteer = task.status === "running" && thread.activeRun?.runId === task.boundRunId;
  const queue = snapshot.inputs?.filter(input => input.status === "queued") ?? [];
  const permission = delegationPermissions(task);
  return <>
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[760px] space-y-4 px-4 py-3 text-sm leading-relaxed">
        {checkout && <details className="text-xs text-secondary">
          <summary className="flex cursor-pointer items-center gap-2">
            <GitBranch className="size-3.5 shrink-0" aria-hidden="true" />
            <span data-i18n-preserve className="min-w-0 truncate font-mono-code">{checkout.branch ?? checkout.root}</span>
            <span data-i18n-preserve className="ml-auto shrink-0 font-mono-code">{checkout.head?.slice(0, 8)}</span>
          </summary>
          <p data-i18n-preserve className="mt-2 break-all font-mono-code">{checkout.root}</p>
        </details>}
        {task.readonlyVerification === "violation" && <p role="alert" className="text-xs text-danger">{t("delegationVerifyViolationHint")}</p>}
        {task.consumptionState === "interrupted_rereadable" && <p className="text-xs text-amber">{t("delegationReadAgain")}</p>}
        {snapshot.runs.length ? <>
          <p className="text-right text-xs text-muted">{t("delegationRequest")}</p>
          <ServerConversation snapshot={snapshot} providers={[]} notices={[]} live={view.live} error={null}
            isStopping={() => false} pendingMessage={undefined}
            onOpenDiff={(runId, path) => setDiff({ runId, path })} />
        </> : <p className="text-center text-sm text-secondary">{task.blockedReason ?? t("delegationNoHistory")}</p>}
        {diff && <MemberDiff snapshot={snapshot} {...diff} onClose={() => setDiff(undefined)} />}
        {result && result.refs.length > 0 && <div className="space-y-1 text-xs text-secondary">
          <h2>{t("delegationRefsHeading")}</h2>
          {result.refs.map(ref => {
            const label = typeof ref === "string" ? ref : JSON.stringify(ref);
            return <p data-i18n-preserve className="break-all font-mono-code" key={label}>{label}</p>;
          })}
        </div>}
        {task.readAt && <p className="text-xs text-secondary">{t("delegationReadByParent")} · <time dateTime={task.readAt}>{new Date(task.readAt).toLocaleTimeString(i18n.language)}</time></p>}
        {pending.map(request => <RuntimeRequestView key={request.id} request={request}
          onRespond={answer => onRespond(thread.id, request.id, answer)} />)}
        {queue.map(input => <p key={input.id} className="break-words text-xs text-secondary">{t("delegationQueuedMessage", { text: input.prompt })}</p>)}
      </div>
    </div>
    {permission.canFollowUp ? <form className="mx-auto w-full max-w-[760px] shrink-0 p-3" onSubmit={event => {
      event.preventDefault();
      if (!draft.trim() || pending.length) return;
      onFollowUp({ commandId: crypto.randomUUID(), childThreadId: thread.id, prompt: draft.trim(), deliveryMode: canSteer ? mode : "queue" });
      onDraft("");
    }}>
      <div className="rounded-composer border border-hairline bg-elevated p-2 shadow-composer focus-within:border-strong">
        <input disabled={pending.length > 0} aria-label={t("delegationFollowUp")} placeholder={t("delegationFollowUp")} value={draft} onChange={event => onDraft(event.target.value)}
          className="h-9 w-full min-w-0 rounded-md bg-transparent px-2 text-sm placeholder:text-muted" />
        <div className="flex items-center justify-end gap-2">
          {canSteer && <SegmentedControl aria-label={t("delegationSendMode")} size="sm" value={mode} onValueChange={setMode}
            options={[{ value: "queue", label: t("delegationQueue") }, { value: "steer", label: t("delegationSteer") }]} />}
          <Button type="submit" variant="ink" size="icon" disabled={!draft.trim() || pending.length > 0} aria-label={t("delegationFollowUp")} className="rounded-full">
            <ArrowUp aria-hidden="true" />
          </Button>
        </div>
      </div>
    </form> : <footer className="flex items-center justify-between border-t border-hairline p-3 text-xs text-muted">
      {t("delegationObserve")}<Button onClick={onBack}>{t("delegationBack")}</Button>
    </footer>}
  </>;
}
