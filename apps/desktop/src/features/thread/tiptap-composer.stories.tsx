import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Project, RuntimeMode, WorktreeSlotView } from "@workloom/contracts";
import { RUNTIME_MODES, projectsContract, allowedRuntimeModes, type ModelSelection } from "@workloom/contracts";
import { provider } from "@/stories/workbench/story-data";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ComposerContextStrip, ContextRow } from "./composer-context-strip";
import { ModelPicker } from "./composer";
import { composerAction, STOP_COOLDOWN_MS, useRunClickGuard } from "./composer-action";
import { ComposerActionButton, RunningDraftStop } from "./composer-action-preview";
import { ComposerPrimaryAction, type ComposerPrimaryActionMode } from "./composer-primary-action";
import type {
  ComposerFileCandidate,
  ComposerFileSearchState,
  ComposerSkillCandidate,
  ComposerSlashCommand,
} from "./composer-trigger";
import { ConversationPane } from "@/features/thread/conversation/ConversationPane";
import { TiptapComposer } from "./tiptap-composer";

const SAMPLE_SKILLS: readonly ComposerSkillCandidate[] = [
  { name: "workloom-guide", description: "Workloom 技能自动导引总入口", scope: "project", path: ".agents/skills/workloom-guide/SKILL.md" },
  { name: "workloom-ui-design", description: "生成可人工签字的同构 TSX 与页面 Story", scope: "project", path: ".agents/skills/workloom/workloom-ui-design/SKILL.md" },
  { name: "to-spec", description: "收敛需求细节、边界与验收条件", scope: "project", path: ".agents/skills/thinking-and-planning/to-spec/SKILL.md" },
  { name: "code-review", description: "按风险与变更面进行代码审查", scope: "user", path: "~/.agents/skills/code-review/SKILL.md" },
];

const SAMPLE_FILES: readonly ComposerFileCandidate[] = [
  { path: "apps/desktop/src/features/thread/composer.tsx" },
  { path: "apps/desktop/src/features/thread/tiptap-composer.tsx" },
  { path: "apps/desktop/src/components/ui/motion.tsx" },
  { path: "packages/contracts/src/runtime/thread-input.ts" },
  { path: "docs/decisions/0011-conversation-timeline-hot-switch-and-attachments.md" },
];

const LONG_FILES: readonly ComposerFileCandidate[] = [
  { path: "apps/desktop/src/features/thread/components/attachments/very-long-nested-composer-preview-strip-controller.tsx" },
  { path: "packages/provider-core/src/session/runtime-instructions/antigravity-skills-manifest-loader.ts" },
];

const SAMPLE_PROJECTS: readonly Project[] = [
  { id: "workloom", name: "Workloom", status: "active", workspaceRoot: "/workspace/workloom", repositoryIdentity: "/workspace/workloom/.git" },
  { id: "cafe", name: "66Cafe", status: "active", workspaceRoot: "/workspace/cafe", repositoryIdentity: "/workspace/cafe/.git" },
];

const SAMPLE_SLOTS: readonly WorktreeSlotView[] = [
  {
    id: "wt-1",
    projectId: "workloom",
    checkoutPath: "/workspace/workloom-wt1",
    readonly: false,
    git: { branch: "feat/issue-248-composer-t3-polish", head: null, locked: false, prunable: false },
  },
  {
    id: "wt-audit",
    projectId: "workloom",
    checkoutPath: "/workspace/workloom-audit",
    readonly: true,
    git: { branch: "review/tokens", head: null, locked: false, prunable: false },
  },
  {
    id: "wt-stale",
    projectId: "workloom",
    checkoutPath: "/workspace/workloom-stale",
    readonly: false,
    git: { branch: "fix/expired-slot", head: null, locked: false, prunable: true },
  },
];

