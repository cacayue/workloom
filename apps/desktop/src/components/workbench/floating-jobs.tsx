import { OutcomeDialog } from "@/features/thread/pending-outcome";
import { JobUnconfirmed, pendingJobIds, pendingJobAction } from "@/features/thread/job-restart";
import { isSendRejected } from "@/features/thread/thread-failure";
import { RevealJobs } from "@/features/thread/run-jobs";
import { ConfirmDialog } from "@/components/ui/action-dialogs";
import { resolveDelegationDisplayState } from "@/lib/delegation-format";
import { representativeTaskForMember } from "@/features/thread/member-projection";
import { deriveTaskProgress, type FloatingTaskProgress } from "@/features/thread/task-progress/derive-task-progress";
import { useTaskProgressDisclosure } from "@/features/thread/task-progress/disclosure-store";
import { OverviewPlanBadge, TaskPlanPanel } from "@/features/thread/task-progress/task-plan-panel";
import { Popover } from "@base-ui/react/popover";
import { Dialog } from "@/components/ui/dialog";
import { MaterialPortal } from "@/components/ui/material-portal";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { useTranslation } from "react-i18next";
import { ChevronDown, Users, CircleAlert, CircleCheck, FileClock, LoaderCircle, Terminal, X } from "lucide-react";
import { type ComponentProps, type ReactNode, useContext, useLayoutEffect, useRef, useState } from "react";
import type { JobView, BackgroundJob as Job } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { SelectedCrewCard } from "./selected-crew-card";
import { BoardReader, WorkingBoardWorkbench } from "./working-board";

type Action = "stop" | "restart" | "retry" | "check";
type Props = Omit<ComponentProps<typeof WorkingBoardWorkbench>, "jobs" | "renderParent"> & {
  renderConversation: (content: (thread: string, run: string) => ReactNode, ...args: Parameters<ComponentProps<typeof WorkingBoardWorkbench>["renderParent"]>) => ReactNode;
  controlsEnabled?: boolean;
  jobs: readonly Job[] | "loading" | "error";
  refresh: () => void;
  threadId: string;
  execute: (threadId: string, id: string, action: Action) => Promise<void>;
  snapshots: JobView["snapshots"];
  snapshot?: ReactNode;
  live?: ReactNode;
  deleted?: boolean;
  taskProgress?: FloatingTaskProgress | undefined;
};
const active = (job: Job) => ["ready", "running", "starting"].includes(job.status);
const WIDE_BREAKPOINT_PX = 1040;

export function FloatingJobs(props: Props) {
  return <ThreadJobs key={props.threadId} {...props} />;
}

