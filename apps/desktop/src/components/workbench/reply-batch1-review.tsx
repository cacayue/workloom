import { ArrowDown } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LivePlan } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { SettingsSelect } from "@/components/ui/settings-control-rows";
import { TooltipProvider } from "@/components/ui/tooltip";
import { MessageMarkdown } from "@/features/thread/message-markdown";
import { StoryControlsDrawer, StoryDecisionCard } from "./reply-batch1-controls";
import {
  APPROVAL_REQUEST,
  EXTRA_PROSE_BLOCK,
  EXTRA_TABLE_BLOCK,
  FINAL_ANSWER_BLOCK,
  INITIAL_PROSE_BLOCKS,
  PLAN_COMPLETED_5_OF_5,
  PLAN_RETRY_ATTEMPT2_1_OF_3,
  buildTraceEntries,
  type AttemptRecord,
  type MarkdownBlockItem,
  type ScenarioId,
} from "./reply-batch1-fixtures";
import { ProcessTrace } from "./reply-batch1-process";
import {
  SCENARIO_OPTIONS,
  formatElapsedDuration,
  getScenarioSeed,
  type ScenarioSeed,
} from "./reply-batch1-scenarios";
import { TaskProgressCard, type TaskRunStatus } from "./reply-batch1-task-progress";

const EMPTY_FILES: readonly string[] = [];

function initialTaskOpen(seed: ScenarioSeed): boolean {
  const done = seed.plan.length > 0 && seed.plan.every((p) => p.status === "completed");
  return !(
    done ||
    seed.runStatus === "succeeded" ||
    seed.runStatus === "stopped" ||
    seed.runStatus === "failed"
  );
}