function ComposerHarness({
  policy,
  initialText = "",
  projectName = "Workloom",
  initialFileState,
  showDemoTrays = false,
  retryRecovers = false,
  layout = "standalone",
  runningMode,
  reviewActions = false,
}: {
  policy?: "default" | "readonly" | "empty" | "previous";
  initialText?: string;
  projectName?: string | undefined;
  initialFileState: ComposerFileSearchState;
  showDemoTrays?: boolean;
  retryRecovers?: boolean;
  layout?: "standalone" | "hero" | "docked";
  reviewActions?: boolean;
  runningMode?: ComposerPrimaryActionMode;
}) {
  const [text, setText] = useState(initialText);
  const [query, setQuery] = useState("");
  const [fileState, setFileState] = useState<ComposerFileSearchState>(initialFileState);
  const [showQueue, setShowQueue] = useState(showDemoTrays);
  const [chips, setChips] = useState<string[]>(showDemoTrays ? ["screenshot-1.png", "pasted-log.txt (48 KB)"] : []);
  const [lastEvent, setLastEvent] = useState<string>("输入 @ 引用文件，行首输入 / 执行命令");
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    projectName ? (SAMPLE_PROJECTS.find(item => item.name === projectName)?.id ?? SAMPLE_PROJECTS[0]!.id) : null,
  );
  const [mainBranch, setMainBranch] = useState("main");
  const [baseBranch, setBaseBranch] = useState<string | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(policy === "readonly" ? "wt-audit" : policy ? null : "wt-1");
  const [mode, setMode] = useState<RuntimeMode>(policy ? "full-access" : "auto");

  const activeProject = SAMPLE_PROJECTS.find(item => item.id === selectedProjectId);

  const slots = SAMPLE_SLOTS.filter(slot => slot.projectId === selectedProjectId);
  const Strip = policy ? ContextRow : ComposerContextStrip;
  const supported = policy === "empty" ? [] : policy ? RUNTIME_MODES : provider.supportedRuntimeModes ?? [];
  const readOnly = slots.find(slot => slot.id === selectedSlotId)?.readonly;
  const [modelOpen, setModelOpen] = useState(false);
  const [preference, changePreference] = useState<"steer" | "queue">("steer");
  const [selection, setSelection] = useState<ModelSelection>({ instanceId: provider.instanceId, model: provider.models[0]!.slug });
  function selectProject(id: string | null) {
    setSelectedProjectId(id);
    setSelectedSlotId(null);
  }

  const resolvedFileState: ComposerFileSearchState =
    fileState.status === "ready"
      ? (() => {
          const normalized = query.trim().toLowerCase();
          const matched = normalized
            ? fileState.items.filter(item => item.path.toLowerCase().includes(normalized))
            : fileState.items;
          return matched.length > 0 ? { status: "ready", items: matched } : { status: "empty" };
        })()
      : fileState;

  const handleCommand = (command: ComposerSlashCommand) => {
    setLastEvent(
      command.routing === "local"
        ? `已执行本地命令 ${command.name}（不发往 Provider）`
        : `已准备透传命令 ${command.name}（运行中自动入队）`,
    );
  };

  const handleRetry = () => {
    if (!retryRecovers) return;
    setFileState({ status: "ready", items: SAMPLE_FILES });
    setLastEvent("文件检索重试成功，已恢复候选列表");
  };

  const [phase, setPhase] = useState<"running" | "stopping" | "cooldown" | "idle">("running");
  const [alternate, setAlternate] = useState(false);
  const guard = useRunClickGuard();
  useEffect(() => {
    if (!reviewActions) return;
    const key = (event: KeyboardEvent) => setAlternate(event.ctrlKey || event.metaKey);
    const reset = () => setAlternate(false);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("blur", reset);
    };
  }, [reviewActions]);
  useEffect(() => {
    if (phase !== "stopping" && phase !== "cooldown") return;
    const timer = window.setTimeout(() => setPhase(phase === "stopping" ? "cooldown" : "idle"), STOP_COOLDOWN_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);
  const action = composerAction({
    runState: phase === "running" ? "running" : undefined, stopping: phase === "stopping",
    cooldown: phase === "cooldown", blocked: false, editing: false, prompt: text,
    steerCompatible: true, preference, pausedQueue: false, interrupted: false, settled: false,
  }, alternate);
  const stop = () => setPhase("stopping");
  const composerNode = (
    <div onClickCapture={reviewActions ? guard : undefined}>
      {reviewActions && phase === "running" && action.mode !== "stop" && (
        <div className="mb-2 flex items-center gap-2 text-xs text-secondary">
          正在运行
          <RunningDraftStop control={{ mode: "stop", target: "current", invoke: stop }} />
        </div>
      )}
      <TiptapComposer
        compact={reviewActions}
        {...(showDemoTrays && { onAddAttachment: () => setChips(list => [...list, `clip-${list.length + 1}.png`]) })}
        value={text}
        initialText={initialText}
        projectName={activeProject?.name}
        fileState={resolvedFileState}
        skills={SAMPLE_SKILLS}
        promptHistory={["核对 tokens.css 的暗色对比度", "整理 Issue #248 变更清单"]}
        onChange={setText}
        onQueryFiles={setQuery}
        onRetryFiles={retryRecovers ? handleRetry : undefined}
        onSlashCommand={handleCommand}
        onSelectSkill={skill => setLastEvent(`已插入 Skill 胶囊：/${skill.name}（${skill.scope === "project" ? "项目" : "全局"}）`)}
        onSubmit={({ prompt }) => {
          if (reviewActions) {
            if (!prompt.trim() || phase === "stopping" || phase === "cooldown") return;
            setPhase("running");
          }
          setLastEvent(`已提交序列化纯文本：${prompt}`);
          setText("");
        }}
        queueTray={
          showQueue ? (
            <div className="mb-2 flex items-center justify-between rounded-lg border border-hairline bg-subtle px-3 py-1.5 text-[12px] text-secondary">
              <span className="truncate">队列中 · 1 条待发消息：核对附件清理 TTL 边界</span>
              <Button size="xs" variant="ghost" onClick={() => setShowQueue(false)}>
                收起
              </Button>
            </div>
          ) : undefined
        }
        attachmentTray={
          chips.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {chips.map(chip => (
                <span
                  key={chip}
                  className="motion-pop inline-flex items-center gap-1 rounded border border-hairline bg-subtle px-2 py-0.5 font-mono-code text-[11px] text-primary"
                >
                  <span>{chip}</span>
                  <button
                    type="button"
                    aria-label={`移除 ${chip}`}
                    onClick={() => setChips(list => list.filter(item => item !== chip))}
                    className="inline-grid size-4 place-items-center rounded text-muted hover:text-primary"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : undefined
        }
        footerRight={
          <ModelPicker capabilities={{ preference, changePreference, restore: value => value }} open={modelOpen} setOpen={setModelOpen} providers={[provider]} selection={selection}
            onChange={setSelection} disabled={false} loading={false} />
        }
        primaryAction={
          reviewActions ? submit => (
            <ComposerActionButton {...action} type="button"
              controlTarget={action.mode === "stop" ? "current" : undefined}
              onAction={action.mode === "stop" ? stop : submit} />
          ) : runningMode ? (
            <ComposerPrimaryAction mode={runningMode} canSteer type="button" onAction={() => setLastEvent(`trigger:${runningMode}`)} />
          ) : undefined
        }
      />
      {layout !== "standalone" && (
        <Strip
          {...(policy && { baseline: "full-access" as const, projectDefault: !!activeProject, previousMode: policy === "previous" ? "read-only" as const : undefined })}
          project={activeProject}
          projects={policy ? projectsContract.list["~orpc"].outputSchema!.parse(SAMPLE_PROJECTS) : SAMPLE_PROJECTS}
          projectsRead
          selectedProjectId={selectedProjectId}
          slots={slots}
          branchControl={{ projectGit: { isGit: !!activeProject?.repositoryIdentity, branch: mainBranch, head: null, dirty: false },
            branches: [{ name: mainBranch, isCurrent: true, occupiedSlotId: null }], isolateInWorktree: baseBranch !== null, isolateBaseBranch: baseBranch,
            onSetIsolate: (value, base) => setBaseBranch(value ? base ?? mainBranch : null), onSelectBranch: setMainBranch, onCreateBranch: setMainBranch }}
          slotsLoading={false}
          selectedSlotId={selectedSlotId}
          contextDisabled={false}
          sending={false}
          mode={readOnly ? "read-only" : mode}
          supported={supported}
          allowed={allowedRuntimeModes(supported, readOnly ? "read-only" : undefined)}
          onProject={selectProject}
          onSlot={setSelectedSlotId}
          onMode={setMode}
        />
      )}
    </div>
  );

  if (layout !== "standalone") {
    return (
      <TooltipProvider>
        <div className="flex h-dvh flex-col bg-canvas text-primary">
          <ConversationPane
            active={layout === "hero"}
            projectName={activeProject?.name}
            fallbackProject={SAMPLE_PROJECTS[0]}
            onSelectProject={selectProject}
            conversation={
              <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-6 sm:px-6">
                <div className="mx-auto max-w-[760px] space-y-4">
                  <div className="ml-auto max-w-[80%] rounded-xl bg-subtle px-3.5 py-2 text-[13.5px]/relaxed text-primary">
                    帮我检查 Unified Composer 在暗色与浅色主题下的圆角与阴影对比。
                  </div>
                  <div className="text-[13.5px]/relaxed text-primary">
                    已完成外壳与底栏去噪：使用 16px 圆角、亮色轻阴影，并将工作目录与权限收敛至下方单行透明条。
                  </div>
                </div>
              </div>
            }
            composer={composerNode}
          />
        </div>
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider>
      <main className="mx-auto max-w-[820px] space-y-4 p-4 text-primary">
        <h1 className="text-[15px]/6 font-semibold">Tiptap 受限纯文本对话框原型</h1>

        {showDemoTrays && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs" variant="outline" onClick={() => setShowQueue(v => !v)}>
              {showQueue ? "隐藏队列条" : "展开队列条"}
            </Button>
          </div>
        )}

        <output className="block text-[12px] text-secondary">{lastEvent}</output>

        {composerNode}
      </main>
    </TooltipProvider>
  );
}

const meta = {
  title: "Features/Thread/TiptapComposer",
  component: ComposerHarness,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ComposerHarness>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    showDemoTrays: true,
    initialFileState: { status: "ready", items: SAMPLE_FILES },
  },
};

export const DraftHeroCentered: Story = {
  args: {
    layout: "hero",
    projectName: "Workloom",
    initialFileState: { status: "ready", items: SAMPLE_FILES },
  },
};


export const DraftHeroGeneral: Story = {
  args: {
    layout: "hero",
    projectName: "",
    initialFileState: { status: "unbound" },
  },
};

export const ExistingThreadDocked: Story = {
  args: {
    layout: "docked",
    projectName: "Workloom",
    initialFileState: { status: "ready", items: SAMPLE_FILES },
  },
};

export const MultilineHeroInput: Story = {
  args: {
    layout: "hero",
    projectName: "Workloom",
    initialText: "第一行：对齐 T3 质感重构外壳\n第二行：去掉原生 select\n第三行：模型触发器保持无边框透明\n第四行：多行输入只向下延展不跳动",
    initialFileState: { status: "ready", items: SAMPLE_FILES },
  },
};

export const RunningSteerMode: Story = {
  args: {
    layout: "docked",
    projectName: "Workloom",
    initialText: "补充一条运行中中途插话指令",
    runningMode: "steer",
    initialFileState: { status: "ready", items: SAMPLE_FILES },
  },
};

export const FileMenuOpen: Story = {
  args: {
    initialText: "请先查看 @com",
    initialFileState: { status: "ready", items: SAMPLE_FILES },
  },
};

export const CommandMenuOpen: Story = {
  args: {
    initialText: "/",
    initialFileState: { status: "ready", items: SAMPLE_FILES },
  },
};

export const FilesLoading: Story = {
  args: {
    initialText: "检查 @",
    initialFileState: { status: "loading" },
  },
};

export const FilesEmpty: Story = {
  args: {
    initialText: "查找 @nonexistent",
    initialFileState: { status: "empty" },
  },
};

export const FilesErrorRetry: Story = {
  args: {
    initialText: "查找 @",
    retryRecovers: true,
    initialFileState: { status: "error", message: "无法读取当前 Worktree 文件索引" },
  },
};

export const UnboundProject: Story = {
  args: {
    projectName: "",
    initialText: "查看 @",
    initialFileState: { status: "unbound" },
  },
};

export const LongPathsAndNarrow: Story = {
  args: {
    layout: "hero",
    initialText: "核对 @",
    initialFileState: { status: "ready", items: LONG_FILES },
  },
  globals: {
    viewport: { value: "narrow", isRotated: false },
  },
};

export const PermissionMenu: Story = { args: { ...DraftHeroCentered.args, policy: "default" } };
export const PermissionReadOnly: Story = { args: { ...PermissionMenu.args, policy: "readonly" } };
export const PermissionEmpty: Story = { args: { ...PermissionMenu.args, policy: "empty" } };
export const PermissionPrevious: Story = { args: { ...PermissionMenu.args, policy: "previous" } };

export const RunActions: Story = {
  args: {
    layout: "docked",
    reviewActions: true,
    initialFileState: { status: "ready", items: SAMPLE_FILES },
  },
};
