import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChevronDown, Paperclip, Terminal } from "lucide-react";
import type { ErrorInfo, QueuePauseReason, QueueState } from "@workloom/contracts";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  ComposerPrimaryAction,
  type ComposerPrimaryActionMode,
  type ComposerPrimaryActionProps,
} from "@/features/thread/composer-primary-action";
import { QueueTray, type QueueTrayItem } from "@/features/thread/queue-tray";

const baseItems: readonly QueueTrayItem[] = [
  {
    id: "q-1",
    prompt: "补充边界用例：验证退款金额等于实付金额时不会触发超额拦截",
    sourceKind: "user",
    position: 0,
    configDiffLabels: ["GPT-5.4 · 高"],
  },
  {
    id: "q-2",
    prompt: "同步更新 docs/architecture/03-workbench-and-tools.md 中关于队列暂停状态的说明",
    sourceKind: "user",
    position: 1,
    attachmentCount: 2,
  },
];

const longQueueItems: readonly QueueTrayItem[] = [
  {
    id: "q-1",
    prompt: "从上次中断点继续核对 66Cafe 退款流水与入账凭证",
    sourceKind: "continuation",
    continuation: { kind: "manual_resume", sourceRunId: "run-41" },
    position: 0,
  },
  ...baseItems.map((item, idx) => ({ ...item, id: `q-${idx + 2}`, position: idx + 1 })),
  {
    id: "q-4",
    prompt: "检查暗色与浅色主题下队列条状态点与按钮热区对比度",
    sourceKind: "user",
    position: 3,
    configDiffLabels: ["Claude Opus · Max", "自动编辑"],
  },
  {
    id: "q-5",
    prompt: "确认重排后位置序号按 1..N 连续刷新且无布局跳动",
    sourceKind: "user",
    position: 4,
  },
  {
    id: "q-6",
    prompt: "整理最终改动摘要与验证命令清单，准备提交评审",
    sourceKind: "user",
    position: 5,
    configDiffLabels: ["GPT-5.4 · 中", "只读", "优先"],
  },
];

const preflightFailureError: ErrorInfo = {
  code: "MODEL_UNAVAILABLE",
  message: "所选模型 gpt-5.4-preview 当前不可用，请切换可用模型或编辑队首消息后继续。",
};

interface InteractivePreviewProps {
  initialItems: readonly QueueTrayItem[];
  initialQueueState: QueueState;
  initialPauseReason: QueuePauseReason;
  running: boolean;
  canSteer: boolean;
  steerDisabledReason?: string;
  preflightError?: ErrorInfo | null;
  initialEditingId?: string | null;
  initialPrompt?: string;
  initialExpanded?: boolean;
}