export function ReplyBatch1Review({
  initialScenario = "running",
}: {
  initialScenario?: ScenarioId;
}) {
  const [scenario, setScenario] = useState<ScenarioId>(initialScenario);
  const [seed, setSeed] = useState<ScenarioSeed>(() => getScenarioSeed(initialScenario));
  const [blocks, setBlocks] = useState<MarkdownBlockItem[]>(() =>
    seed.includeFinalAnswer
      ? [...INITIAL_PROSE_BLOCKS, FINAL_ANSWER_BLOCK]
      : [...INITIAL_PROSE_BLOCKS],
  );
  const [attemptId, setAttemptId] = useState(seed.attemptId);
  const [runStatus, setRunStatus] = useState<TaskRunStatus>(seed.runStatus);
  const [approvalState, setApprovalState] = useState(seed.approvalState);
  const [plan, setPlan] = useState<LivePlan>(seed.plan);
  const [planRevision, setPlanRevision] = useState(seed.planRevision);
  const [step5Failed, setStep5Failed] = useState(seed.step5Failed);
  const [step11Status, setStep11Status] = useState(seed.step11Status);
  const [latestAction, setLatestAction] = useState(seed.latestAction);
  const [errorReason, setErrorReason] = useState<string | undefined>(seed.errorReason);
  const [elapsedSeconds, setElapsedSeconds] = useState(seed.elapsedSeconds);
  const [priorAttempt, setPriorAttempt] = useState<AttemptRecord | undefined>(seed.priorAttempt);
  const [priorOpen, setPriorOpen] = useState(false);

  const [traceOpen, setTraceOpen] = useState(false);
  const [focusReq, setFocusReq] = useState<{ stepNumber: number; seq: number } | null>(null);
  const [taskOpen, setTaskOpen] = useState(() => initialTaskOpen(seed));
  const autoCollapsedRef = useRef(!initialTaskOpen(seed));
  const [replayNote, setReplayNote] = useState("");
  const [reopenEpoch, setReopenEpoch] = useState(0);

  const scrollRef = useRef<HTMLElement>(null);
  const followingRef = useRef(true);
  const [awayFromBottom, setAwayFromBottom] = useState(false);

  const isTerminalLike =
    runStatus === "succeeded" ||
    runStatus === "stopped" ||
    runStatus === "failed" ||
    (plan.length > 0 && plan.every((p) => p.status === "completed"));

  useEffect(() => {
    if (isTerminalLike && !autoCollapsedRef.current) {
      autoCollapsedRef.current = true;
      setTaskOpen(false);
    }
  }, [isTerminalLike]);

  useEffect(() => {
    if (runStatus !== "running" && runStatus !== "finalizing") return;
    const timer = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [runStatus]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (followingRef.current && !window.getSelection()?.toString()) {
      el.scrollTop = el.scrollHeight;
    }
  }, [blocks, plan, runStatus, reopenEpoch]);

  const entries = useMemo(
    () => buildTraceEntries({ step5Failed, step11Status }),
    [step5Failed, step11Status],
  );

  function loadScenario(nextId: ScenarioId) {
    const next = getScenarioSeed(nextId);
    const shouldOpen = initialTaskOpen(next);
    setScenario(nextId);
    setSeed(next);
    setBlocks(
      next.includeFinalAnswer
        ? [...INITIAL_PROSE_BLOCKS, FINAL_ANSWER_BLOCK]
        : [...INITIAL_PROSE_BLOCKS],
    );
    setAttemptId(next.attemptId);
    setRunStatus(next.runStatus);
    setApprovalState(next.approvalState);
    setPlan(next.plan);
    setPlanRevision(next.planRevision);
    setStep5Failed(next.step5Failed);
    setStep11Status(next.step11Status);
    setLatestAction(next.latestAction);
    setErrorReason(next.errorReason);
    setElapsedSeconds(next.elapsedSeconds);
    setPriorAttempt(next.priorAttempt);
    setPriorOpen(false);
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

  const durationPrefix =
    runStatus === "succeeded"
      ? "工作了"
      : runStatus === "stopped"
        ? "已停止"
        : runStatus === "failed"
          ? "执行失败"
          : runStatus === "finalizing"
            ? "收尾中"
            : "已工作";

  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col bg-surface text-sm text-primary">
        <StoryControlsDrawer statusText={replayNote}>
          <SettingsSelect<ScenarioId>
            aria-label="回放场景"
            className="h-7 w-56 max-w-full text-xs"
            value={scenario}
            onValueChange={loadScenario}
            options={SCENARIO_OPTIONS.map((o) => ({ label: o.label, value: o.value }))}
          />
          <Button
            type="button"
            size="xs"
            variant="outline"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setBlocks((prev) =>
                prev.some((b) => b.id === EXTRA_PROSE_BLOCK.id)
                  ? prev
                  : [...prev, EXTRA_PROSE_BLOCK],
              );
              setReplayNote("已追加正文");
            }}
          >
            追加正文
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setBlocks((prev) =>
                prev.some((b) => b.id === EXTRA_TABLE_BLOCK.id)
                  ? prev
                  : [...prev, EXTRA_TABLE_BLOCK],
              );
              setReplayNote("已追加表格");
            }}
          >
            追加表格
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setStep5Failed(true);
              setReplayNote("已触发迟到第 5 步失败");
            }}
          >
            迟到第5步失败
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setRunStatus("succeeded");
              setPlan((prev) =>
                prev.length === 5 &&
                ["running", "waiting", "finalizing", "late-update"].includes(scenario)
                  ? PLAN_COMPLETED_5_OF_5
                  : prev,
              );
              setStep11Status("completed");
              setLatestAction("已完成：pnpm --filter billing test:export");
              setBlocks((prev) =>
                prev.some((b) => b.id === FINAL_ANSWER_BLOCK.id)
                  ? prev
                  : [...prev, FINAL_ANSWER_BLOCK],
              );
              setReplayNote("已触发终态");
            }}
          >
            触发终态
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => {
              autoCollapsedRef.current = isTerminalLike;
              setTaskOpen(false);
              setTraceOpen(false);
              setReopenEpoch((n) => n + 1);
              setReplayNote("已模拟重开");
            }}
          >
            模拟重开
          </Button>
          {scenario === "retry-isolation" && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => {
                setPlan(PLAN_RETRY_ATTEMPT2_1_OF_3);
                setLatestAction("正在核对联合索引命中情况");
                setReplayNote("新尝试推进至 1/3");
              }}
            >
              推进新尝试 1/3
            </Button>
          )}
        </StoryControlsDrawer>

        <main className="relative flex min-h-0 flex-1 flex-col">
          <article
            key={reopenEpoch}
            ref={scrollRef}
            className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable_both-edges]"
            onScroll={(e) => {
              const el = e.currentTarget;
              const atBottom = el.scrollHeight - el.clientHeight - el.scrollTop < 28;
              followingRef.current = atBottom;
              setAwayFromBottom(!atBottom);
            }}
          >
            <div className="mx-auto max-w-3xl space-y-3.5 px-5 py-5">
              <h1 className="sr-only">退款导出超时排查</h1>

              {priorAttempt && (
                <div className="border-b border-hairline pb-3">
                  <TaskProgressCard
                    attemptId={priorAttempt.attemptId}
                    plan={priorAttempt.plan}
                    planRevision={priorAttempt.planRevision}
                    runStatus={priorAttempt.runStatus}
                    approvalPending={false}
                    latestActivity="上次尝试已停止"
                    errorReason={priorAttempt.summaryNote}
                    open={priorOpen}
                    onOpenChange={setPriorOpen}
                    historicalLabel="上次尝试"
                  />
                </div>
              )}

              <div className="ml-auto w-fit max-w-[85%] rounded-xl bg-subtle px-4 py-2.5 text-primary">
                排查退款导出 CSV 超时的问题，先整理改动范围和风险点，给出检查进度。
              </div>

              <ProcessTrace
                entries={entries}
                durationLabel={`${durationPrefix} ${formatElapsedDuration(elapsedSeconds)}`}
                runStatus={runStatus}
                approvalState={approvalState}
                latestActionText={latestAction}
                expanded={traceOpen}
                onExpandedChange={setTraceOpen}
                focusStepRequest={focusReq}
                onFocusStep={locateStep}
              />

              <div className="space-y-3 text-base leading-7 text-primary">
                {blocks.map((block) => (
                  <div key={block.id} data-block-id={block.id} className="min-w-0 break-words">
                    <MessageMarkdown text={block.markdown} threadId="" files={EMPTY_FILES} />
                  </div>
                ))}
              </div>

              {approvalState === "declined" && (
                <p className="text-xs text-muted">已拒绝读取 docs/plans/refund-export.md。</p>
              )}
              {approvalState === "approved" && scenario === "waiting" && (
                <p className="text-xs text-muted">已允许读取 docs/plans/refund-export.md。</p>
              )}

              <TaskProgressCard
                attemptId={attemptId}
                plan={plan}
                planRevision={planRevision}
                runStatus={runStatus}
                approvalPending={approvalState === "pending"}
                latestActivity={latestAction}
                errorReason={errorReason}
                open={taskOpen}
                onOpenChange={setTaskOpen}
                onStop={
                  runStatus === "running" || runStatus === "finalizing"
                    ? () => {
                        setRunStatus("stopped");
                        setStep11Status("declined");
                        setLatestAction("已停止当前排查");
                        setErrorReason("已手动停止，未完成步骤保持原状。");
                        setReplayNote("已停止当前尝试");
                      }
                    : undefined
                }
                onLocateFailure={step5Failed ? () => locateStep(5) : undefined}
              />
            </div>
          </article>

          {awayFromBottom && (
            <button
              type="button"
              onClick={() => {
                const el = scrollRef.current;
                if (el) el.scrollTop = el.scrollHeight;
              }}
              className="mx-auto mb-1 flex shrink-0 items-center gap-1 rounded-full border border-hairline bg-surface px-3 py-1 text-xs text-secondary shadow-sm hover:text-primary"
            >
              <ArrowDown className="size-3.5" aria-hidden />
              回到最新
            </button>
          )}

          {approvalState === "pending" &&
            runStatus === "running" &&
            APPROVAL_REQUEST.kind === "approval" && (
              <div className="mx-auto mb-2 w-full max-w-3xl px-4">
                <StoryDecisionCard
                  sourceLabel="主线程"
                  sourceKind="main"
                  request={APPROVAL_REQUEST}
                  onRespond={async (body) => {
                    if (body.kind !== "approval") return;
                    if (body.decision === "decline") {
                      setApprovalState("declined");
                      setRunStatus("stopped");
                      setStep11Status("declined");
                      setLatestAction("已拒绝确认并停止");
                      setErrorReason("已拒绝读取，当前排查未继续。");
                    } else {
                      setApprovalState("approved");
                      setLatestAction("已允许读取，继续运行检查");
                    }
                  }}
                />
              </div>
            )}

          <footer className="mx-auto w-full max-w-3xl px-4 pb-3 pt-1">
            <textarea
              aria-label="消息草稿"
              placeholder="继续对话…"
              rows={2}
              className="w-full resize-none rounded-xl border border-hairline bg-surface px-4 py-2.5 text-sm text-primary placeholder:text-muted focus:border-strong focus:outline-none"
            />
          </footer>
        </main>
      </div>
    </TooltipProvider>
  );
}
