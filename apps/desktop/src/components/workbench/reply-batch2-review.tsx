import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LivePlan, RespondRuntimeRequestBody } from "@workloom/contracts";
import { TooltipProvider } from "@/components/ui/tooltip";
import { MessageMarkdown } from "@/features/thread/message-markdown";
import { formatElapsedDuration } from "./reply-batch1-scenarios";
import { ProcessTrace } from "./reply-batch1-process";
import { TaskProgressCard, type TaskRunStatus } from "./reply-batch1-task-progress";
import {
  Batch2ComposerFooter,
  Batch2DisconnectBanner,
  Batch2ReplayToolbar,
} from "./reply-batch2-controls";
import { Batch2DecisionCard, Batch2DecisionReceiptRow } from "./reply-batch2-decision-card";
import {
  BATCH2_FINAL_ANSWER_BLOCK,
  BATCH2_PROSE_BLOCKS,
  DEFAULT_DRAFT_TEXT,
  DEFAULT_RECIPIENT_ID,
  MEMBER_DECISION_ITEM,
  buildBatch2TraceEntries,
  getBatch2Plans,
  parseReconnectSnapshotEvent,
  validateSubmittedDecision,
  type Batch2ScenarioId,
  type ConnectionState,
  type DecisionReceiptItem,
  type DecisionRequestItem,
} from "./reply-batch2-fixtures";
import {
  buildLocalDecisionReceipt,
  getBatch2ScenarioSeed,
  initialTaskOpenForSeed,
  mergeRemoteResolvedMemberReceipt,
  mergeStopInvalidatedReceipts,
  type Batch2ScenarioSeed,
} from "./reply-batch2-scenarios";

const EMPTY_FILES: readonly string[] = [];

