import { Popover } from "@base-ui/react/popover";
import { ArrowLeft, ArrowUpRight, ChevronRight, Folder, SquarePen, Terminal, Users } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { DelegationMemberSummary, DelegationSummary, PendingRequest, Run } from "@workloom/contracts";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MaterialPortal } from "@/components/ui/material-portal";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { MessageMore } from "@/features/thread/message-more";
import { representativeTaskForMember } from "@/features/thread/member-projection";
import { ProcessSummary } from "@/features/thread/process-summary";
import { RuntimeRequestDock, RuntimeRequestView } from "@/features/thread/runtime-request-card";
import type { TaskProgressProjection } from "@/features/thread/task-progress/derive-task-progress";
import { OverviewPlanBadge, TaskPlanPanel } from "@/features/thread/task-progress/task-plan-panel";
import { cn } from "@/lib/cn";
import { resolveDelegationDisplayState, type DelegationRequests } from "@/lib/delegation-format";
import type { HistoryAttemptRecord } from "@/features/thread/task-progress/derive-task-progress";
import { HistoryAttemptsDialog } from "./task-progress-history-dialog";

export type OverviewJobItem = {
  id: string;
  name: string;
  status: "ready" | "running" | "failed";
  detail: string;
};

export interface TaskProgressOverviewSurfaceProps {
  projectName: string;
  threadTitle: string;
  threadId: string;
  projection: TaskProgressProjection;
  planOpen: boolean;
  onPlanOpenChange: (next: boolean) => void;
  overviewOpen: boolean;
  onOverviewOpenChange: (next: boolean, reason: "user" | "escape" | "programmatic") => void;
  members?: readonly DelegationMemberSummary[] | undefined;
  tasks?: readonly DelegationSummary[] | undefined;
  requests?: DelegationRequests | undefined;
  jobs?: readonly OverviewJobItem[] | undefined;
  pendingRequests?: readonly PendingRequest[] | undefined;
  onRespondRequest?: ((requestId: string, answer: unknown) => Promise<void>) | undefined;
  userPrompt: string;
  replyLead: string;
  replyNote: string;
  replyParagraphs?: readonly string[] | undefined;
  processToolsCount?: number | undefined;
  runStatus?: Run["status"] | "interrupted" | undefined;
  runDuration?: string | undefined;
  finishedAt?: string | undefined;
  historyAttempts?: readonly HistoryAttemptRecord[] | undefined;
  composer?: ReactNode;
  sandboxBar?: ReactNode;
  sidebarThreads?: readonly { id: string; title: string; branch?: string; active: boolean; onSelect?: () => void }[] | undefined;
  showSidebar?: boolean | undefined;
  fullViewport?: boolean | undefined;
  feedRef?: RefObject<HTMLDivElement | null> | undefined;
}

const WIDE_BREAKPOINT_PX = 1040;

const PROCESS_STATE_MAP = {
  offline: "offline", waitingApproval: "phaseWaitingApproval", waitingInput: "phaseWaitingAnswer",
  waitingRequest: "phaseWaitingRequest", held: "held", queued: "queued", stopping: "stopping",
  interrupted: "interrupted", cancelled: "stopped", failed: "failed", succeeded: "succeeded",
  finalizing: "running", running: "running",
} as const;

/**
 * Isomorphic Overview + Conversation surface aligned with approved `.local/table/overview.html`
 * and existing `FloatingJobs` / `ConversationPane` primitives.
 */
