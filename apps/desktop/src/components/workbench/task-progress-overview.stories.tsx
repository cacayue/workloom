import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { LivePlan, PendingRequest, Run } from "@workloom/contracts";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { userEvent, within } from "storybook/test";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  STORY_AGENTS,
  STORY_FILES,
  STORY_PROJECTS,
  STORY_PROVIDERS,
} from "@/components/workbench/execution-presets-fixtures";
import { UnifiedComposer } from "@/features/thread/composer";
import type { TiptapComposerProps } from "@/features/thread/tiptap-composer";
import {
  deriveTaskProgress,
  shouldAutoExpandPlan,
  type TaskProgressExecutionState,
} from "@/features/thread/task-progress/derive-task-progress";
import { OverviewPlanBadge, TaskPlanPanel } from "@/features/thread/task-progress/task-plan-panel";
import {
  BASE_STEP_LABELS,
  EXTRA_STEP_TEXT,
  LONG_PLAN_EXTRA_STEPS,
  makeApprovalRequest,
  makeHistoryAttempts,
  makePlan,
  makeSnapshot,
  makeStoryMembers,
  makeUserInputRequest,
  type HistoryAttemptRecord,
  type TaskProgressLocale,
} from "./task-progress-fixtures";
import {
  TaskProgressOverviewSurface,
  type OverviewJobItem,
} from "./task-progress-overview-surface";

type StoryScene =
  | "running"
  | "waitingApproval"
  | "finalizing"
  | "stopped"
  | "completedPartial"
  | "noPlan"
  | "offline"
  | "longPlan"
  | "multiMembersAndJobs"
  | "imeAndScroll";

function useStoryLocale(): TaskProgressLocale {
  const { i18n } = useTranslation("workbench");
  return i18n.language.startsWith("en") ? "en" : "zh-Hans";
}

function buildComposer({
  draft,
  setDraft,
  disabled = false,
  canStop = false,
}: {
  draft: { text: string; doc?: TiptapComposerProps["chipDoc"] };
  setDraft: (next: { text: string; doc?: TiptapComposerProps["chipDoc"] }) => void;
  disabled?: boolean;
  canStop?: boolean;
}) {
  const project = { ...STORY_PROJECTS[0]!, name: "MyAgent" };
  return (
    <UnifiedComposer
      editor={{
        inputId: "task-progress-composer",
        value: draft.text,
        initialText: draft.text,
        chipDoc: draft.doc,
        projectName: project.name,
        disabled,
        fileState: { status: "ready", items: STORY_FILES },
        agents: STORY_AGENTS,
        onChange: (text, doc) => setDraft({ text, doc }),
        onSubmit: () => setDraft({ text: "" }),
      }}
      picker={{
        providers: STORY_PROVIDERS,
        selection: STORY_AGENTS[0]!.selection,
        open: false,
        setOpen: () => {},
        onChange: () => {},
        disabled: false,
        loading: false,
        capabilities: { preference: "queue", changePreference: () => {}, restore: value => value },
      }}
      primary={{ mode: canStop ? "stop" : draft.text.trim() ? "send" : "blocked", canSteer: false }}
      context={{
        project,
        projects: [project],
        projectsRead: true,
        selectedProjectId: project.id,
        slots: [],
        slotsLoading: false,
        selectedSlotId: null,
        contextDisabled: true,
        sending: false,
        mode: "auto",
        supported: ["auto", "approval-required"],
        allowed: ["auto", "approval-required"],
        onProject: () => {},
        onSlot: () => {},
        onMode: () => {},
      }}
    />
  );
}

