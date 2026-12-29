import { useMemo, useRef, useState } from "react";
import type { RespondRuntimeRequestBody } from "@workloom/contracts";
import { TooltipProvider } from "@/components/ui/tooltip";
import { MessageMarkdown } from "@/features/thread/message-markdown";
import { ProcessTrace } from "./reply-batch1-process";
import { TaskProgressCard } from "./reply-batch1-task-progress";
import {
  validateSubmittedDecision,
  type DecisionReceiptItem,
  type DecisionRequestItem,
} from "./reply-batch2-fixtures";
import { Batch4ArtifactGrid, Batch4PlainPrLink } from "./reply-batch4-artifact-card";
import { Batch4ComposerFooter, Batch4ReplayToolbar } from "./reply-batch4-controls";
import {
  BATCH4_DEFAULT_DRAFT,
  BATCH4_DEFAULT_RECIPIENT_ID,
  BATCH4_MAIN_THREAD_ID,
  BATCH4_PLAIN_CHECKLIST_MARKDOWN,
  BATCH4_PLAIN_PR_LINK,
  BATCH4_PLAN_COMPLETED,
  BATCH4_PLAN_RUNNING,
  BATCH4_RAW_ARTIFACTS,
  BATCH4_TRACE_ENTRIES,
  artifactSourceKey,
  buildInitialProposals,
  buildNextProposalVersion,
  buildProposalConfirmRequest,
  dedupeArtifacts,
  type Batch4ArtifactItem,
  type Batch4ScenarioId,
  type ProposalVersion,
} from "./reply-batch4-fixtures";
import { Batch4Inspector, type Batch4Tab } from "./reply-batch4-inspector";
import { Batch4ProposalCard } from "./reply-batch4-proposal-card";

const EMPTY_FILES: readonly string[] = [];

function makeConfirmItem(revision: number): DecisionRequestItem {
  return {
    ownerKind: "main",
    ownerLabel: "主线程",
    threadId: BATCH4_MAIN_THREAD_ID,
    sourceTag: "主线程",
    summary: `退款导出超时修复方案 v${revision}`,
    request: buildProposalConfirmRequest(revision),
  };
}

function makeConfirmedReceipt(
  revision: number,
  outcome: "allowed" | "declined",
  origin: DecisionReceiptItem["origin"],
): DecisionReceiptItem {
  const req = buildProposalConfirmRequest(revision);
  return {
    requestId: req.id,
    attemptId: req.attemptId ?? `plan-attempt-v${revision}`,
    ownerKind: "main",
    ownerLabel: "主线程",
    threadId: BATCH4_MAIN_THREAD_ID,
    sourceTag: "主线程",
    prompt: `退款导出超时修复方案 v${revision}`,
    outcome,
    submitCount: 1,
    resolvedAtLabel: "16:12:04",
    origin,
  };
}

function buildInitialState(scenario: Batch4ScenarioId) {
  const hasV2 = scenario !== "mixed-turn";
  const proposals = buildInitialProposals(hasV2);
  const latestRev = proposals.at(-1)!.block.revision;
  const confirmed =
    scenario === "refreshed-confirmed" || scenario === "execution-done-collapsed";
  const executionState: "not_started" | "running" | "done" =
    scenario === "execution-done-collapsed" ? "done" : "not_started";
  return {
    proposals,
    viewedRevision: latestRev,
    confirmReceipt: confirmed
      ? makeConfirmedReceipt(latestRev, "allowed", "refreshed_snapshot")
      : null,
    executionState,
  };
}

function tabTitleForArtifact(item: Batch4ArtifactItem): string {
  if (item.kind === "pr" && item.prMeta) return `PR #${item.prMeta.number}`;
  if (item.sourceThreadId === "child-verify-a") return "报告 · 移动端导出";
  if (item.sourceThreadId === "child-verify-b") return "报告 · 历史补丁";
  if (item.kind === "html") return "报告 · 主线程";
  return item.title;
}