export function TaskProgressOverviewSurface({
  projectName, threadTitle, threadId, projection, planOpen, onPlanOpenChange, overviewOpen, onOverviewOpenChange,
  members = [], tasks = [], requests = [], jobs = [], pendingRequests = [], onRespondRequest,
  userPrompt, replyLead, replyNote, replyParagraphs = [], processToolsCount = 18,
  runStatus = "running", runDuration, finishedAt, historyAttempts = [], composer, sandboxBar,
  sidebarThreads = [], showSidebar = true, fullViewport = true, feedRef,
}: TaskProgressOverviewSurfaceProps) {
  const { t } = useTranslation("workbench");
  const articleRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const requestDockRef = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);

  useLayoutEffect(() => {
    const node = articleRef.current;
    if (!node) return;
    const sync = () => setWide(node.clientWidth >= WIDE_BREAKPOINT_PX);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Escape closes the pinned wide rail and restores focus to the same top-right trigger.
  useLayoutEffect(() => {
    if (!wide || !overviewOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || historyOpen || selectedMemberId) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [role="listbox"], [role="menu"]')) return;
      event.preventDefault();
      onOverviewOpenChange(false, "escape");
      triggerRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [wide, overviewOpen, historyOpen, selectedMemberId, onOverviewOpenChange]);

  const jobIssueCount = jobs.filter(job => job.status === "failed").length;
  const memberRows = members.flatMap(member => {
    const task = representativeTaskForMember(member, tasks);
    if (!task) return [];
    const state = resolveDelegationDisplayState(task, t, "member", requests, false, member.reuse.canFollowUp);
    return [{ member, task, state }];
  });
  const selectedMember = memberRows.find(row => row.member.childThreadId === selectedMemberId);
  const hasCurrentPlan = projection.placement === "current" && projection.hasPlan;
  const hasOverviewContent = hasCurrentPlan || memberRows.length > 0 || jobs.length > 0;
  const persistent = wide && overviewOpen && hasOverviewContent;
  const popupOpen = !wide && overviewOpen && hasOverviewContent;
  const unknown = projection.state === "unknown";
  const isTerminal =
    unknown || runStatus === "succeeded" || runStatus === "failed" || runStatus === "cancelled" || runStatus === "interrupted";

  function locateRequest() {
    if (!wide) onOverviewOpenChange(false, "programmatic");
    requestAnimationFrame(() => {
      requestDockRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      requestDockRef.current?.focus({ preventScroll: true });
    });
  }

  const overviewBody = (
    <div className="divide-y divide-hairline text-[13px]">
      {hasCurrentPlan && (
        <TaskPlanPanel
          variant="overview"
          projection={projection}
          open={planOpen}
          onOpenChange={onPlanOpenChange}
          onLocateRequest={pendingRequests.length > 0 ? locateRequest : undefined}
        />
      )}
      {memberRows.length > 0 && (
        <section data-overview-members="" className="p-[13px]">
          <div className="flex items-baseline gap-2">
            <h2 className="font-semibold text-primary">{t("taskPlanMembersTitle")}</h2>
            <span className="text-[12px] text-muted tabular-nums">{memberRows.length}</span>
          </div>
          <div className="mt-2.5 space-y-1">
            {memberRows.map(({ member, state }) => (
              <button
                key={member.childThreadId}
                type="button"
                data-overview-member={member.childThreadId}
                onClick={() => {
                  if (!wide) onOverviewOpenChange(false, "programmatic");
                  setSelectedMemberId(member.childThreadId);
                }}
                className="motion-interactive flex w-full cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-left hover:bg-hover focus-visible:outline-1.5 focus-visible:outline-offset-[-1px] focus-visible:outline-signal"
              >
                <Users aria-hidden="true" className="size-3.5 shrink-0 text-secondary" />
                <span data-i18n-preserve className="min-w-0 flex-1 truncate text-primary">{member.displayName}</span>
                <span className={cn("shrink-0 text-[12px]", state.textClass)}>{state.label}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {jobs.length > 0 && (
        <section data-overview-jobs="" className="p-[13px]">
          <div className="flex items-baseline gap-2">
            <h2 className="font-semibold text-primary">{t("jobsTitle")}</h2>
            <span className="text-[12px] text-muted tabular-nums">{jobs.length}</span>
          </div>
          <div className="mt-2.5 space-y-1.5">
            {jobs.map(job => (
              <div key={job.id} className="flex items-center gap-2 text-[12.5px]">
                <Terminal aria-hidden="true" className="size-3.5 shrink-0 text-secondary" />
                <span className="min-w-0 flex-1 truncate text-primary">{job.name}</span>
                <span className={cn("shrink-0 text-[12px]", job.status === "failed" ? "text-danger" : job.status === "ready" ? "text-sage" : "text-secondary")}>
                  {job.detail}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );

  const triggerNode = (
    <Button
      ref={triggerRef}
      size="sm"
      variant="secondary"
      data-overview-trigger=""
      aria-controls={`overview-box-${threadId}`}
      aria-expanded={overviewOpen && hasOverviewContent}
      onClick={() => onOverviewOpenChange(!overviewOpen, "user")}
      className="h-[30px] shrink-0 gap-1.5 rounded-[7px] border-transparent bg-subtle px-2.5 text-[13px] font-medium text-primary hover:bg-hover"
    >
      <span>{t("overviewTitle")}</span>
      <OverviewPlanBadge projection={projection} jobIssueCount={jobIssueCount} />
    </Button>
  );

  const threads = sidebarThreads.length > 0
    ? sidebarThreads
    : [{ id: threadId, title: threadTitle, branch: "feature/permissions", active: true }];

  return (
    <div data-thread-surface={threadId} className={cn("flex min-w-0 flex-col bg-surface text-primary", fullViewport ? "h-dvh" : "h-full min-h-[640px]")}>
      {sandboxBar}
      <div className="flex min-h-0 flex-1">
        {showSidebar && (
          <aside aria-label={t("list")} className="hidden w-[222px] shrink-0 flex-col border-r border-hairline bg-surface p-[15px] text-[13px] md:flex">
            <div className="flex items-center gap-2 px-1 py-1.5">
              <span className="font-semibold text-primary">Workloom</span>
              <span className="flex-1" />
              <SquarePen aria-hidden="true" className="size-4 text-secondary" />
            </div>
            <div className="mt-3 flex items-center gap-2 border-t border-hairline px-1 pt-3 text-primary">
              <Folder aria-hidden="true" className="size-4 shrink-0 text-secondary" />
              <span className="truncate font-semibold">{projectName}</span>
            </div>
            <div className="mt-2 space-y-1.5">
              {threads.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onSelect}
                  disabled={!item.onSelect}
                  className={cn(
                    "motion-interactive block w-full rounded-[8px] px-2.5 py-2 text-left text-[13px] disabled:cursor-default disabled:opacity-100",
                    item.active ? "bg-draft text-primary" : "text-secondary hover:bg-hover hover:text-primary",
                  )}
                >
                  <div className="truncate font-medium">{item.title}</div>
                  {item.branch && <div className="mt-0.5 truncate text-[12px] text-muted">{item.branch}</div>}
                </button>
              ))}
            </div>
          </aside>
        )}

        <article ref={articleRef} className="relative flex min-w-0 flex-1 flex-col bg-surface">
          <Popover.Root
            open={popupOpen}
            onOpenChange={next => onOverviewOpenChange(next, next ? "user" : "escape")}
          >
            <header className="flex h-11 shrink-0 items-center gap-2 border-b border-hairline px-3.5 text-[13px]">
              <Folder aria-hidden="true" className="size-4 shrink-0 text-secondary" />
              <span className="hidden shrink-0 text-secondary sm:inline">{projectName}</span>
              <span className="hidden shrink-0 text-muted sm:inline">/</span>
              <h1 className="min-w-0 flex-1 truncate font-semibold text-primary">{threadTitle}</h1>
              {hasOverviewContent && (wide ? triggerNode : <Popover.Trigger render={triggerNode} />)}
            </header>

            {selectedMember ? (
              <div className="flex min-h-0 flex-1 flex-col p-5 text-[14px]">
                <div className="mb-4 flex items-center gap-2 border-b border-hairline pb-3">
                  <Button size="sm" variant="ghost" onClick={() => setSelectedMemberId(null)}>
                    <ArrowLeft className="size-4" />
                    {t("taskPlanBackToMain")}
                  </Button>
                  <span className="text-muted">/</span>
                  <span className="font-semibold text-primary">{selectedMember.member.displayName}</span>
                  <span className={cn("ml-auto text-xs", selectedMember.state.textClass)}>{selectedMember.state.label}</span>
                </div>
                <p className="text-secondary">{t("taskPlanMemberDetailNote")}</p>
              </div>
            ) : (
              <>
                <div ref={feedRef} data-reading-viewport="" className={cn("min-h-0 flex-1 overflow-y-auto px-4 py-6", persistent && "pr-[304px]")}>
                  <div className="mx-auto w-full max-w-[740px] space-y-5 text-[14px] leading-[1.8]">
                    <div className="ml-auto w-fit max-w-[92%] rounded-[12px] bg-subtle px-4 py-2.5 text-primary">{userPrompt}</div>
                    <p className="text-primary">{replyLead}</p>
                    <div className="flex items-center gap-2 text-[12px] text-muted">
                      <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
                      <span>{t("processStepsCount", { count: processToolsCount })}</span>
                      {!isTerminal && projection.state !== "unknown" && !projection.hasPlan && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1.5 text-secondary">
                            <ProcessSummary state={PROCESS_STATE_MAP[projection.state]} elapsed={runDuration ?? null} />
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-primary">{replyNote}</p>
                    {replyParagraphs.map((paragraph, index) => (
                      <p key={index} className="text-secondary">{paragraph}</p>
                    ))}
                    {isTerminal && (
                      <div className="border-t border-hairline pt-3">
                        <MessageMore
                          finishedAt={finishedAt}
                          review={
                            <div className="flex flex-wrap items-center gap-2 text-xs text-secondary">
                              <span className="inline-flex items-center gap-1.5">
                                <StatusDot tone={unknown ? "amber" : runStatus === "succeeded" ? "sage" : runStatus === "failed" ? "danger" : runStatus === "interrupted" ? "amber" : "muted"} />
                                {unknown ? t("taskPlanEndedShortUnknown") : runStatus === "succeeded" ? t("completed") : runStatus === "failed" ? t("runFailed") : runStatus === "interrupted" ? t("interrupted") : t("cancelled")}
                              </span>
                              {runDuration && <span className="tabular-nums">· {runDuration}</span>}
                              {historyAttempts.length > 0 && (
                                <Button data-open-history="" size="xs" variant="ghost" className="min-h-7 px-2" onClick={() => setHistoryOpen(true)}>
                                  {t("runDetails")}
                                  <ArrowUpRight aria-hidden="true" className="size-3.5 text-secondary" />
                                </Button>
                              )}
                            </div>
                          }
                        />
                      </div>
                    )}
                  </div>
                </div>

                {persistent && (
                  <aside
                    id={`overview-box-${threadId}`}
                    aria-label={t("taskPlanOverviewAria")}
                    className={popoverSurfaceClass("absolute right-3 top-[54px] z-10 max-h-[calc(100%-66px)] w-[280px] overflow-y-auto rounded-[16px]")}
                  >
                    {overviewBody}
                  </aside>
                )}

                <MaterialPortal as={Popover.Portal}>
                  <Popover.Positioner align="end" sideOffset={6} collisionPadding={8} className="z-20">
                    <Popover.Popup
                      id={`overview-box-${threadId}`}
                      aria-label={t("taskPlanOverviewAria")}
                      className={popoverSurfaceClass("max-h-[min(72dvh,var(--available-height))] w-[min(340px,calc(100vw-16px))] overflow-y-auto rounded-[16px]")}
                    >
                      {overviewBody}
                    </Popover.Popup>
                  </Popover.Positioner>
                </MaterialPortal>

                <div data-composer-dock="" className={cn("shrink-0 bg-canvas px-4 pb-3 pt-2", persistent && "pr-[304px]")}>
                  <div className="mx-auto w-full max-w-[740px]">
                    {pendingRequests.length > 0 && onRespondRequest && (
                      <RuntimeRequestDock ref={requestDockRef} pendingApproval>
                        {pendingRequests.map(request => (
                          <RuntimeRequestView key={request.id} source={threadTitle} request={request} onRespond={async answer => { await onRespondRequest(request.id, answer); }} />
                        ))}
                      </RuntimeRequestDock>
                    )}
                    {composer}
                  </div>
                </div>
              </>
            )}
          </Popover.Root>
        </article>
      </div>

      {historyAttempts.length > 0 && (
        <HistoryAttemptsDialog
          key={historyAttempts.map(item => item.id).join(",")}
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          attempts={historyAttempts}
        />
      )}
    </div>
  );
}