function longReplyParagraphs(locale: TaskProgressLocale, count: number): string[] {
  if (locale === "en") {
    const samples = [
      "We audited every caller of the legacy task progress card across the conversation stream, process summary, and reply footer before removing it. No secondary compatibility flag or dual-write path remains.",
      "Reading position stays anchored when plan items advance, reorder, or clear in the background. Users scrolling back through earlier evidence never get pulled down to the composer.",
      "Each persisted plan snapshot is keyed by thread, run, and attempt. Re-running from an original reply starts a clean attempt without carrying over the previous attempt's completion count.",
      "When an execution waits for user approval or input, the alert sits beside the count in the same top-right overview entry so critical blockers are never crowded out by progress numbers.",
    ];
    return Array.from({ length: count }, (_, idx) => `${idx + 1}. ${samples[idx % samples.length]}`);
  }
  const samples = [
    "已沿导入链逐一清理旧计划卡片、重复计数分支及失效翻译，不保留兼容双轨或切换开关。无计划时的真实活动反馈与错误定位均保持可用。",
    "在长回复中上翻阅读历史证据时，后台计划更新、重排、增删或清空均不会拉回底部，也不会打断当前输入法组合或抢占焦点。",
    "计划快照严格归属于线程、运行与具体尝试。从原回复重试会发起新的尝试，新尝试无计划时不沿用旧计数，旧尝试记录仍可在执行详情中只读回看。",
    "等待审批、等待输入或离线异常时，提示与计划计数并列显示在右上同一概览入口中，确保阻塞状态不会被计数挤掉。",
  ];
  return Array.from({ length: count }, (_, idx) => `${idx + 1}. ${samples[idx % samples.length]}`);
}

