import { useEffect, useMemo, useRef, useState } from "react";
import { FileCode2 } from "lucide-react";
import type { RespondRuntimeRequestBody } from "@workloom/contracts";
import { Badge } from "@/components/ui/badge";
import { TooltipProvider } from "@/components/ui/tooltip";
import { MessageMarkdown } from "@/features/thread/message-markdown";
import { TurnDiffTreeCard } from "@/features/thread/turn-diff-tree-card";
import { ProcessTrace } from "./reply-batch1-process";
import { TaskProgressCard } from "./reply-batch1-task-progress";
import { Batch2DecisionCard, Batch2DecisionReceiptRow } from "./reply-batch2-decision-card";
import { validateSubmittedDecision, type DecisionReceiptItem } from "./reply-batch2-fixtures";
import { buildLocalDecisionReceipt } from "./reply-batch2-scenarios";
import { Batch3ComposerFooter, Batch3ReplayToolbar } from "./reply-batch3-controls";
import {
  CURRENT_TURN_DIFF,
  HISTORY_TURN_DIFF,
  type Batch3TurnDiff,
} from "./reply-batch3-diff-fixtures";
import {
  BATCH3_APPROVAL_ITEM,
  BATCH3_DEFAULT_DRAFT,
  BATCH3_DEFAULT_RECIPIENT_ID,
  BATCH3_INITIAL_MEMBERS,
  BATCH3_MAIN_THREAD_ID,
  BATCH3_PLAN_COMPLETED,
  BATCH3_PROSE_CURRENT,
  BATCH3_PROSE_HISTORY,
  BATCH3_TRACE_ENTRIES,
  PARENT_REPORT_FILE,
  type Batch3Member,
  type Batch3ScenarioId,
} from "./reply-batch3-fixtures";
import { Batch3Inspector } from "./reply-batch3-inspector";
import { Batch3MemberRows } from "./reply-batch3-members";
import {
  makeMemberTab,
  memberTabId,
  scopedFileTabId,
  turnDiffTabId,
  upsertTab,
  type Batch3Tab,
} from "./reply-batch3-tabs";

const EMPTY_FILES: readonly string[] = [];

function initialTabsFor(scenario: Batch3ScenarioId): readonly Batch3Tab[] {
  if (scenario === "history-roundtrip") {
    return [
      {
        id: turnDiffTabId(HISTORY_TURN_DIFF.runId),
        kind: "diff",
        title: HISTORY_TURN_DIFF.shortLabel,
        runId: HISTORY_TURN_DIFF.runId,
        label: HISTORY_TURN_DIFF.label,
      },
    ];
  }
  if (scenario === "diff-exceptions") {
    return [
      {
        id: turnDiffTabId(CURRENT_TURN_DIFF.runId),
        kind: "diff",
        title: CURRENT_TURN_DIFF.shortLabel,
        runId: CURRENT_TURN_DIFF.runId,
        label: CURRENT_TURN_DIFF.label,
      },
    ];
  }
  if (scenario === "same-name-members") return [makeMemberTab(BATCH3_INITIAL_MEMBERS[0]!)];
  return [];
}

