import { createPortal } from "react-dom";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ThreadSummary } from "@workloom/contracts";
import { MessageDialog } from "@/components/ui/action-dialogs";
import { MemberOutcome } from "@/features/thread/member-outcome";
import { threads } from "@/features/thread/api";
import { dismissFork, requestFork, useForks } from "@/features/thread/fork-command";
import { useThreadView } from "@/features/thread/thread-store";
import { useRewindNotice } from "@/features/thread/rewind-notice";
import type { useThreadIndex } from "@/features/thread/thread-index";
import { ArchiveFailureDialog } from "./archive-failure-dialog";

type Index = ReturnType<typeof useThreadIndex>;

export function ThreadLifecycleFeedback({ index, active, header, sidebar, jobs }: {
  index: Index; active: string | undefined; header: HTMLElement | null; sidebar: HTMLElement | null;
  jobs: (id: string) => void;
}) {
  const { t } = useTranslation("workbench");
  const { t: error } = useTranslation("errors");
  const forks = useForks();
  const view = useThreadView(active);
  const notice = useRewindNotice(active);
  const [checked, setChecked] = useState(new Set<string>());
  const row = active && index.byId.get(active);
  const snapshot = row && !row.readOnly && !row.archivedAt && !view?.seeded ? view?.snapshot : undefined;
  const visible = snapshot?.thread.id === active && snapshot && !snapshot.thread.readOnly && !snapshot.thread.archivedAt;
  const location = (id: string) => id === active && header ? header : sidebar;
  const pending = index.lifecycleGuards;
  const failure = Object.values(index.lifecycleErrors).find(item => index.byId.has(item.threadId) &&
    !pending.some(entry => entry.thread.id === item.threadId));
  const close = () => { if (failure) index.clearLifecycleError(failure.threadId); };
  const title = failure ? index.byId.get(failure.threadId)?.title ?? "" : "";
  const local = [...forks.values()];
  const rejected = local.find(item => item.failed && item.attempted && index.byId.has(item.sourceId));
  const remote = visible ? snapshot.pendingForks?.filter(item => !item.failed &&
    !local.some(other => other.targetId === item.targetId)).map(item => ({ ...item, sourceId: snapshot.thread.id, attempted: false, sending: false })) : [];
  const unknown = [...local, ...remote ?? []].filter(item => !item.failed && !item.sending);
  return <>
    {failure && (failure.action === "archive" && !failure.beforeWrite ?
      <ArchiveFailureDialog title={title} error={failure.error} onClose={close}
        onJobs={() => { close(); jobs(failure.threadId); }} onRefresh={() => { close(); index.refreshList(); }} /> :
      <MessageDialog open title={error(failure.action)} description={t(failure.beforeWrite ? "threadNotSent" : "threadRejected", { title })}
        onClose={close} closeLabel={t("outcomeClose")} />)}
    {index.pendingTitles.map(({ thread, target }) => {
      const slot = location(thread.id);
      if (!slot) return null;
      return createPortal(<MemberOutcome label={t("threadPending", { title: thread.title })}
        description={t("threadVerify", { title: thread.title, action: t("renameThread") })}
        initialOpen={index.renameAttempt === thread.id} check={() => index.checkTitle(thread, target)} />, slot, "rename:" + thread.id);
    })}
    {pending.map(({ thread, guard }) => {
      const slot = location(thread.id);
      return slot && createPortal(<MemberOutcome initialOpen={!!index.lifecycleErrors[thread.id]}
        label={t("threadPending", { title: thread.title })} description={t("threadVerify", { title: thread.title,
          action: t(({ archive: "archiveThread", restore: "restoreThread", delete: "deleteThreadAction", settle: "settle", unsettle: "unsettle" } as const)[guard.action]) })}
        check={() => index.checkLifecycle(thread.id, guard.commandId)} />, slot, guard.commandId);
    })}
    {rejected && <MessageDialog open title={t("forkTurn")} closeLabel={t("outcomeClose")}
      description={t(rejected.reason === "unsupported" ? "forkUnavailable" : rejected.reason === "no_terminal_turn" ? "forkIncomplete"
        : rejected.reason === "notSent" ? "forkNotSent" : "forkRejected", { id: rejected.targetId.slice(0, 8) })}
      onClose={() => dismissFork(rejected.sourceId, rejected.runId, rejected.targetId)} />}
    {unknown.map(item => {
      const source = index.byId.get(item.sourceId);
      const slot = location(item.sourceId);
      if (!source || source.readOnly || source.archivedAt || !slot || checked.has(item.targetId)) return null;
      return createPortal(<MemberOutcome initialOpen={!!item.attempted}
        label={t("forkPending", { title: source.title })} description={t("forkUnknown", { id: item.targetId.slice(0, 8) })}
        check={async () => {
          const child = await requestFork(item.sourceId, item.runId, item.targetId);
          if (child) {
            setChecked(previous => new Set(previous).add(item.targetId));
            index.seedThreadIfAbsent(child);
            index.refreshList();
          }
        }} />, slot, item.targetId);
    })}
    {visible && header && row && createPortal(<RewindFeedback key={row.id} thread={row}
      attempted={notice?.kind === "unknown"} refresh={index.refreshList} />, header)}
  </>;
}

function RewindFeedback({ thread, attempted, refresh }: { thread: ThreadSummary; attempted: boolean; refresh: () => void }) {
  const { t } = useTranslation("workbench");
  const [observation, setObservation] = useState<{ identity: string; present: boolean }>();
  const key = "workloom:rewind:" + thread.id;
  let guard;
  try { guard = JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; }
  if (!guard || guard.settled || guard.threadId !== thread.id || !guard.runId || !Number.isSafeInteger(guard.throughSeq)) return null;
  const identity = JSON.stringify(guard);
  return <MemberOutcome key={identity + attempted} label={t("rewindPendingCheck")} initialOpen={attempted}
    description={t(observation?.identity !== identity ? "rewindUnknown"
      : observation.present ? "rewindStillPresent" : "rewindAdvanced")}
    check={async () => {
      const result = await threads.snapshot(thread.id, new AbortController().signal, false);
      if (result.thread.id !== thread.id || result.thread.createdAt !== thread.createdAt || localStorage.getItem(key) !== identity) return;
      if (result.throughSeq >= guard.throughSeq) setObservation({ identity, present: result.runs.some(run => run.id === guard.runId) });
      refresh();
    }} />;
}