export function ReplyBatch2Review({
  initialScenario = "waiting-dual",
}: {
  initialScenario?: Batch2ScenarioId;
}) {
  const [scenario, setScenario] = useState<Batch2ScenarioId>(initialScenario);
  const [seed, setSeed] = useState<Batch2ScenarioSeed>(() => getBatch2ScenarioSeed(initialScenario));
  const [attemptId, setAttemptId] = useState(seed.attemptId);
  const [runStatus, setRunStatus] = useState<TaskRunStatus>(seed.runStatus);
  const [connectionState, setConnectionState] = useState<ConnectionState>(seed.connectionState);
  const [remoteChanged, setRemoteChanged] = useState(seed.remoteChangedWhileOffline);
  const [lastSeq, setLastSeq] = useState(seed.lastSeq);
  const [plan, setPlan] = useState<LivePlan>(seed.plan);
  const [step5Failed, setStep5Failed] = useState(seed.step5Failed);
  const [step11Status, setStep11Status] = useState(seed.step11Status);
  const [latestAction, setLatestAction] = useState(seed.latestAction);
  const [errorReason, setErrorReason] = useState<string | undefined>(seed.errorReason);
  const [elapsedSeconds, setElapsedSeconds] = useState(seed.elapsedSeconds);
  const [includeFinalAnswer, setIncludeFinalAnswer] = useState(seed.includeFinalAnswer);

  const [pendingItems, setPendingItems] = useState<DecisionRequestItem[]>(() => [
    ...seed.pendingItems,
  ]);
  const [receipts, setReceipts] = useState<DecisionReceiptItem[]>(() => [...seed.receipts]);
  const [submittingIds, setSubmittingIds] = useState<string[]>([]);
  const [submitCounts, setSubmitCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(seed.receipts.map((r) => [r.requestId, r.submitCount])),
  );
  const submitLocksRef = useRef(new Set<string>());

  const [draft, setDraft] = useState(DEFAULT_DRAFT_TEXT);
  const [recipientId, setRecipientId] = useState(DEFAULT_RECIPIENT_ID);

  const [traceOpen, setTraceOpen] = useState(false);
  const [focusReq, setFocusReq] = useState<{ stepNumber: number; seq: number } | null>(null);
  const [taskOpen, setTaskOpen] = useState(() => initialTaskOpenForSeed(seed));
  const autoCollapsedRef = useRef(!initialTaskOpenForSeed(seed));
  const [refreshEpoch, setRefreshEpoch] = useState(0);
  const [replayNote, setReplayNote] = useState("");

  const scrollRef = useRef<HTMLElement>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isTerminalLike =
    runStatus === "succeeded" ||
    runStatus === "stopped" ||
    runStatus === "failed" ||
    (plan.length > 0 && plan.every((p) => p.status === "completed"));
  const isOffline = connectionState !== "connected";
  const hasPending = pendingItems.length > 0;

  useEffect(() => {
    if (isTerminalLike && !autoCollapsedRef.current) {
      autoCollapsedRef.current = true;
      setTaskOpen(false);
    }
  }, [isTerminalLike]);

  useEffect(() => {
    if ((runStatus !== "running" && runStatus !== "finalizing") || hasPending || isOffline) return;
    const timer = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [runStatus, hasPending, isOffline]);

  useEffect(
    () => () => {
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    },
    [],
  );

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || window.getSelection()?.toString()) return;
    el.scrollTop = el.scrollHeight;
  }, [refreshEpoch]);

  const entries = useMemo(
    () => buildBatch2TraceEntries({ step5Failed, step11Status }),
    [step5Failed, step11Status],
  );
  const proseBlocks = useMemo(
    () =>
      includeFinalAnswer
        ? [...BATCH2_PROSE_BLOCKS, BATCH2_FINAL_ANSWER_BLOCK]
        : [...BATCH2_PROSE_BLOCKS],
    [includeFinalAnswer],
  );
  const totalSubmissions = useMemo(
    () => Object.values(submitCounts).reduce((sum, n) => sum + n, 0),
    [submitCounts],
  );

  function clearLocks() {
    submitLocksRef.current.clear();
    setSubmittingIds([]);
  }

  function loadScenario(nextId: Batch2ScenarioId) {
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    const next = getBatch2ScenarioSeed(nextId);
    const shouldOpen = initialTaskOpenForSeed(next);
    clearLocks();
    setScenario(nextId);
    setSeed(next);
    setAttemptId(next.attemptId);
    setRunStatus(next.runStatus);
    setConnectionState(next.connectionState);
    setRemoteChanged(next.remoteChangedWhileOffline);
    setLastSeq(next.lastSeq);
    setPlan(next.plan);
    setStep5Failed(next.step5Failed);
    setStep11Status(next.step11Status);
    setLatestAction(next.latestAction);
    setErrorReason(next.errorReason);
    setElapsedSeconds(next.elapsedSeconds);
    setIncludeFinalAnswer(next.includeFinalAnswer);
    setPendingItems([...next.pendingItems]);
    setReceipts([...next.receipts]);
    setSubmitCounts(Object.fromEntries(next.receipts.map((r) => [r.requestId, r.submitCount])));
    setTraceOpen(false);
    setFocusReq(null);
    autoCollapsedRef.current = !shouldOpen;
    setTaskOpen(shouldOpen);
    setReplayNote("");
  }

  function locateStep(stepNumber: number) {
    setTraceOpen(true);
    setFocusReq((prev) => ({ stepNumber, seq: (prev?.seq ?? 0) + 1 }));
  }

  async function handleRespond(
    item: DecisionRequestItem,
    body: RespondRuntimeRequestBody,
  ): Promise<void> {
    if (isOffline || submitLocksRef.current.has(item.request.id)) return;
    if (receipts.some((r) => r.requestId === item.request.id)) return;
    const validated = validateSubmittedDecision(item.threadId, item.request.id, body);
    submitLocksRef.current.add(item.request.id);
    setSubmittingIds((prev) => [...prev, item.request.id]);
    setSubmitCounts((prev) => ({
      ...prev,
      [item.request.id]: (prev[item.request.id] ?? 0) + 1,
    }));

    if (seed.submitDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, seed.submitDelayMs));
    }

    const decision = validated.kind === "approval" ? validated.decision : "accept";
    const outcome = decision === "decline" || decision === "cancel" ? "declined" : "allowed";
    const newReceipt = buildLocalDecisionReceipt(item, validated.attemptId, outcome);
    setReceipts((prev) =>
      prev.some((r) => r.requestId === item.request.id) ? prev : [...prev, newReceipt],
    );
    setPendingItems((prev) => {
      const next = prev.filter((entry) => entry.request.id !== item.request.id);
      setLatestAction(
        next.length === 0
          ? "已处理全部待确认项，继续运行检查"
          : `已${outcome === "allowed" ? "允许" : "拒绝"}${item.ownerLabel}，还剩 ${next.length} 项待确认`,
      );
      setLastSeq((s) => s + (next.length === 0 ? 2 : 1));
      return next;
    });
    setSubmittingIds((prev) => prev.filter((id) => id !== item.request.id));
    setReplayNote(`${item.ownerLabel}已${outcome === "allowed" ? "允许" : "拒绝"}`);
  }

  function handleStop() {
    if (isOffline) return;
    setRunStatus("stopped");
    setStep11Status("declined");
    setLatestAction("已停止当前排查");
    setErrorReason("已手动停止，未完成步骤保持原状。");
    setPendingItems((prev) => {
      if (prev.length > 0) {
        setReceipts((existing) =>
          mergeStopInvalidatedReceipts(existing, prev, attemptId, submitCounts),
        );
      }
      return [];
    });
    setLastSeq((s) => s + 1);
    setReplayNote("已停止当前尝试");
  }

  function handleDisconnect() {
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    setConnectionState("disconnected");
    setLatestAction("连接中断，等待恢复");
    setReplayNote(`已断开连接（seq ${lastSeq}）`);
  }

  function handleReconnect() {
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    setConnectionState("reconnecting");
    setReplayNote("正在重连…");
    reconnectTimerRef.current = setTimeout(() => {
      if (remoteChanged) {
        const remaining = pendingItems.filter(
          (item) => item.request.id !== MEMBER_DECISION_ITEM.request.id,
        );
        parseReconnectSnapshotEvent({
          phase: remaining.length > 0 ? "waiting_request" : "responding",
          pendingRequests: remaining.map((i) => i.request),
        });
        setPendingItems(remaining);
        setReceipts((prev) => mergeRemoteResolvedMemberReceipt(prev));
        setRemoteChanged(false);
        setLastSeq((s) => s + 3);
        setLatestAction("已重连，成员待办已在别处处理");
        setReplayNote("已重连读回远端变更");
      } else {
        parseReconnectSnapshotEvent({
          phase: pendingItems.length > 0 ? "waiting_request" : "tool",
          pendingRequests: pendingItems.map((i) => i.request),
        });
        setLastSeq((s) => s + 1);
        setLatestAction(
          pendingItems.length > 0 ? `仍有 ${pendingItems.length} 项待确认` : "已恢复连接",
        );
        setReplayNote(`已重连（seq ${lastSeq + 1}）`);
      }
      setConnectionState("connected");
    }, 260);
  }

  function handleSimulateRefresh() {
    clearLocks();
    setReceipts((prev) => prev.map((r) => ({ ...r, origin: "refreshed_snapshot" })));
    autoCollapsedRef.current = isTerminalLike;
    setTaskOpen(false);
    setTraceOpen(false);
    setRefreshEpoch((n) => n + 1);
    setReplayNote("已模拟刷新（真实 Host 持久化回执待补齐）");
  }

  function handleTriggerTerminal() {
    setRunStatus("succeeded");
    setPlan(getBatch2Plans().completed);
    setStep11Status("completed");
    setIncludeFinalAnswer(true);
    setLatestAction("已完成：pnpm --filter billing test:export");
    setLastSeq((s) => s + 1);
    setReplayNote("已触发终态");
  }

  const durationPrefix =
    connectionState === "disconnected"
      ? "连接中断"
      : connectionState === "reconnecting"
        ? "正在重连"
        : runStatus === "succeeded"
          ? "工作了"
          : runStatus === "stopped"
            ? "已停止"
            : runStatus === "failed"
              ? "执行失败"
              : runStatus === "finalizing"
                ? "收尾中"
                : "已工作";

  const traceApprovalState =
    hasPending || isOffline
      ? "pending"
      : receipts.some((r) => r.outcome === "declined")
        ? "declined"
        : receipts.some((r) => r.outcome === "allowed")
          ? "approved"
          : "none";

  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col bg-surface text-sm text-primary">
        <Batch2ReplayToolbar
          scenario={scenario}
          connectionState={connectionState}
          remoteChanged={remoteChanged}
          hasMemberPending={pendingItems.some((i) => i.ownerKind === "member")}
          totalSubmissions={totalSubmissions}
          replayNote={replayNote}
          onScenarioChange={loadScenario}
          onDisconnect={handleDisconnect}
          onReconnect={handleReconnect}
          onMarkRemoteChanged={() => {
            setRemoteChanged(true);
            setReplayNote("已标远端变更，重连读回");
          }}
          onSimulateRefresh={handleSimulateRefresh}
          onLateStep5Failure={() => {
            setStep5Failed(true);
            setReplayNote("已触发迟到第 5 步失败");
          }}
          onTriggerTerminal={handleTriggerTerminal}
        />
        <Batch2DisconnectBanner connectionState={connectionState} onReconnect={handleReconnect} />
        <main className="relative flex min-h-0 flex-1 flex-col">
          <article
            key={refreshEpoch}
            ref={scrollRef}
            className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable_both-edges]"
          >
            <div className="mx-auto max-w-3xl space-y-3.5 px-5 py-5">
              <h1 className="sr-only">退款导出超时排查</h1>
              <div className="ml-auto w-fit max-w-[85%] rounded-xl bg-subtle px-4 py-2.5 text-primary">
                排查退款导出 CSV 超时的问题，需要读取补充说明或写临时记录前先让我确认。
              </div>
              <ProcessTrace
                entries={entries}
                durationLabel={`${durationPrefix} ${formatElapsedDuration(elapsedSeconds)}`}
                runStatus={runStatus}
                approvalState={traceApprovalState}
                latestActionText={latestAction}
                expanded={traceOpen}
                onExpandedChange={setTraceOpen}
                focusStepRequest={focusReq}
                onFocusStep={locateStep}
              />
              <div className="space-y-3 text-base leading-7 text-primary">
                {proseBlocks.map((block) => (
                  <div key={block.id} data-block-id={block.id} className="min-w-0 break-words">
                    <MessageMarkdown text={block.markdown} threadId="" files={EMPTY_FILES} />
                  </div>
                ))}
              </div>
              {receipts.length > 0 && (
                <section aria-label="已处理操作" className="space-y-1.5">
                  {receipts.map((receipt) => (
                    <Batch2DecisionReceiptRow key={receipt.requestId} receipt={receipt} />
                  ))}
                </section>
              )}
              <TaskProgressCard
                attemptId={attemptId}
                plan={plan}
                planRevision={1}
                runStatus={runStatus}
                approvalPending={hasPending || isOffline}
                latestActivity={latestAction}
                errorReason={errorReason}
                open={taskOpen}
                onOpenChange={setTaskOpen}
                onStop={
                  !isOffline && (runStatus === "running" || runStatus === "finalizing")
                    ? handleStop
                    : undefined
                }
                onLocateFailure={step5Failed ? () => locateStep(5) : undefined}
              />
            </div>
          </article>
          {pendingItems.length > 0 && (
            <section
              aria-label="待确认"
              className="mx-auto mb-2 max-h-[42dvh] w-full max-w-3xl shrink-0 space-y-2 overflow-y-auto px-4"
            >
              {pendingItems.length > 1 && (
                <p className="text-xs font-medium text-secondary">
                  待确认（{pendingItems.length}）
                </p>
              )}
              {pendingItems.map((item) => (
                <Batch2DecisionCard
                  key={item.request.id}
                  item={item}
                  offline={isOffline}
                  submitting={submittingIds.includes(item.request.id)}
                  onRespond={handleRespond}
                />
              ))}
            </section>
          )}
          <Batch2ComposerFooter
            draft={draft}
            recipientId={recipientId}
            onDraftChange={setDraft}
            onRecipientChange={setRecipientId}
          />
        </main>
      </div>
    </TooltipProvider>
  );
}