export function ReplyBatch3Review({
  initialScenario = "overview",
}: {
  initialScenario?: Batch3ScenarioId;
}) {
  const [scenario, setScenario] = useState<Batch3ScenarioId>(initialScenario);
  const [members, setMembers] = useState<readonly Batch3Member[]>(BATCH3_INITIAL_MEMBERS);
  const [unreadByMember, setUnreadByMember] = useState<Record<string, number>>({});
  const [memberDrafts, setMemberDrafts] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState(BATCH3_DEFAULT_DRAFT);
  const [recipientId, setRecipientId] = useState(BATCH3_DEFAULT_RECIPIENT_ID);
  const [traceOpen, setTraceOpen] = useState(false);
  const [focusReq, setFocusReq] = useState<{ stepNumber: number; seq: number } | null>(null);
  const [taskOpen, setTaskOpen] = useState(false);
  const [approvalPending, setApprovalPending] = useState(true);
  const [approvalSubmitting, setApprovalSubmitting] = useState(false);
  const [approvalReceipt, setApprovalReceipt] = useState<DecisionReceiptItem | null>(null);
  const [truncated, setTruncated] = useState(initialScenario === "diff-exceptions");
  const [simulateError, setSimulateError] = useState(initialScenario === "diff-exceptions");
  const [panelOpen, setPanelOpen] = useState(() => initialTabsFor(initialScenario).length > 0);
  const [panelWidth, setPanelWidth] = useState(480);
  const [tabs, setTabs] = useState<readonly Batch3Tab[]>(() => initialTabsFor(initialScenario));
  const [activeTabId, setActiveTabId] = useState<string | null>(
    () => initialTabsFor(initialScenario)[0]?.id ?? null,
  );
  const [selectedPathByRun, setSelectedPathByRun] = useState<Record<string, string>>({
    [HISTORY_TURN_DIFF.runId]: "docs/guides/refund-export.md",
    [CURRENT_TURN_DIFF.runId]: "docs/notes.md",
  });
  const [replayNote, setReplayNote] = useState("");
  const [msgSeq, setMsgSeq] = useState(1);

  const panelRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const reportTriggerRef = useRef(new Map<string, HTMLButtonElement>());
  const diffScrollPositions = useRef(new Map<string, number>());

  const turnsByRunId = useMemo<Record<string, Batch3TurnDiff>>(
    () => ({
      [HISTORY_TURN_DIFF.runId]: HISTORY_TURN_DIFF,
      [CURRENT_TURN_DIFF.runId]: CURRENT_TURN_DIFF,
    }),
    [],
  );

  // Running members keep ticking even when their right-panel tab is closed.
  useEffect(() => {
    const timer = setInterval(() => {
      setMembers((prev) =>
        prev.some((m) => m.running)
          ? prev.map((m) => (m.running ? { ...m, elapsedSeconds: m.elapsedSeconds + 1 } : m))
          : prev,
      );
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;
  const activeMemberId = panelOpen && activeTab?.kind === "member" ? activeTab.childThreadId : null;
  const activeDiffRunId = panelOpen && activeTab?.kind === "diff" ? activeTab.runId : null;

  function applyScenario(nextId: Batch3ScenarioId) {
    setScenario(nextId);
    setTruncated(nextId === "diff-exceptions");
    setSimulateError(nextId === "diff-exceptions");
    setReplayNote("");
    const nextTabs = initialTabsFor(nextId);
    if (nextTabs.length > 0) {
      setTabs((prev) => upsertTab(prev, nextTabs[0]!));
      setActiveTabId(nextTabs[0]!.id);
      setPanelOpen(true);
    } else {
      setPanelOpen(false);
    }
  }

  function openMember(member: Batch3Member, button: HTMLButtonElement) {
    triggerRef.current = button;
    const tab = makeMemberTab(member);
    setTabs((prev) => upsertTab(prev, tab));
    setActiveTabId(tab.id);
    setUnreadByMember((prev) =>
      prev[member.childThreadId] ? { ...prev, [member.childThreadId]: 0 } : prev,
    );
    setPanelOpen(true);
    setReplayNote(`已打开${tab.title}`);
    requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));
  }

  function openMemberReport(member: Batch3Member, button: HTMLButtonElement) {
    reportTriggerRef.current.set(member.childThreadId, button);
    const id = scopedFileTabId(member.childThreadId, member.report.path, false);
    setTabs((prev) =>
      upsertTab(prev, {
        id,
        kind: "file",
        title: `报告 · ${member.roleBadge}`,
        path: member.report.path,
        sourceThreadId: member.childThreadId,
        sourceLabel: `${member.title} · ${member.roleBadge}`,
      }),
    );
    setActiveTabId(id);
    setPanelOpen(true);
    setReplayNote(`已打开报告 · ${member.roleBadge}`);
  }

  function openParentReport(button: HTMLButtonElement) {
    triggerRef.current = button;
    const id = scopedFileTabId(BATCH3_MAIN_THREAD_ID, PARENT_REPORT_FILE.path, true);
    setTabs((prev) =>
      upsertTab(prev, {
        id,
        kind: "file",
        title: "报告 · 主线程",
        path: PARENT_REPORT_FILE.path,
        sourceThreadId: BATCH3_MAIN_THREAD_ID,
        sourceLabel: "主线程",
      }),
    );
    setActiveTabId(id);
    setPanelOpen(true);
    setReplayNote("已打开主线程汇总报告");
  }

  function openTurnReport(turn: Batch3TurnDiff) {
    const report = turn.reportFile;
    if (!report) return;
    const id = scopedFileTabId(BATCH3_MAIN_THREAD_ID, report.path, true, turn.runId);
    setTabs((prev) =>
      upsertTab(prev, {
        id,
        kind: "file",
        title: `报告 · ${turn.shortLabel}`,
        path: report.path,
        sourceThreadId: BATCH3_MAIN_THREAD_ID,
        sourceLabel: turn.label,
        originRunId: turn.runId,
      }),
    );
    setActiveTabId(id);
    setPanelOpen(true);
    setReplayNote(`已打开${turn.label}报告`);
  }

  function openTurnDiff(turn: Batch3TurnDiff, button: HTMLButtonElement, path?: string) {
    triggerRef.current = button;
    const id = turnDiffTabId(turn.runId);
    if (path) setSelectedPathByRun((prev) => ({ ...prev, [turn.runId]: path }));
    setTabs((prev) =>
      upsertTab(prev, {
        id,
        kind: "diff",
        title: turn.shortLabel,
        runId: turn.runId,
        label: turn.label,
      }),
    );
    setActiveTabId(id);
    setPanelOpen(true);
    setReplayNote(`已打开${turn.label}变更`);
    requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));
  }

  function switchTurnInInspector(runId: string) {
    const turn = turnsByRunId[runId];
    if (!turn) return;
    const id = turnDiffTabId(runId);
    setTabs((prev) =>
      upsertTab(prev, {
        id,
        kind: "diff",
        title: turn.shortLabel,
        runId: turn.runId,
        label: turn.label,
      }),
    );
    setActiveTabId(id);
    setPanelOpen(true);
    setReplayNote(`已切到${turn.label}`);
  }

  function closeTab(tabId: string) {
    const closing = tabs.find((t) => t.id === tabId);
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === tabId);
      const next = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        const sourceId =
          closing?.kind === "file"
            ? closing.originRunId
              ? turnDiffTabId(closing.originRunId)
              : memberTabId(closing.sourceThreadId)
            : null;
        const fallback =
          next.find((tab) => tab.id === sourceId) ?? next[idx] ?? next[idx - 1] ?? null;
        setActiveTabId(fallback?.id ?? null);
        if (!fallback) setPanelOpen(false);
      }
      return next;
    });
    if (
      closing?.kind === "file" &&
      !closing.originRunId &&
      closing.sourceThreadId !== BATCH3_MAIN_THREAD_ID
    ) {
      const target = reportTriggerRef.current.get(closing.sourceThreadId);
      requestAnimationFrame(() => target?.focus({ preventScroll: true }));
    } else if (closing?.kind === "member") {
      setReplayNote(`已关闭${closing.title}标签，任务继续运行`);
    }
  }

  function closePanel() {
    setPanelOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
  }

  function handleBackFromReport(tab: Extract<Batch3Tab, { kind: "file" }>) {
    if (tab.originRunId) {
      switchTurnInInspector(tab.originRunId);
      return;
    }
    if (tab.sourceThreadId !== BATCH3_MAIN_THREAD_ID) {
      setActiveTabId(memberTabId(tab.sourceThreadId));
      requestAnimationFrame(() =>
        reportTriggerRef.current.get(tab.sourceThreadId)?.focus({ preventScroll: true }),
      );
      return;
    }
    closeTab(tab.id);
  }

  function getReportContent(tab: Extract<Batch3Tab, { kind: "file" }>): string {
    if (tab.originRunId) return turnsByRunId[tab.originRunId]?.reportFile?.content ?? "";
    if (tab.sourceThreadId === BATCH3_MAIN_THREAD_ID) return PARENT_REPORT_FILE.content;
    return members.find((m) => m.childThreadId === tab.sourceThreadId)?.report.content ?? "";
  }

  function simulateMemberMessage() {
    const seq = msgSeq;
    setMsgSeq((n) => n + 1);
    const targetId = "child-verify-a";
    const text = `第 ${seq} 条更新：窄屏导出表格的长单号换行表现已复核。`;
    setMembers((prev) =>
      prev.map((m) =>
        m.childThreadId === targetId
          ? { ...m, activity: `新进展 #${seq} · 检查窄屏表格`, messages: [...m.messages, text] }
          : m,
      ),
    );
    if (activeMemberId !== targetId) {
      setUnreadByMember((prev) => ({ ...prev, [targetId]: (prev[targetId] ?? 0) + 1 }));
    }
    setReplayNote(`收到移动端导出新消息 #${seq}`);
  }

  async function handleRespondApproval(body: RespondRuntimeRequestBody) {
    if (approvalSubmitting || approvalReceipt) return;
    const validated = validateSubmittedDecision(
      BATCH3_APPROVAL_ITEM.threadId,
      BATCH3_APPROVAL_ITEM.request.id,
      body,
    );
    setApprovalSubmitting(true);
    const decision = validated.kind === "approval" ? validated.decision : "accept";
    const outcome = decision === "decline" || decision === "cancel" ? "declined" : "allowed";
    setApprovalReceipt(
      buildLocalDecisionReceipt(BATCH3_APPROVAL_ITEM, validated.attemptId, outcome),
    );
    setApprovalPending(false);
    setApprovalSubmitting(false);
    setReplayNote(`主线程审批已${outcome === "allowed" ? "允许" : "拒绝"}`);
  }

  const runningMember = members.find((m) => m.running);
  const currentSummary = truncated ? CURRENT_TURN_DIFF.truncatedSummary : CURRENT_TURN_DIFF.summary;
  const historySummary = truncated ? HISTORY_TURN_DIFF.truncatedSummary : HISTORY_TURN_DIFF.summary;

  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col bg-surface text-sm text-primary">
        <Batch3ReplayToolbar
          scenario={scenario}
          truncated={truncated}
          simulateError={simulateError}
          runningElapsedSeconds={runningMember?.elapsedSeconds}
          replayNote={replayNote}
          onScenarioChange={applyScenario}
          onSimulateMemberMessage={simulateMemberMessage}
          onToggleTruncated={() => setTruncated((v) => !v)}
          onToggleError={() => setSimulateError((v) => !v)}
        />
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <main className="flex min-w-0 flex-1 flex-col">
            <article className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable_both-edges]">
              <div className="mx-auto max-w-3xl space-y-4 px-5 py-5">
                <h1 className="sr-only">退款导出超时排查</h1>
                <section
                  aria-label="历史轮"
                  className="space-y-3 border-b border-hairline pb-4"
                >
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <Badge tone="amber">{HISTORY_TURN_DIFF.shortLabel}</Badge>
                    <span>{HISTORY_TURN_DIFF.timestamp}</span>
                  </div>
                  <div className="ml-auto w-fit max-w-[88%] rounded-xl bg-subtle px-4 py-2.5 text-primary">
                    整理退款导出指南与示意图，记录游标分页规则。
                  </div>
                  <div className="space-y-2 text-base leading-7 text-primary">
                    {BATCH3_PROSE_HISTORY.map((b) => (
                      <div key={b.id} className="min-w-0 break-words">
                        <MessageMarkdown text={b.markdown} threadId="" files={EMPTY_FILES} />
                      </div>
                    ))}
                  </div>
                  <TurnDiffTreeCard
                    defaultOpen={initialScenario === "history-roundtrip"}
                    heading={
                      <span className="text-xs font-semibold text-primary">历史轮变更</span>
                    }
                    summary={historySummary}
                    activePath={
                      activeDiffRunId === HISTORY_TURN_DIFF.runId
                        ? selectedPathByRun[HISTORY_TURN_DIFF.runId]
                        : undefined
                    }
                    onOpenDiff={(btn) => openTurnDiff(HISTORY_TURN_DIFF, btn)}
                    onSelectFile={(path, btn) => openTurnDiff(HISTORY_TURN_DIFF, btn, path)}
                  />
                </section>
                <section aria-label="当前轮" className="space-y-3.5">
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <Badge tone="blue">{CURRENT_TURN_DIFF.shortLabel}</Badge>
                    <span>{CURRENT_TURN_DIFF.timestamp}</span>
                  </div>
                  <div className="ml-auto w-fit max-w-[88%] rounded-xl bg-subtle px-4 py-2.5 text-primary">
                    分别复核移动端导出和历史补丁改动，给出汇总报告。
                  </div>
                  <ProcessTrace
                    entries={BATCH3_TRACE_ENTRIES}
                    durationLabel="工作了 1 分 34 秒"
                    runStatus="succeeded"
                    approvalState={
                      approvalPending
                        ? "pending"
                        : approvalReceipt?.outcome === "declined"
                          ? "declined"
                          : "approved"
                    }
                    latestActionText="已完成主线程改动汇总"
                    expanded={traceOpen}
                    onExpandedChange={setTraceOpen}
                    focusStepRequest={focusReq}
                    onFocusStep={(step) => {
                      setTraceOpen(true);
                      setFocusReq((prev) => ({ stepNumber: step, seq: (prev?.seq ?? 0) + 1 }));
                    }}
                  />
                  <div className="space-y-2 text-base leading-7 text-primary">
                    {BATCH3_PROSE_CURRENT.map((b) => (
                      <div key={b.id} className="min-w-0 break-words">
                        <MessageMarkdown text={b.markdown} threadId="" files={EMPTY_FILES} />
                      </div>
                    ))}
                    <button
                      type="button"
                      data-parent-report-link=""
                      onClick={(e) => openParentReport(e.currentTarget)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-subtle/60 px-2.5 py-1 text-xs font-medium text-primary hover:bg-hover focus-visible:outline-1 focus-visible:outline-offset-1"
                    >
                      <FileCode2 aria-hidden className="size-3.5 text-blue" />
                      <span>汇总报告 report.html</span>
                    </button>
                  </div>
                  <Batch3MemberRows
                    members={members}
                    unreadByMember={unreadByMember}
                    activeMemberId={activeMemberId}
                    onOpen={openMember}
                  />
                  <TurnDiffTreeCard
                    defaultOpen={false}
                    heading={
                      <span className="text-xs font-semibold text-primary">当前轮变更</span>
                    }
                    summary={currentSummary}
                    activePath={
                      activeDiffRunId === CURRENT_TURN_DIFF.runId
                        ? selectedPathByRun[CURRENT_TURN_DIFF.runId]
                        : undefined
                    }
                    onOpenDiff={(btn) => openTurnDiff(CURRENT_TURN_DIFF, btn)}
                    onSelectFile={(path, btn) => openTurnDiff(CURRENT_TURN_DIFF, btn, path)}
                  />
                  {approvalReceipt && (
                    <section aria-label="已处理操作" className="space-y-1">
                      <Batch2DecisionReceiptRow receipt={approvalReceipt} />
                    </section>
                  )}
                  <TaskProgressCard
                    attemptId="attempt-2"
                    plan={BATCH3_PLAN_COMPLETED}
                    planRevision={1}
                    runStatus="succeeded"
                    approvalPending={approvalPending}
                    latestActivity="已完成 5/5 项任务"
                    open={taskOpen}
                    onOpenChange={setTaskOpen}
                  />
                </section>
              </div>
            </article>
            {approvalPending && (
              <section
                aria-label="待确认"
                className="mx-auto mb-2 w-full max-w-3xl shrink-0 px-4"
              >
                <Batch2DecisionCard
                  item={BATCH3_APPROVAL_ITEM}
                  offline={false}
                  submitting={approvalSubmitting}
                  onRespond={(_, body) => handleRespondApproval(body)}
                />
              </section>
            )}
            <Batch3ComposerFooter
              draft={draft}
              recipientId={recipientId}
              onDraftChange={setDraft}
              onRecipientChange={setRecipientId}
            />
          </main>
          <Batch3Inspector
            open={panelOpen}
            width={panelWidth}
            onResize={setPanelWidth}
            tabs={tabs}
            activeTabId={activeTabId}
            onSelectTab={setActiveTabId}
            onCloseTab={closeTab}
            onClosePanel={closePanel}
            members={members}
            memberDrafts={memberDrafts}
            onMemberDraftChange={(id, value) =>
              setMemberDrafts((prev) => ({ ...prev, [id]: value }))
            }
            onOpenMemberReport={openMemberReport}
            getReportContent={getReportContent}
            onBackFromReport={handleBackFromReport}
            turnsByRunId={turnsByRunId}
            truncated={truncated}
            selectedPathByRun={selectedPathByRun}
            onSelectDiffPath={(runId, path) =>
              setSelectedPathByRun((prev) => ({ ...prev, [runId]: path }))
            }
            simulateError={simulateError}
            onRetryError={() => {
              setSimulateError(false);
              setReplayNote("已恢复补丁读取");
            }}
            onSwitchTurn={switchTurnInInspector}
            onOpenTurnReport={openTurnReport}
            diffScrollPositions={diffScrollPositions}
            panelRef={panelRef}
          />
        </div>
      </div>
    </TooltipProvider>
  );
}