function InteractiveTaskProgress({
  initialScene = "running",
  showSandboxBar = true,
  initialOverviewOpen = true,
  initialPlanOpen = true,
  showSidebar = true,
  initialThread = "thread-perm-a",
}: {
  initialScene?: StoryScene;
  showSandboxBar?: boolean;
  initialOverviewOpen?: boolean;
  initialPlanOpen?: boolean;
  showSidebar?: boolean;
  initialThread?: "thread-perm-a" | "thread-perm-b";
}) {
  const { t } = useTranslation("workbench");
  const locale = useStoryLocale();
  const [client] = useState(() => new QueryClient());
  const feedRef = useRef<HTMLDivElement | null>(null);
  const [scene, setScene] = useState<StoryScene>(initialScene);
  const [activeThread, setActiveThread] = useState<"thread-perm-a" | "thread-perm-b">(initialThread);

  const initialSteps = useMemo(
    () =>
      initialScene === "longPlan"
        ? [...BASE_STEP_LABELS[locale], ...LONG_PLAN_EXTRA_STEPS[locale]]
        : [...BASE_STEP_LABELS[locale]],
    [initialScene, locale],
  );

  const [runStatus, setRunStatus] = useState<Run["status"] | "interrupted">(() =>
    initialScene === "stopped"
      ? "cancelled"
      : initialScene === "completedPartial"
        ? "succeeded"
        : "running",
  );
  const [attemptId, setAttemptId] = useState("attempt-1");
  const [revision, setRevision] = useState(1);
  const [connected, setConnected] = useState(initialScene !== "offline");
  const [plan, setPlan] = useState<LivePlan>(() => {
    if (initialScene === "noPlan") return [];
    if (initialScene === "finalizing") return makePlan(initialSteps, initialSteps.length);
    if (initialScene === "completedPartial") return makePlan(initialSteps, 5);
    return makePlan(initialSteps, 2, [2]);
  });
  const [pendingRequests, setPendingRequests] = useState<readonly PendingRequest[]>(() =>
    initialScene === "waitingApproval" ? [makeApprovalRequest(locale, "attempt-1")] : [],
  );
  const [historyAttempts, setHistoryAttempts] = useState<readonly HistoryAttemptRecord[]>(() =>
    initialScene === "stopped"
      ? makeHistoryAttempts(locale)
      : initialScene === "completedPartial"
        ? [
            {
              id: "attempt-1",
              labelIndex: 1,
              runStatus: "succeeded",
              finishedAt: "2026-12-16T08:11:44Z",
              duration: locale === "zh-Hans" ? "4 分 18 秒" : "4m 18s",
              snapshot: makeSnapshot({
                runId: "run-perm-1",
                attemptId: "attempt-1",
                revision: 5,
                plan: makePlan(BASE_STEP_LABELS[locale], 5),
              }),
            },
          ]
        : [],
  );

  // Per-attempt disclosure state: manual decisions ALWAYS win across updates, reorders, clear & restore.
  const [overviewOpen, setOverviewOpen] = useState(initialOverviewOpen);
  const [manualOverviewClosed, setManualOverviewClosed] = useState(!initialOverviewOpen);
  const [planOpenByAttempt, setPlanOpenByAttempt] = useState<Record<string, boolean>>(() => ({
    "attempt-1": initialPlanOpen && initialScene !== "finalizing",
  }));
  const [manualPlanPref, setManualPlanPref] = useState<Record<string, boolean>>({});
  const [autoExpandedAttempts, setAutoExpandedAttempts] = useState<Record<string, boolean>>(() =>
    initialPlanOpen && initialScene !== "finalizing" ? { "attempt-1": true } : {},
  );
  const [draft, setDraft] = useState<{ text: string; doc?: TiptapComposerProps["chipDoc"] }>({
    text:
      initialScene === "imeAndScroll"
        ? locale === "zh-Hans"
          ? "正在编辑：保留旧尝试历史，同时验证输入法"
          : "Drafting: keep attempt history while testing updates"
        : "",
  });

  // Reset fixture text when Storybook toolbar switches locale.
  const previousLocaleRef = useRef<TaskProgressLocale>(locale);
  useEffect(() => {
    if (previousLocaleRef.current === locale) return;
    previousLocaleRef.current = locale;
    applyScene(scene, locale);
  });

  function applyScene(next: StoryScene, targetLocale: TaskProgressLocale = locale) {
    const steps =
      next === "longPlan"
        ? [...BASE_STEP_LABELS[targetLocale], ...LONG_PLAN_EXTRA_STEPS[targetLocale]]
        : [...BASE_STEP_LABELS[targetLocale]];
    setScene(next);
    setActiveThread("thread-perm-a");
    setAttemptId("attempt-1");
    setRevision(1);
    setConnected(next !== "offline");
    setRunStatus(next === "stopped" ? "cancelled" : next === "completedPartial" ? "succeeded" : "running");
    setPendingRequests(next === "waitingApproval" ? [makeApprovalRequest(targetLocale, "attempt-1")] : []);

    if (next === "noPlan") {
      setPlan([]);
      setHistoryAttempts([]);
    } else if (next === "finalizing") {
      setPlan(makePlan(steps, steps.length));
      setHistoryAttempts([]);
    } else if (next === "completedPartial") {
      setPlan(makePlan(steps, 5));
      setHistoryAttempts([
        {
          id: "attempt-1",
          labelIndex: 1,
          runStatus: "succeeded",
          finishedAt: "2026-12-16T08:11:44Z",
          duration: targetLocale === "zh-Hans" ? "4 分 18 秒" : "4m 18s",
          snapshot: makeSnapshot({
            runId: "run-perm-1",
            attemptId: "attempt-1",
            revision: 5,
            plan: makePlan(BASE_STEP_LABELS[targetLocale], 5),
          }),
        },
      ]);
    } else if (next === "stopped") {
      setPlan(makePlan(steps, 2, [2]));
      setHistoryAttempts(makeHistoryAttempts(targetLocale));
    } else {
      setPlan(makePlan(steps, 2, [2]));
      setHistoryAttempts([]);
    }

    const shouldDefaultExpand = next !== "finalizing" && next !== "stopped" && next !== "completedPartial";
    setOverviewOpen(true);
    setManualOverviewClosed(false);
    setPlanOpenByAttempt({ "attempt-1": shouldDefaultExpand });
    setManualPlanPref({});
    setAutoExpandedAttempts(shouldDefaultExpand ? { "attempt-1": true } : {});
  }

  const isThreadB = activeThread === "thread-perm-b";
  const snapshot =
    !isThreadB && plan.length > 0
      ? makeSnapshot({ runId: "run-perm-1", attemptId, revision, plan })
      : undefined;

  const memberMode =
    scene === "multiMembersAndJobs"
      ? "multi"
      : scene === "waitingApproval" && pendingRequests.length > 0
        ? "waiting"
        : runStatus === "succeeded" || scene === "finalizing"
          ? "done"
          : runStatus === "cancelled"
            ? "stopped"
            : "default";
  const memberSet = useMemo(() => makeStoryMembers(locale, memberMode), [locale, memberMode]);

  const jobs: readonly OverviewJobItem[] = useMemo(() => {
    if (scene !== "multiMembersAndJobs" || isThreadB) return [];
    return [
      { id: "job-sb", name: "Storybook", status: "ready", detail: t("jobsReady") },
      { id: "job-api", name: locale === "zh-Hans" ? "预览 API" : "Preview API", status: "failed", detail: t("jobsFailed") },
    ];
  }, [scene, isThreadB, locale, t]);

  const projection = deriveTaskProgress({
    runStatus: isThreadB ? "running" : runStatus,
    attemptId: isThreadB ? "attempt-b-1" : attemptId,
    snapshot,
    pendingRequests: isThreadB ? [] : pendingRequests,
    connected,
    members: isThreadB ? [] : memberSet.members,
    target: "current",
  });

  // One-time auto-expand when an incomplete plan first appears while actively viewing.
  if (
    !isThreadB &&
    !manualOverviewClosed &&
    shouldAutoExpandPlan({
      viewingLive: true,
      alreadyAutoExpanded: Boolean(autoExpandedAttempts[attemptId]),
      hasManualPreference: attemptId in manualPlanPref,
      projection,
    })
  ) {
    setAutoExpandedAttempts(prev => ({ ...prev, [attemptId]: true }));
    setPlanOpenByAttempt(prev => ({ ...prev, [attemptId]: true }));
  }

  const currentPlanOpen = Boolean(planOpenByAttempt[attemptId]);

  function advanceStep() {
    setRevision(r => r + 1);
    setPlan(prev => {
      const next = prev.map(item => ({ ...item }));
      const activeIdx = next.findIndex(item => item.status === "inProgress");
      if (activeIdx >= 0) {
        next[activeIdx]!.status = "completed";
        if (next[activeIdx + 1]) next[activeIdx + 1]!.status = "inProgress";
      } else {
        const pendingIdx = next.findIndex(item => item.status === "pending");
        if (pendingIdx >= 0) next[pendingIdx]!.status = "inProgress";
      }
      return next;
    });
  }

  function reorderSteps() {
    setRevision(r => r + 1);
    setPlan(prev => {
      if (prev.length < 2) return prev;
      const copy = [...prev];
      const last = copy.pop()!;
      copy.splice(1, 0, last);
      return copy;
    });
  }

  function addStep() {
    setRevision(r => r + 1);
    setPlan(prev => [...prev, { step: EXTRA_STEP_TEXT[locale], status: "pending" }]);
  }

  function removeLastStep() {
    setRevision(r => r + 1);
    setPlan(prev => prev.slice(0, -1));
  }

  function stopRun() {
    const snap = plan.length > 0 ? makeSnapshot({ runId: "run-perm-1", attemptId, revision, plan }) : undefined;
    setRunStatus("cancelled");
    setPendingRequests([]);
    setHistoryAttempts(prev => [
      ...prev.filter(item => item.id !== attemptId),
      {
        id: attemptId,
        labelIndex: prev.length + 1,
        runStatus: "cancelled",
        finishedAt: "2026-12-16T08:05:10Z",
        duration: locale === "zh-Hans" ? "5 分 08 秒" : "5m 08s",
        snapshot: snap,
      },
    ]);
  }

  function retryFromReply() {
    const nextAttemptId = `attempt-${historyAttempts.length + 1}`;
    setAttemptId(nextAttemptId);
    setRevision(1);
    setRunStatus("running");
    setPendingRequests([]);
    // Fresh retry attempt starts with NO plan — must NEVER inherit stale count from attempt-1!
    setPlan([]);
    setManualPlanPref(prev => ({ ...prev }));
  }

  function simulateMidRunJoin() {
    setPlanOpenByAttempt(prev => ({ ...prev, [attemptId]: false }));
    setManualPlanPref(prev => ({ ...prev, [attemptId]: false }));
    setAutoExpandedAttempts(prev => ({ ...prev, [attemptId]: true }));
    setOverviewOpen(false);
    setManualOverviewClosed(true);
  }

  const replyNote =
    isThreadB
      ? t("taskPlanThreadBEmpty")
      : scene === "waitingApproval" && pendingRequests.length > 0
        ? locale === "zh-Hans"
          ? "迁移需要写入项目配置，请先处理审批请求。"
          : "Migration needs to write project configuration. Handle the approval request first."
        : scene === "finalizing" || (projection.isAllCompleted && runStatus === "running")
          ? locale === "zh-Hans"
            ? "六项计划均已完成，正在整理验收记录。"
            : "All six items are checked. Wrapping up verification notes."
          : runStatus === "cancelled"
            ? locale === "zh-Hans"
              ? "已停止。旧入口已清理，数据迁移尚未完成。"
              : "Stopped. Legacy entries are removed; data migration is still pending."
            : runStatus === "succeeded"
              ? locale === "zh-Hans"
                ? "运行成功。计划仅保留实际完成的 5/6 记录，不自动补勾。"
                : "Run succeeded. Plan keeps the recorded 5/6 without auto-checking the last item."
              : t("taskPlanNoPlanActivity");

  const showLongContent = scene === "longPlan" || scene === "imeAndScroll" || scene === "running";
  const paragraphs = showLongContent
    ? longReplyParagraphs(locale, scene === "imeAndScroll" ? 12 : scene === "longPlan" ? 8 : 0)
    : [];

  const sandboxBar = showSandboxBar ? (
    <div
      data-sandbox-bar=""
      className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-hairline bg-canvas px-3 py-2 text-[12px]"
    >
      <label className="sr-only" htmlFor="tp-scene-select">
        {t("taskPlanSandboxStateLabel")}
      </label>
      <select
        id="tp-scene-select"
        aria-label={t("taskPlanSandboxStateLabel")}
        value={scene}
        onChange={event => applyScene(event.target.value as StoryScene)}
        className="h-7 rounded-md border border-hairline bg-surface px-2 text-[12px] text-primary"
      >
        <option value="running">{locale === "zh-Hans" ? "执行中 2/6" : "Running 2/6"}</option>
        <option value="waitingApproval">{locale === "zh-Hans" ? "等待审批" : "Waiting approval"}</option>
        <option value="finalizing">{locale === "zh-Hans" ? "正在收尾 6/6" : "Finishing up 6/6"}</option>
        <option value="stopped">{locale === "zh-Hans" ? "已停止（按尝试回看）" : "Stopped (history)"}</option>
        <option value="completedPartial">{locale === "zh-Hans" ? "已完成 5/6" : "Succeeded 5/6"}</option>
        <option value="noPlan">{locale === "zh-Hans" ? "无计划" : "No plan"}</option>
        <option value="offline">{locale === "zh-Hans" ? "连接断开" : "Offline"}</option>
        <option value="longPlan">{locale === "zh-Hans" ? "长计划（18 步）" : "Long plan (18 steps)"}</option>
        <option value="multiMembersAndJobs">{locale === "zh-Hans" ? "多成员 + 后台任务" : "Members + Jobs"}</option>
        <option value="imeAndScroll">{locale === "zh-Hans" ? "输入法与上翻锚点" : "IME & scroll anchor"}</option>
      </select>
      <Button size="xs" variant="outline" onClick={advanceStep} disabled={isThreadB || runStatus !== "running" || plan.length === 0}>
        {t("taskPlanSandboxUpdate")}
      </Button>
      <Button size="xs" variant="outline" onClick={reorderSteps} disabled={isThreadB || plan.length < 2}>
        {t("taskPlanSandboxReorder")}
      </Button>
      <Button size="xs" variant="outline" onClick={addStep} disabled={isThreadB}>
        {t("taskPlanSandboxAdd")}
      </Button>
      <Button size="xs" variant="outline" onClick={removeLastStep} disabled={isThreadB || plan.length === 0}>
        {t("taskPlanSandboxRemove")}
      </Button>
      <Button
        size="xs"
        variant="outline"
        onClick={() => {
          setRevision(r => r + 1);
          setPlan(prev => (prev.length > 0 ? [] : makePlan(BASE_STEP_LABELS[locale], 2, [2])));
        }}
        disabled={isThreadB}
      >
        {plan.length > 0 ? t("taskPlanSandboxClear") : t("taskPlanSandboxRestore")}
      </Button>
      <Button
        size="xs"
        variant="outline"
        onClick={() => {
          setRevision(r => r + 1);
          setPlan(prev => prev.map(item => ({ ...item, status: "completed" })));
        }}
        disabled={isThreadB || plan.length === 0}
      >
        {t("taskPlanSandboxCompleteAll")}
      </Button>
      {runStatus === "running" && !isThreadB ? (
        <Button size="xs" variant="outline" onClick={stopRun}>
          {t("taskPlanSandboxStop")}
        </Button>
      ) : !isThreadB ? (
        <Button size="xs" variant="outline" onClick={retryFromReply}>
          {t("taskPlanSandboxRetry")}
        </Button>
      ) : null}
      <Button size="xs" variant="outline" onClick={() => setConnected(prev => !prev)}>
        {t("taskPlanSandboxToggleOffline")}
      </Button>
      <Button
        size="xs"
        variant="outline"
        onClick={() => setActiveThread(prev => (prev === "thread-perm-a" ? "thread-perm-b" : "thread-perm-a"))}
      >
        {isThreadB ? t("taskPlanSandboxSwitchBack") : t("taskPlanSandboxSwitchThread")}
      </Button>
      <Button size="xs" variant="outline" onClick={simulateMidRunJoin} disabled={isThreadB}>
        {t("taskPlanSandboxMidJoin")}
      </Button>
      <Button size="xs" variant="ghost" onClick={() => applyScene(scene)}>
        {t("taskPlanSandboxReset")}
      </Button>
    </div>
  ) : null;

  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <TaskProgressOverviewSurface
          projectName="MyAgent"
          threadId={activeThread}
          threadTitle={isThreadB ? t("taskPlanThreadBTitle") : t("taskPlanThreadATitle")}
          projection={projection}
          planOpen={currentPlanOpen}
          onPlanOpenChange={next => {
            setManualPlanPref(prev => ({ ...prev, [attemptId]: next }));
            setPlanOpenByAttempt(prev => ({ ...prev, [attemptId]: next }));
          }}
          overviewOpen={overviewOpen}
          onOverviewOpenChange={(next, reason) => {
            setOverviewOpen(next);
            if (reason === "user" || reason === "escape") {
              setManualOverviewClosed(!next);
            }
          }}
          members={isThreadB ? [] : memberSet.members}
          tasks={isThreadB ? [] : memberSet.tasks}
          requests={isThreadB ? [] : memberSet.requests}
          jobs={jobs}
          pendingRequests={isThreadB ? [] : pendingRequests}
          onRespondRequest={async () => {
            setPendingRequests([]);
          }}
          userPrompt={isThreadB ? t("taskPlanUserPromptB") : t("taskPlanUserPromptA")}
          replyLead={isThreadB ? t("taskPlanThreadBEmpty") : t("taskPlanLongReplyIntro")}
          replyNote={replyNote}
          replyParagraphs={paragraphs}
          processToolsCount={isThreadB ? 4 : 18}
          runStatus={isThreadB ? "running" : runStatus}
          runDuration={runStatus === "cancelled" ? (locale === "zh-Hans" ? "5 分 08 秒" : "5m 08s") : runStatus === "succeeded" ? (locale === "zh-Hans" ? "4 分 18 秒" : "4m 18s") : undefined}
          finishedAt="2026-12-16T08:05:10Z"
          historyAttempts={isThreadB ? [] : historyAttempts}
          showSidebar={showSidebar}
          feedRef={feedRef}
          sidebarThreads={[
            {
              id: "thread-perm-a",
              title: t("taskPlanThreadATitle"),
              branch: "feature/permissions",
              active: !isThreadB,
              onSelect: () => setActiveThread("thread-perm-a"),
            },
            {
              id: "thread-perm-b",
              title: t("taskPlanThreadBTitle"),
              branch: "fix/error-codes",
              active: isThreadB,
              onSelect: () => setActiveThread("thread-perm-b"),
            },
          ]}
          sandboxBar={sandboxBar}
          composer={buildComposer({
            draft,
            setDraft,
            canStop: !isThreadB && runStatus === "running",
          })}
        />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

function StateMatrixView() {
  const locale = useStoryLocale();
  const { t } = useTranslation("workbench");
  const steps = BASE_STEP_LABELS[locale];
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});

  const rows: {
    key: string;
    label: string;
    expected: TaskProgressExecutionState;
    runStatus: Run["status"] | "interrupted";
    connected: boolean;
    stopping?: boolean;
    holdingQueue?: boolean;
    waitingConfirmation?: boolean;
    pendingRequests?: readonly PendingRequest[];
    plan: LivePlan;
    target: "current" | "history";
  }[] = [
    {
      key: "succeeded-partial",
      label: locale === "zh-Hans" ? "1. 运行成功（5/6 不补勾）" : "1. Succeeded (5/6, no auto-check)",
      expected: "succeeded",
      runStatus: "succeeded",
      connected: true,
      plan: makePlan(steps, 5),
      target: "history",
    },
    {
      key: "failed-partial",
      label: locale === "zh-Hans" ? "1. 运行失败（2/6 不猜失败步）" : "1. Failed (2/6, no guessed step)",
      expected: "failed",
      runStatus: "failed",
      connected: true,
      plan: makePlan(steps, 2, [2]),
      target: "history",
    },
    {
      key: "cancelled-partial",
      label: locale === "zh-Hans" ? "1. 已停止（2/6）" : "1. Stopped (2/6)",
      expected: "cancelled",
      runStatus: "cancelled",
      connected: true,
      plan: makePlan(steps, 2, [2]),
      target: "history",
    },
    {
      key: "interrupted",
      label: locale === "zh-Hans" ? "1. 已中断（2/6）" : "1. Interrupted (2/6)",
      expected: "interrupted",
      runStatus: "interrupted",
      connected: true,
      plan: makePlan(steps, 2, [2]),
      target: "history",
    },
    {
      key: "offline",
      label: locale === "zh-Hans" ? "2. 离线（静止图标，保留计数）" : "2. Offline (static, keep count)",
      expected: "offline",
      runStatus: "running",
      connected: false,
      plan: makePlan(steps, 2, [2]),
      target: "current",
    },
    {
      key: "stopping",
      label: locale === "zh-Hans" ? "3a. 正在停止" : "3a. Stopping",
      expected: "stopping",
      runStatus: "running",
      connected: true,
      stopping: true,
      plan: makePlan(steps, 2, [2]),
      target: "current",
    },
    {
      key: "held",
      label: locale === "zh-Hans" ? "3b. 已暂停" : "3b. Paused / held",
      expected: "held",
      runStatus: "running",
      connected: true,
      holdingQueue: true,
      plan: makePlan(steps, 2, [2]),
      target: "current",
    },
    {
      key: "waiting-approval",
      label: locale === "zh-Hans" ? "3c. 等待审批（优先提示）" : "3c. Waiting approval",
      expected: "waitingApproval",
      runStatus: "running",
      connected: true,
      pendingRequests: [makeApprovalRequest(locale)],
      plan: makePlan(steps, 2, [2]),
      target: "current",
    },
    {
      key: "waiting-input",
      label: locale === "zh-Hans" ? "3d. 等待输入" : "3d. Waiting input",
      expected: "waitingInput",
      runStatus: "running",
      connected: true,
      pendingRequests: [makeUserInputRequest(locale)],
      plan: makePlan(steps, 2, [2]),
      target: "current",
    },
    {
      key: "waiting-request",
      label: locale === "zh-Hans" ? "3e. 等待确认" : "3e. Waiting confirmation",
      expected: "waitingRequest",
      runStatus: "running",
      connected: true,
      waitingConfirmation: true,
      plan: makePlan(steps, 2, [2]),
      target: "current",
    },
    {
      key: "queued",
      label: locale === "zh-Hans" ? "3f. 排队中" : "3f. Queued",
      expected: "queued",
      runStatus: "queued",
      connected: true,
      plan: makePlan(steps, 0),
      target: "current",
    },
    {
      key: "finalizing",
      label: locale === "zh-Hans" ? "4. 全部勾选仍运行（正在收尾）" : "4. All checked, running (finishing)",
      expected: "finalizing",
      runStatus: "running",
      connected: true,
      plan: makePlan(steps, 6),
      target: "current",
    },
    {
      key: "running-single",
      label: locale === "zh-Hans" ? "5a. 运行中（单活动步骤）" : "5a. Running (single active step)",
      expected: "running",
      runStatus: "running",
      connected: true,
      plan: makePlan(steps, 2, [2]),
      target: "current",
    },
    {
      key: "running-multi",
      label: locale === "zh-Hans" ? "5b. 运行中（多活动项 +1）" : "5b. Running (multi-active +1)",
      expected: "running",
      runStatus: "running",
      connected: true,
      plan: makePlan(steps, 2, [2, 3]),
      target: "current",
    },
    {
      key: "running-none-active",
      label: locale === "zh-Hans" ? "5c. 运行中（无活动项不猜下一步）" : "5c. Running (no active step)",
      expected: "running",
      runStatus: "running",
      connected: true,
      plan: makePlan(steps, 2),
      target: "current",
    },
  ];

  return (
    <div className="min-h-dvh bg-canvas p-6 text-primary">
      <div className="mx-auto max-w-[1120px] space-y-5">
        <header className="space-y-1">
          <h1 className="text-[18px] font-semibold">
            {locale === "zh-Hans" ? "任务进度 · 状态冲突裁决矩阵" : "Task Progress · State Precedence Matrix"}
          </h1>
          <p className="text-[13px] text-secondary">
            {locale === "zh-Hans"
              ? "按 PLAN.md 表格从上到下裁决；右侧展示同一右上概览触发器的计数与提示表现。"
              : "Resolved top-to-bottom per PLAN.md; right side shows the same top-right overview badge output."}
          </p>
        </header>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {rows.map(row => {
            const projection = deriveTaskProgress({
              runStatus: row.runStatus,
              attemptId: `m-${row.key}`,
              snapshot: makeSnapshot({
                runId: "run-m",
                attemptId: `m-${row.key}`,
                revision: 1,
                plan: row.plan,
              }),
              connected: row.connected,
              stopping: row.stopping,
              holdingQueue: row.holdingQueue,
              waitingConfirmation: row.waitingConfirmation,
              pendingRequests: row.pendingRequests,
              target: row.target,
            });
            const isOpen = Boolean(openMap[row.key]);
            return (
              <div
                key={row.key}
                data-matrix-row={row.key}
                data-derived-state={projection.state}
                className="flex flex-col gap-2 rounded-[14px] border border-hairline bg-surface p-3"
              >
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="min-w-0 truncate font-medium text-secondary">{row.label}</span>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-[6px] bg-subtle px-2 py-0.5 text-[12px]">
                    <span>{t("overviewTitle")}</span>
                    <OverviewPlanBadge projection={projection} />
                  </span>
                </div>
                <TaskPlanPanel
                  variant={row.target === "history" ? "history" : "overview"}
                  projection={projection}
                  open={isOpen}
                  onOpenChange={next => setOpenMap(prev => ({ ...prev, [row.key]: next }))}
                  className={row.target === "current" ? "rounded-[10px] border border-hairline" : undefined}
                  onLocateRequest={row.pendingRequests?.length ? () => {} : undefined}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const meta = {
  title: "Design-Only/Task Progress Overview",
  component: InteractiveTaskProgress,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof InteractiveTaskProgress>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {
  args: { initialScene: "running", showSandboxBar: true },
};

export const Running: Story = {
  args: { initialScene: "running", showSandboxBar: false },
};

export const WaitingApproval: Story = {
  args: { initialScene: "waitingApproval", showSandboxBar: false },
};

export const Finalizing: Story = {
  args: { initialScene: "finalizing", showSandboxBar: false, initialPlanOpen: false },
};

export const StoppedAndHistory: Story = {
  args: { initialScene: "stopped", showSandboxBar: false },
  play: async ({ canvasElement }) => {
    const trigger = await within(canvasElement).findByRole("button", { name: /^(运行详情|Run details)$/ });
    await userEvent.click(trigger);
  },
};

export const CompletedPartial: Story = {
  args: { initialScene: "completedPartial", showSandboxBar: false },
};

export const NoPlan: Story = {
  args: { initialScene: "noPlan", showSandboxBar: false },
};

export const Offline: Story = {
  args: { initialScene: "offline", showSandboxBar: false },
};

export const LongPlan: Story = {
  args: { initialScene: "longPlan", showSandboxBar: false },
};

export const MultipleMembersAndJobs: Story = {
  args: { initialScene: "multiMembersAndJobs", showSandboxBar: false },
};

export const ImeAndScrollSafety: Story = {
  args: { initialScene: "imeAndScroll", showSandboxBar: true },
};

export const NarrowPopover: Story = {
  args: { initialScene: "waitingApproval", showSandboxBar: false, showSidebar: false },
  parameters: { viewport: { defaultViewport: "panel" } },
  play: async ({ canvasElement }) => {
    const trigger = canvasElement.querySelector<HTMLButtonElement>("[data-overview-trigger]");
    if (trigger && trigger.getAttribute("aria-expanded") !== "true") {
      await userEvent.click(trigger);
    }
  },
};

export const StateMatrix: StoryObj = {
  render: () => <StateMatrixView />,
};