function ThreadJobs({ controlsEnabled = true, selectedCrew, board, members = [], threadId, jobs, refresh, execute, snapshots, snapshot, live, deleted, taskProgress, renderConversation, ...workbench }: Props) {
  const { t } = useTranslation("workbench");
  const labels = { completed: t("jobsCompleted"), ready: t("jobsReady"), running: t("jobsRunning"), failed: t("jobsFailed"), stopped: t("jobsStopped"), unknown: t("jobsUnknown"), starting: t("jobsStarting") };
  const [page, setPage] = useState<"log" | "live" | "snapshot" | null>(null);
  const [id, select] = useState("");
  const [confirmation, confirm] = useState<"stop" | "restart" | null>(null);
  const [busy, setBusy] = useState(false);
  const [, refreshGuards] = useState(0);
  const [requested, requestCheck] = useState<string>();
  const pendingIds = controlsEnabled ? pendingJobIds(threadId).filter(jobId => !busy || jobId !== id) : [];
  const checkPending = pendingJobAction(threadId, id);
  const root = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [wide, setWide] = useState(false);
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const openMember = useRef<((id: string) => void) | null>(null);

  const projection = taskProgress
    ? deriveTaskProgress({
        runStatus: taskProgress.runStatus,
        attemptId: taskProgress.attemptId,
        snapshot: taskProgress.snapshot,
        pendingRequests: taskProgress.pendingRequests,
        waitingConfirmation: taskProgress.waitingConfirmation,
        connected: taskProgress.connected,
        holdingQueue: taskProgress.holdingQueue,
        stopping: taskProgress.stopping,
        members,
        target: "current",
      })
    : undefined;
  const hasCurrentPlan = Boolean(projection && projection.placement === "current" && projection.hasPlan);
  const { overviewHidden, planOpen, setOverviewHidden, setPlanOpen } = useTaskProgressDisclosure({
    threadId,
    projection,
    ready: taskProgress?.ready ?? true,
  });

  const pinned = wide && !overviewHidden;
  useLayoutEffect(() => {
    const node = root.current!;
    const sync = () => setWide(node.clientWidth >= WIDE_BREAKPOINT_PX);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const [failureState, setFailureState] = useState<{
    owner: string; jobId: string; key: "jobsActionError" | "changeNotSent";
  }>();
  const error = failureState?.owner === threadId && failureState.jobId === id ? t(failureState.key) : "";
  const rows = typeof jobs === "string" ? [] : jobs.filter(job => job.threadId === threadId);
  const current = rows.find(job => job.id === id);
  const count = rows.filter(active).length;
  const issues = rows.filter(job => job.status === "failed" || job.status === "unknown");
  const ordered = [...issues, ...rows.filter(active), ...rows.filter(job => !active(job) && !issues.includes(job))];
  const saved = snapshots.find(item => item.id === id);
  function navigate(next: typeof page, job?: Job) {
    if (busy) return;

    if (job) select(job.id);
    confirm(null);
    setFailureState(undefined);

    setPage(next);
  }
  async function run(action: Action) {
    if (busy || !controlsEnabled) return;
    if (action === "check" || pendingJobAction(threadId, id)) {
      confirm(null);
      setPage(null);
      setOpen(false);
      requestCheck(id);
      return;
    }
    setBusy(true);
    setFailureState(undefined);
    try {
      await execute(threadId, id, action);
      confirm(null);
      setPage(null);
    } catch (cause) {
      const pending = pendingJobAction(threadId, id);
      if (pending) {
        confirm(null);
        setPage(null);
        setOpen(false);
        requestCheck(id);
      } else {
        setFailureState({ owner: threadId, jobId: id, key: isSendRejected(cause) ? "jobsActionError" : "changeNotSent" });
      }
    } finally {
      setBusy(false);
    }
  }
  function launch(job: Job, label: string) {
    if (!job.preview || job.status !== "ready") return null;
    return live ? <Button variant="outline" onClick={() => { navigate("live", job); }}>{label}</Button>
      : <a href={job.preview} target="_blank" rel="noreferrer" className="rounded-md border border-hairline px-2 py-1 text-xs hover:bg-hover">{label}</a>;
  }
  const blocks = board && typeof board.view !== "string" ? board.view.blocks.filter(block => !block.superseded) : [];
  const latest = blocks.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const note = latest.find(block => block.kind === "decision") ?? latest[0];
  const people = members.flatMap(member => {
    const task = representativeTaskForMember(member, workbench.tasks ?? []);
    if (!task) return [];
    const state = resolveDelegationDisplayState(task, t, "member", workbench.requests ?? [], !!workbench.cancellingIds?.has(task.id), member.reuse.canFollowUp);
    const pending = workbench.requests?.some(item => item.task.id === task.id) ?? false;
    return [{ member, task, state, pending }];
  }).sort((a, b) => Number(b.pending) - Number(a.pending));
  const waiting = people.filter(item => item.pending).length;
  const jobIssueCount = jobs === "error" ? 1 : issues.length;
  const [folded, fold] = useState<readonly string[]>([]);
  const reveal = useContext(RevealJobs);
  const [handled, setHandled] = useState<typeof reveal>(null);
  if (reveal?.threadId === threadId && handled !== reveal) {
    setHandled(reveal);
    setOverviewHidden(false, true);
    setOpen(!wide);
    setAll(true);
    fold(folded.filter(title => title !== t("jobsTitle")));
  }
  const crew = selectedCrew?.value.selectedPresetIds.length ? selectedCrew : undefined;
  const hasContent = !!(hasCurrentPlan || all || crew || rows.length || typeof jobs === "string" || note || people.length || (board && typeof board.view === "string"));
  const persistent = pinned && hasContent;
  const popupOpen = open && !persistent && hasContent;

  // Escape closes the pinned wide rail and restores focus to the same top-right trigger.
  useLayoutEffect(() => {
    if (!persistent) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.key !== "Escape" || page !== null || confirmation !== null || boardOpen) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"], [role="dialog"], [role="listbox"], [role="menu"]')) return;
      event.preventDefault();
      setOverviewHidden(true, true);
      triggerRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [persistent, page, confirmation, boardOpen, setOverviewHidden]);

  function locateRequest() {
    if (!wide) setOpen(false);
    requestAnimationFrame(() => {
      const container = root.current;
      if (!container) return;
      const target =
        container.querySelector<HTMLElement>("[data-runtime-request]") ??
        container.querySelector<HTMLElement>("[data-pending-approval-dock]");
      if (!target) return;
      target.scrollIntoView({ behavior: "smooth", block: "nearest" });
      target.focus({ preventScroll: true });
    });
  }

  function section(title: string, info: string, content: ReactNode) {
    const collapsed = folded.includes(title);
    return <section className="p-3">
      <button type="button" aria-expanded={!collapsed} className="flex w-full items-center gap-2 text-left font-medium hover:text-secondary"
        onClick={() => fold(collapsed ? folded.filter(item => item !== title) : [...folded, title])}>
        <ChevronDown className={collapsed ? "size-3.5 -rotate-90" : "size-3.5"} />{title}
        <span className="ml-auto text-xs font-normal text-secondary">{info}</span>
      </button>
      {!collapsed && <div className="mt-2">{content}</div>}
    </section>;
  }
  const summary = <div className="divide-y divide-hairline text-[13px]">
    {hasCurrentPlan && projection && (
      <TaskPlanPanel
        variant="overview"
        projection={projection}
        open={planOpen}
        onOpenChange={setPlanOpen}
        onLocateRequest={taskProgress?.pendingRequests?.length ? locateRequest : undefined}
      />
    )}
    {crew && <SelectedCrewCard compact {...crew} />}
    {(all || rows.length > 0 || typeof jobs === "string") && section(t("jobsTitle"), [issues.length ? t("overviewIssues", { count: issues.length }) : "", count ? t("overviewRunning", { count }) : ""].filter(Boolean).join(" · "), <>
      {jobs === "loading" ? <output>{t("jobsLoading")}</output> : jobs === "error" ?
        <p role="alert">{t("jobsError")}<Button onClick={refresh}>{t("jobsReload")}</Button></p> :
        !rows.length ? <p>{t("jobsEmpty")}</p> : (all ? ordered : ordered.slice(0, Math.max(3, issues.length))).map(job =>
          <div key={job.id} className="flex items-center gap-1 py-1.5">
            <button className="min-w-0 flex-1 text-left" onClick={() => navigate("log", job)}>
              <span className="flex gap-1.5"><Status job={job} /><span className="truncate" title={job.name}>{job.name}</span></span>
              <span className={issues.includes(job) ? "block truncate text-xs text-danger" : "block truncate text-xs text-secondary"}>{labels[job.status]}</span>
            </button>
            {launch(job, t("jobsOpen"))}
            <Button size="xs" onClick={() => navigate("log", job)}>{t("jobsLog")}</Button>
            {active(job) && <Button size="xs" variant="outline" disabled={busy || !!pendingJobAction(threadId, job.id)} aria-label={t("jobsStop") + " " + job.name}
              onClick={() => { if (!busy) { select(job.id); setFailureState(undefined); confirm("stop"); } }}>{t("jobsStop")}</Button>}
          </div>)}
      {ordered.length > Math.max(3, issues.length) && <Button size="xs" onClick={() => setAll(!all)}>{all ? t("overviewLess") : t("overviewAll", { count: ordered.length })}</Button>}
    </>)}
    {board && (note || typeof board.view === "string") && section(t("boardTitle"), note?.kind === "decision" ? t("overviewDecision") : "",
      <button id="board-open" className="w-full text-left hover:underline" onClick={() => setBoardOpen(true)}>
        <span className="line-clamp-2 leading-5">{note?.title ?? (board.view === "loading" ? t("boardLoading") : t("boardFailed"))}</span>
        <span className="mt-1 block text-xs text-secondary">{t("overviewRead")} →</span>
      </button>)}
    {people.length > 0 && section(t("overviewMembers"), String(people.length), people.map(({ member, task, state }) =>
      <button key={member.childThreadId} className="flex w-full items-center gap-2 rounded-md py-2 text-left hover:bg-hover" onClick={() => {
        setOpen(false);
        openMember.current?.(member.childThreadId);
      }}>
        <Users className="size-3.5 text-secondary" /><span className="min-w-0 flex-1 truncate">{member.displayName}{task.role && " · " + task.role}</span>
        <span className={"text-xs " + state.textClass}>{state.label}</span>
      </button>))}
  </div>;
  const failure = error && <p role="alert" className="text-danger">{error}</p>;
  function cancel() {
    setFailureState(undefined);
    confirm(null);
  }
  const triggerNode = (
    <Button
      ref={triggerRef}
      size="sm"
      variant="secondary"
      data-overview-trigger=""
      aria-controls={`overview-box-${threadId}`}
      aria-expanded={wide ? persistent : popupOpen}
      onClick={() => {
        if (wide) {
          setOverviewHidden(!overviewHidden, true);
          setOpen(false);
        } else {
          setOpen(!open);
        }
      }}
      className="h-[30px] shrink-0 gap-1.5 rounded-[7px] border-transparent bg-subtle px-2.5 text-[13px] font-medium text-primary hover:bg-hover"
    >
      <span>{t("overviewTitle")}</span>
      {projection ? (
        <OverviewPlanBadge projection={projection} jobIssueCount={jobIssueCount} />
      ) : jobIssueCount > 0 ? (
        <span data-plan-alert="" className="text-[13px] font-medium leading-none text-danger">
          {jobs === "error" ? t("jobsError") : t("overviewIssues", { count: issues.length })}
        </span>
      ) : null}
      {waiting > 0 && jobIssueCount === 0 && !projection?.priorityAlertKind && (
        <span className="text-[13px] font-medium leading-none text-amber">
          {t("overviewWaiting", { count: waiting })}
        </span>
      )}
    </Button>
  );
  return <div ref={root} className={"relative flex min-w-0 flex-col bg-canvas text-primary " + (workbench.fullViewport ? "h-dvh" : "h-full")}>
    <Popover.Root open={popupOpen} onOpenChange={next => {
      if (!busy && !confirmation && !page && !boardOpen) setOpen(next);
    }}>
      {(hasContent || workbench.showHeader || pendingIds.length > 0) && <header className="@container/thread-header flex h-10 shrink-0 items-center justify-end gap-2 border-b border-hairline px-3 text-sm">
        {!workbench.titleInBar && <h1 className="min-w-0 flex-1 truncate">{workbench.title}</h1>}
        {pendingIds.map(jobId => {
          const stopping = pendingJobAction(threadId, jobId) === "stop";
          const label = t(stopping ? "jobsStopPending" : "jobsRestartPending");
          const name = rows.find(row => row.id === jobId)?.name ?? jobId;
          return <OutcomeDialog key={jobId} initialOpen={false} requested={requested === jobId}
            dismiss={() => requestCheck(undefined)} label={label} title={label + " · " + name}
            description={t(stopping ? "jobsStopReadOnly" : "jobsReadOnly")} check={async () => {
              try {
                await execute(threadId, jobId, "check");
                refreshGuards(value => value + 1);
                requestCheck(undefined);
              } catch (cause) {
                if (!(cause instanceof JobUnconfirmed)) throw cause;
              }
            }} />;
        })}
        {hasContent && (wide ? triggerNode : <Popover.Trigger render={triggerNode} />)}
      </header>}
      {persistent && <aside id={`overview-box-${threadId}`} aria-label={t("taskPlanOverviewAria")} className={popoverSurfaceClass("absolute right-3 top-13 z-10 max-h-[calc(100%-64px)] w-[280px] overflow-y-auto rounded-[16px]")}>{summary}</aside>}
      <MaterialPortal as={Popover.Portal}>
        <Popover.Positioner align="end" sideOffset={6} collisionPadding={8} className="z-20">
          <Popover.Popup id={`overview-box-${threadId}`} aria-label={t("taskPlanOverviewAria")} className={popoverSurfaceClass("max-h-[min(75dvh,var(--available-height))] w-[min(340px,calc(100vw-16px))] overflow-auto rounded-[16px]")}>{summary}</Popover.Popup>
        </Popover.Positioner>
      </MaterialPortal>
      {board && <Dialog keepMounted size="lg" chrome="inspection" title={t("boardTitle")} open={boardOpen} onOpenChange={setBoardOpen}>
        <BoardReader key={board.parentThreadId} {...board} members={members} onClose={() => setBoardOpen(false)} />
      </Dialog>}
      <Dialog open={page === "snapshot" || page === "live"} size="lg" title={page === "live" ? t("jobsLive") : saved?.name ?? t("jobsVersion")} onOpenChange={() => navigate(null)}>
        {page === "live" ? live : !saved ? t("jobsRemoved") : snapshot ?? (<iframe title={saved.name} sandbox="allow-scripts" className="h-[65dvh] w-full bg-white" src={saved.url} />)}
      </Dialog>
          <Dialog open={page === "log"} size="lg" chrome="centered" title={t("jobsLogs")} dismissDisabled={busy}
            onOpenChange={next => { if (!next) navigate(null); }}>
            <header className="flex items-center gap-2 border-b border-hairline px-4 py-3 text-sm">
              <h2 className="min-w-0 flex-1 truncate font-medium">{t("jobsLogs")} · {current?.name}</h2>
              {current && labels[current.status]}
              <Button size="iconSm" aria-label={t("jobsClose")} disabled={busy} onClick={() => navigate(null)}><X /></Button>
            </header>
            {!current ? <p className="p-4">{t("jobsMissing")}</p> : <>
              <pre className="min-h-0 overflow-auto whitespace-pre-wrap break-all bg-canvas p-4 font-mono text-xs leading-6">{current.log}</pre>
              <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline p-3 text-sm">
                {!confirmation && failure}
                {checkPending ? (
                  <Button variant="outline" disabled={busy} onClick={() => void run("check")}>
                    {busy ? t("jobsPending") : t("recoveryCheckReceipt")}
                  </Button>
                ) : current.status === "unknown" ? t("jobsUnverified") :
                  <Button variant="outline" disabled={busy} onClick={() => active(current) ? confirm("restart") : void run("retry")}>{busy ? t("jobsPending") : active(current) ? t("jobsRestart") : t("jobsRetry")}</Button>}
              </footer>
            </>}
          </Dialog>
          <ConfirmDialog open={!!confirmation} title={t("jobsConfirm")} intent="danger" pending={busy}
            description={!current ? t("jobsMissing") : !active(current) ? labels[current.status] :
              t(confirmation === "stop" ? "jobsStopImpact" : "jobsRestartImpact", { name: current.name })}
            error={error} cancelLabel={t("jobsCancel")}
            confirmLabel={busy ? t("jobsPending") : t(confirmation === "stop" ? "jobsConfirmStop" : "jobsConfirmRestart")}
            confirmDisabled={!!checkPending || !current || !active(current)} onCancel={cancel}
            onConfirm={() => confirmation && void run(confirmation)} />
      <div className={persistent ? "min-h-0 flex-1 pr-[304px]" : "min-h-0 flex-1"}>
        <WorkingBoardWorkbench {...workbench} externalRoster={openMember} members={members} fullViewport={false} showHeader={false} renderParent={(...args) => <>
          {renderConversation((owner, runId) => {
    if (threadId !== owner) return null;
    const tasks = rows.filter(job => job.runId === runId);
    const versions = snapshots.filter(item => item.runId === runId);
    if (!tasks.length && !versions.length && !deleted && !snapshot) return null;
    return <div className="divide-y divide-hairline rounded-xl border border-hairline bg-surface text-sm">
      {(tasks.length > 0 || typeof jobs === "string" || !!snapshot) && <div className="flex flex-wrap items-center gap-2 p-3">
        <Terminal className="size-4" /><span className="min-w-0 flex-1 break-words">{tasks.length > 1 ? t("jobsTitle") + " · " + tasks.length : tasks[0]?.name ?? t("jobsTitle")}</span>
        {tasks.length === 1 && <span className="text-xs text-secondary">{labels[tasks[0]!.status]}</span>}
        {wide ? <Button onClick={() => { setOverviewHidden(false, true); fold([]); setAll(true); }}>{t("jobsView")}</Button> :
          <Popover.Trigger onClick={() => { fold([]); setAll(true); }} render={<Button />}>{t("jobsView")}</Popover.Trigger>}
        {tasks.map(job => job.status === "ready" && <span key={job.id}>{launch(job, t("jobsLaunch"))}</span>)}
      </div>}
      {versions.map(item => <div key={item.id} className="flex flex-wrap items-center gap-2 p-3">
        <FileClock className="size-4" /><span className="min-w-0 flex-1 break-words">{item.name}</span>
        <Button variant="outline" onClick={() => { select(item.id); navigate("snapshot"); }}>{t("jobsSaved")}</Button>
      </div>)}
      {deleted && <p className="p-3">{t("jobsDeleted")}</p>}
    </div>;
  }, ...args)}
        </>} />
      </div>
    </Popover.Root>
  </div>;
}

function Status({ job }: { job: Job }) {
  const issue = job.status === "failed" || job.status === "unknown";
  const Icon = issue ? CircleAlert : job.status === "ready" ? CircleCheck : job.status === "starting" ? LoaderCircle : Terminal;
  return <Icon aria-hidden className={issue ? "mt-0.5 size-4 shrink-0 text-danger" : "mt-0.5 size-4 shrink-0 text-secondary"} />;
}