export function ReplyBatch4Review({
  initialScenario = "mixed-turn",
}: {
  initialScenario?: Batch4ScenarioId;
}) {
  const [scenario, setScenario] = useState<Batch4ScenarioId>(initialScenario);
  const [state, setState] = useState(() => buildInitialState(initialScenario));
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);
  const [traceOpen, setTraceOpen] = useState(false);
  const [focusReq, setFocusReq] = useState<{ stepNumber: number; seq: number } | null>(null);
  const [taskOpen, setTaskOpen] = useState(initialScenario === "mixed-turn");
  const [draft, setDraft] = useState(BATCH4_DEFAULT_DRAFT);
  const [recipientId, setRecipientId] = useState(BATCH4_DEFAULT_RECIPIENT_ID);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelWidth, setPanelWidth] = useState(480);
  const [tabs, setTabs] = useState<readonly Batch4Tab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [replayNote, setReplayNote] = useState("");

  const panelRef = useRef<HTMLElement>(null);
  const artifactTriggerRefs = useRef(new Map<string, HTMLButtonElement>());

  const dedupedArtifacts = useMemo(() => dedupeArtifacts(BATCH4_RAW_ARTIFACTS), []);

  const latestRevision = state.proposals.at(-1)!.block.revision;
  const currentConfirmRequest = state.confirmReceipt ? null : makeConfirmItem(latestRevision);

  function applyScenario(next: Batch4ScenarioId) {
    setScenario(next);
    setState(buildInitialState(next));
    setTaskOpen(next === "mixed-turn");
    setPanelOpen(false);
    setTabs([]);
    setActiveTabId(null);
    setReplayNote("");
  }

  function handleRequestRevision(feedback: string) {
    setState((prev) => {
      const proposals = buildNextProposalVersion(prev.proposals, feedback);
      const rev = proposals.at(-1)!.block.revision;
      return {
        proposals,
        viewedRevision: rev,
        confirmReceipt: null,
        executionState: "not_started",
      };
    });
    setReplayNote("已生成修订版，旧版只读");
  }

  async function handleRespondConfirm(
    item: DecisionRequestItem,
    body: RespondRuntimeRequestBody,
  ) {
    if (confirmSubmitting || state.confirmReceipt) return;
    const validated = validateSubmittedDecision(item.threadId, item.request.id, body);
    setConfirmSubmitting(true);
    const decision = validated.kind === "approval" ? validated.decision : "accept";
    const outcome = decision === "decline" || decision === "cancel" ? "declined" : "allowed";
    setState((prev) => ({
      ...prev,
      confirmReceipt: makeConfirmedReceipt(
        prev.proposals.at(-1)!.block.revision,
        outcome,
        "local_simulated",
      ),
      executionState: "not_started",
    }));
    setConfirmSubmitting(false);
    setReplayNote(`方案 v${latestRevision} 已${outcome === "allowed" ? "确认" : "拒绝"}，未自动执行`);
  }

  function handleSimulateRefresh() {
    setState((prev) => {
      const refreshedReceipt: DecisionReceiptItem | null = prev.confirmReceipt
        ? { ...prev.confirmReceipt, origin: "refreshed_snapshot" }
        : null;
      return { ...prev, confirmReceipt: refreshedReceipt };
    });
    setReplayNote(
      state.confirmReceipt
        ? "已模拟刷新：已确认回执仍只读、不可重提"
        : "已模拟刷新：待确认请求保持不变",
    );
  }

  function handleSimulateLateV1() {
    setReplayNote(`已忽略迟到的 v1 事件，当前保持 v${latestRevision}`);
  }

  function handleOpenArtifact(item: Batch4ArtifactItem, button: HTMLButtonElement) {
    const key = artifactSourceKey(item);
    artifactTriggerRefs.current.set(key, button);
    const nextTab: Batch4Tab = {
      id: `artifact:${key}`,
      sourceKey: key,
      item,
      title: tabTitleForArtifact(item),
    };
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === nextTab.id);
      if (idx >= 0) return prev.map((t, i) => (i === idx ? nextTab : t));
      return [...prev, nextTab];
    });
    setActiveTabId(nextTab.id);
    setPanelOpen(true);
    setReplayNote(`已打开 ${nextTab.title}`);
    requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));
  }

  function handleCloseTab(tabId: string) {
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === tabId);
      const next = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        const fallback = next[idx] ?? next[idx - 1] ?? null;
        setActiveTabId(fallback?.id ?? null);
        if (!fallback) setPanelOpen(false);
      }
      return next;
    });
  }

  function handleBackToSource(tab: Batch4Tab) {
    handleCloseTab(tab.id);
    const trigger = artifactTriggerRefs.current.get(tab.sourceKey);
    requestAnimationFrame(() => trigger?.focus({ preventScroll: true }));
    setReplayNote(`已返回 ${tab.title}`);
  }

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;
  const activeSourceKey = panelOpen && activeTab ? activeTab.sourceKey : null;
  const isMixedTurnPreparing = scenario === "mixed-turn";
  const plan = state.executionState === "done" ? BATCH4_PLAN_COMPLETED : BATCH4_PLAN_RUNNING;
  const runStatus =
    state.executionState === "done"
      ? "succeeded"
      : isMixedTurnPreparing
        ? "running"
        : "succeeded";

  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col bg-surface text-sm text-primary">
        <Batch4ReplayToolbar
          scenario={scenario}
          replayNote={replayNote}
          onScenarioChange={applyScenario}
          onSimulateRefresh={handleSimulateRefresh}
          onSimulateLateV1={handleSimulateLateV1}
          onResetScenario={() => applyScenario(scenario)}
        />
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <main className="flex min-w-0 flex-1 flex-col">
            <article className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable_both-edges]">
              <div className="mx-auto max-w-3xl space-y-4 px-5 py-5">
                <h1 className="sr-only">退款导出超时修复方案</h1>

                <div className="ml-auto w-fit max-w-[88%] rounded-xl bg-subtle px-4 py-2.5 text-primary">
                  把退款导出超时的修复方案整理出来给我确认，相关报告和压测图也一并附上。
                </div>

                <div className="min-w-0 break-words text-base leading-7 text-primary [&_ul]:list-none [&_ul]:pl-0.5 [&_li]:my-1">
                  <MessageMarkdown
                    text={BATCH4_PLAIN_CHECKLIST_MARKDOWN}
                    threadId=""
                    files={EMPTY_FILES}
                  />
                </div>

                <ProcessTrace
                  entries={BATCH4_TRACE_ENTRIES}
                  durationLabel="工作了 1 分 42 秒"
                  runStatus={runStatus}
                  approvalState={
                    state.confirmReceipt
                      ? state.confirmReceipt.outcome === "declined"
                        ? "declined"
                        : "approved"
                      : "pending"
                  }
                  latestActionText={
                    state.confirmReceipt
                      ? `方案 v${latestRevision} 已确认，未自动执行`
                      : `已生成方案 v${latestRevision}，等待确认`
                  }
                  expanded={traceOpen}
                  onExpandedChange={setTraceOpen}
                  focusStepRequest={focusReq}
                  onFocusStep={(step) => {
                    setTraceOpen(true);
                    setFocusReq((prev) => ({ stepNumber: step, seq: (prev?.seq ?? 0) + 1 }));
                  }}
                />

                <Batch4ProposalCard
                  versions={state.proposals as readonly ProposalVersion[]}
                  viewedRevision={state.viewedRevision}
                  onSelectRevision={(rev) =>
                    setState((prev) => ({ ...prev, viewedRevision: rev }))
                  }
                  confirmRequest={currentConfirmRequest}
                  confirmReceipt={state.confirmReceipt}
                  confirmSubmitting={confirmSubmitting}
                  executionState={state.executionState}
                  onRequestRevision={handleRequestRevision}
                  onRespondConfirm={handleRespondConfirm}
                />

                <div className="space-y-2">
                  <Batch4ArtifactGrid
                    entries={dedupedArtifacts}
                    activeSourceKey={activeSourceKey}
                    onOpen={handleOpenArtifact}
                  />
                  <Batch4PlainPrLink link={BATCH4_PLAIN_PR_LINK} />
                </div>

                <TaskProgressCard
                  attemptId={state.executionState === "done" ? "attempt-2" : "attempt-1"}
                  plan={plan}
                  planRevision={1}
                  runStatus={runStatus}
                  approvalPending={false}
                  latestActivity={
                    state.executionState === "done"
                      ? "已完成 5/5 项任务"
                      : "等待确认方案"
                  }
                  open={taskOpen}
                  onOpenChange={setTaskOpen}
                />
              </div>
            </article>
            <Batch4ComposerFooter
              draft={draft}
              recipientId={recipientId}
              onDraftChange={setDraft}
              onRecipientChange={setRecipientId}
            />
          </main>

          <Batch4Inspector
            open={panelOpen}
            width={panelWidth}
            onResize={setPanelWidth}
            tabs={tabs}
            activeTabId={activeTabId}
            onSelectTab={setActiveTabId}
            onCloseTab={handleCloseTab}
            onClosePanel={() => setPanelOpen(false)}
            onBackToSource={handleBackToSource}
            panelRef={panelRef}
          />
        </div>
      </div>
    </TooltipProvider>
  );
}