function ComposerWithQueuePreview({
  initialItems,
  initialQueueState,
  initialPauseReason,
  running,
  canSteer,
  steerDisabledReason,
  preflightError = null,
  initialEditingId = null,
  initialPrompt = "",
  initialExpanded,
}: InteractivePreviewProps) {
  const { t } = useTranslation("workbench");
  const [items, setItems] = useState<readonly QueueTrayItem[]>(initialItems);
  const [queueState, setQueueState] = useState<QueueState>(initialQueueState);
  const [pauseReason, setPauseReason] = useState<QueuePauseReason>(initialPauseReason);
  const [editingInputId, setEditingInputId] = useState<string | null>(initialEditingId);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [invertModifier, setInvertModifier] = useState(false);
  const [lastEvent, setLastEvent] = useState<string>("");

  const hasText = prompt.trim().length > 0;

  const primaryMode: ComposerPrimaryActionMode = (() => {
    if (editingInputId) return hasText ? "edit_save" : "blocked";
    if (running) {
      if (!hasText) return "stop";
      if (canSteer) return invertModifier ? "queue" : "steer";
      return "queue";
    }
    if (hasText) return "send";
    if (queueState === "paused" && items.length > 0) return "resume";
    return "blocked";
  })();

  function handleEdit(id: string) {
    const target = items.find(item => item.id === id);
    if (!target) return;
    setEditingInputId(id);
    setPrompt(target.prompt);
    setLastEvent(`edit:${id}`);
  }

  function handleCancelEdit() {
    setEditingInputId(null);
    setPrompt("");
    setLastEvent("edit:cancel");
  }

  function handleReorder(id: string, nextIndex: number) {
    const currentIndex = items.findIndex(item => item.id === id);
    if (currentIndex < 0 || nextIndex < 0 || nextIndex >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(currentIndex, 1);
    if (!moved) return;
    copy.splice(nextIndex, 0, moved);
    setItems(copy);
    setLastEvent(`reorder:${id}->${nextIndex + 1}`);
  }

  function handleCancel(id: string) {
    setItems(prev => prev.filter(item => item.id !== id));
    if (editingInputId === id) {
      setEditingInputId(null);
      setPrompt("");
    }
    setLastEvent(`cancel:${id}`);
  }

  function handlePromoteToSteer(id: string) {
    setItems(prev => prev.filter(item => item.id !== id));
    setLastEvent(`steer:${id}`);
  }

  function handleResume() {
    setQueueState("active");
    setPauseReason(null);
    setLastEvent("resume:queue");
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (editingInputId && hasText) {
      setItems(prev => prev.map(item => (item.id === editingInputId ? { ...item, prompt: prompt.trim() } : item)));
      setEditingInputId(null);
      setPrompt("");
      setLastEvent(`save:${editingInputId}`);
      return;
    }
    if (hasText && (running || queueState === "paused")) {
      const nextId = `q-${Date.now()}`;
      setItems(prev => [...prev, { id: nextId, prompt: prompt.trim(), sourceKind: "user", position: prev.length }]);
      setPrompt("");
      setLastEvent(`${primaryMode}:${nextId}`);
    }
  }

  return (
    <div className="min-h-[320px] bg-canvas p-6 text-primary">
      <div className="mx-auto w-full max-w-[760px]">
        <QueueTray
          items={items}
          queueState={queueState}
          queuePauseReason={pauseReason}
          preflightError={preflightError}
          canSteer={canSteer && running}
          steerDisabledReason={steerDisabledReason}
          editingInputId={editingInputId}
          expanded={initialExpanded}
          onPromoteToSteer={handlePromoteToSteer}
          onEdit={handleEdit}
          onCancelEdit={handleCancelEdit}
          onReorder={handleReorder}
          onCancel={handleCancel}
          onResumeQueue={handleResume}
        />

        <form
          aria-label={t("composer")}
          onSubmit={handleSubmit}
          className="rounded-composer border border-hairline bg-surface px-4 pt-3.5 pb-2 shadow-composer focus-within:border-strong motion-interactive"
        >
          <textarea
            aria-label={t("message")}
            rows={1}
            value={prompt}
            placeholder={t("projectPrompt")}
            onChange={event => setPrompt(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Meta" || event.key === "Control") setInvertModifier(true);
            }}
            onKeyUp={event => {
              if (event.key === "Meta" || event.key === "Control") setInvertModifier(false);
            }}
            className="block field-sizing-content max-h-[min(32dvh,224px)] min-h-12 w-full resize-none bg-transparent py-0.5 text-[14px]/relaxed placeholder:text-muted"
          />
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 pt-2">
            <span className="-ml-1 grid size-6 shrink-0 place-items-center text-muted" title={t("noAttachments")}>
              <Paperclip className="size-[15px]" aria-hidden="true" />
            </span>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-secondary">
                <Terminal className="size-3.5" aria-hidden="true" />
                <span className="font-medium text-primary">GPT-5.4</span>
                <span>{t("effortMedium")}</span>
                <ChevronDown className="size-3 text-muted" aria-hidden="true" />
              </span>
              <ComposerPrimaryAction
                mode={primaryMode}
                pausedQueueAppend={queueState === "paused" && !running}
                canSteer={canSteer}
                onAction={() => {
                  if (primaryMode === "resume") handleResume();
                  if (primaryMode === "stop") {
                    setQueueState("paused");
                    setPauseReason("user_stop");
                    setLastEvent("stop:run");
                  }
                }}
              />
            </div>
          </div>
        </form>

        {lastEvent && (
          <p className="mt-2 px-1 font-mono-code text-[11px] text-muted" aria-live="polite">
            {lastEvent}
          </p>
        )}
      </div>
    </div>
  );
}

function PrimaryActionOverview() {
  const { t } = useTranslation("workbench");
  const mod = "⌘";

  const rows: readonly {
    id: string;
    mode: ComposerPrimaryActionMode;
    props: ComposerPrimaryActionProps;
    scenario: string;
    tooltipPreview: string;
  }[] = [
    {
      id: "send-idle",
      mode: "send",
      props: { mode: "send", modifierKey: mod },
      scenario: "空闲 + 草稿非空",
      tooltipPreview: t("sendEnter"),
    },
    {
      id: "send-paused",
      mode: "send",
      props: { mode: "send", pausedQueueAppend: true, modifierKey: mod },
      scenario: "队列暂停 + 草稿非空（追加队尾）",
      tooltipPreview: t("sendPausedQueue"),
    },
    {
      id: "stop",
      mode: "stop",
      props: { mode: "stop", modifierKey: mod },
      scenario: "运行中 + 草稿为空",
      tooltipPreview: t("stopRun"),
    },
    {
      id: "stop-cooldown-stopping",
      mode: "stop_cooldown",
      props: { mode: "stop_cooldown", stopping: true, modifierKey: mod },
      scenario: "停止请求发送中（LoaderCircle）",
      tooltipPreview: t("stopping"),
    },
    {
      id: "stop-cooldown-window",
      mode: "stop_cooldown",
      props: { mode: "stop_cooldown", stopping: false, modifierKey: mod },
      scenario: "停止落地 500ms 冷却窗（禁用防误触）",
      tooltipPreview: t("stopCooldown"),
    },
    {
      id: "steer",
      mode: "steer",
      props: { mode: "steer", canSteer: true, modifierKey: mod },
      scenario: "运行中 + 草稿非空 + 默认走 Steer",
      tooltipPreview: t("steerHint", { mod }),
    },
    {
      id: "queue-steerable",
      mode: "queue",
      props: { mode: "queue", canSteer: true, modifierKey: mod },
      scenario: "运行中 + 草稿非空 + 走 Queue（可反转 Steer）",
      tooltipPreview: t("queueHintSteerable", { mod }),
    },
    {
      id: "queue-only",
      mode: "queue",
      props: { mode: "queue", canSteer: false, modifierKey: mod },
      scenario: "运行中 + 草稿非空 + Provider 不支持 Steer",
      tooltipPreview: t("queueHint"),
    },
    {
      id: "resume-queue",
      mode: "resume",
      props: { mode: "resume", manualResume: false, modifierKey: mod },
      scenario: "空闲 + 草稿为空 + 存在暂停队列",
      tooltipPreview: t("resumeQueue"),
    },
    {
      id: "resume-run",
      mode: "resume",
      props: { mode: "resume", manualResume: true, modifierKey: mod },
      scenario: "空闲 + 草稿为空 + 人工续跑中断回合",
      tooltipPreview: t("resumeRun"),
    },
    {
      id: "edit-save",
      mode: "edit_save",
      props: { mode: "edit_save", modifierKey: mod },
      scenario: "队列项拉回编辑态 + 内容非空",
      tooltipPreview: t("editSaveHint"),
    },
    {
      id: "blocked",
      mode: "blocked",
      props: { mode: "blocked", blockedReason: t("pendingRequestHint"), modifierKey: mod },
      scenario: "阻塞态（待确认请求 / 空草稿 / 无可用模型）",
      tooltipPreview: t("pendingRequestHint"),
    },
  ];

  return (
    <div className="min-h-screen bg-canvas p-6 text-primary">
      <div className="mx-auto max-w-[760px] space-y-3">
        <div className="space-y-1">
          <h1 className="text-page-title text-primary">Composer Primary Action · 8 Modes</h1>
          <p className="text-meta text-secondary">
            单按钮位全状态总览（悬停按钮可检查实时 Tooltip）。
          </p>
        </div>
        <div className="overflow-hidden rounded-lg border border-hairline bg-surface">
          <ul className="divide-y divide-hairline">
            {rows.map(row => (
              <li
                key={row.id}
                className="grid grid-cols-[44px_124px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-3 px-3 py-2.5 text-[12px]"
              >
                <div className="flex justify-center">
                  <ComposerPrimaryAction {...row.props} type="button" />
                </div>
                <span className="font-mono-code text-[11px] text-secondary">{row.mode}</span>
                <span className="min-w-0 text-primary">{row.scenario}</span>
                <span className="min-w-0 truncate font-mono-code text-[11px] text-muted" title={row.tooltipPreview}>
                  {row.tooltipPreview}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

const meta = {
  title: "Features/Steer & Queue",
  component: ComposerWithQueuePreview,
  decorators: [
    Story => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ComposerWithQueuePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PrimaryActionStates: Story = {
  args: {
    initialItems: baseItems,
    initialQueueState: "active",
    initialPauseReason: null,
    running: true,
    canSteer: true,
  },
  render: () => <PrimaryActionOverview />,
};

export const RunningQueuedSteerable: Story = {
  args: {
    initialItems: baseItems,
    initialQueueState: "active",
    initialPauseReason: null,
    running: true,
    canSteer: true,
    initialPrompt: "请先确认退款上限校验再继续修改路由",
  },
};

export const RunningQueuedNoSteer: Story = {
  args: {
    initialItems: baseItems,
    initialQueueState: "active",
    initialPauseReason: null,
    running: true,
    canSteer: false,
    steerDisabledReason: "当前 Provider 会话不支持运行中插话（Steer）",
    initialPrompt: "完成后顺便更新 changelog",
  },
};

export const PausedByUserStop: Story = {
  args: {
    initialItems: baseItems,
    initialQueueState: "paused",
    initialPauseReason: "user_stop",
    running: false,
    canSteer: false,
    steerDisabledReason: "队列已暂停，恢复运行后可插话",
  },
};

export const PausedByPreflightFailure: Story = {
  args: {
    initialItems: [
      { ...baseItems[0]!, lastPreflightError: preflightFailureError },
      baseItems[1]!,
    ],
    initialQueueState: "paused",
    initialPauseReason: "preflight_failed",
    running: false,
    canSteer: false,
    preflightError: preflightFailureError,
    steerDisabledReason: "队列因预检失败暂停，请先修正队首配置",
  },
};

export const EditingQueuedItem: Story = {
  args: {
    initialItems: baseItems,
    initialQueueState: "active",
    initialPauseReason: null,
    running: true,
    canSteer: true,
    initialEditingId: "q-2",
    initialPrompt: baseItems[1]!.prompt,
  },
};

export const LongQueueCollapsible: Story = {
  args: {
    initialItems: longQueueItems,
    initialQueueState: "active",
    initialPauseReason: null,
    running: true,
    canSteer: true,
  },
};
