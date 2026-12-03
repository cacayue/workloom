import type { Meta, StoryObj } from "@storybook/react-vite";
import { AnimatePresence } from "motion/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { MotionChip } from "@/components/ui/motion";
import type {
  ComposerFileCandidate,
  ComposerFileSearchState,
  ComposerSkillCandidate,
  ComposerSlashCommand,
} from "./composer-trigger";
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
  {
    path: "apps/desktop/src/features/thread/components/attachments/very-long-nested-composer-preview-strip-controller.tsx",
  },
  {
    path: "packages/provider-core/src/session/runtime-instructions/antigravity-skills-manifest-loader.ts",
  },
];

function ComposerHarness({
  initialText = "",
  projectName = "Workloom",
  initialFileState,
  showDemoTrays = false,
  retryRecovers = false,
}: {
  initialText?: string;
  projectName?: string | undefined;
  initialFileState: ComposerFileSearchState;
  showDemoTrays?: boolean;
  retryRecovers?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [fileState, setFileState] = useState<ComposerFileSearchState>(initialFileState);
  const [showQueue, setShowQueue] = useState(showDemoTrays);
  const [chips, setChips] = useState<string[]>(showDemoTrays ? ["screenshot-1.png", "pasted-log.txt (48 KB)"] : []);
  const [lastEvent, setLastEvent] = useState<string>("输入 @ 引用文件，行首输入 / 执行命令");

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

  return (
    <main className="mx-auto max-w-[820px] space-y-4 p-4 text-primary">
      <h1 className="text-[15px]/6 font-semibold">Tiptap 受限纯文本对话框原型</h1>

      {showDemoTrays && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="xs" variant="outline" onClick={() => setShowQueue(v => !v)}>
            {showQueue ? "隐藏队列条" : "展开队列条"}
          </Button>
          <Button
            size="xs"
            variant="outline"
            onClick={() => setChips(list => [...list, `clip-${list.length + 1}.png`])}
          >
            模拟添加附件芯片
          </Button>
        </div>
      )}

      <output className="block text-[12px] text-secondary">
        {lastEvent}
      </output>

      <TiptapComposer
        initialText={initialText}
        projectName={projectName}
        fileState={resolvedFileState}
        skills={SAMPLE_SKILLS}
        onQueryFiles={setQuery}
        onRetryFiles={retryRecovers ? handleRetry : undefined}
        onSlashCommand={handleCommand}
        onSelectSkill={skill => setLastEvent(`已插入 Skill 胶囊：/${skill.name}（${skill.scope === "project" ? "项目" : "全局"}）`)}
        onSubmit={text => setLastEvent(`已提交序列化纯文本：${text}`)}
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
              <AnimatePresence initial={false}>
                {chips.map(chip => (
                  <MotionChip
                    key={chip}
                    className="inline-flex items-center gap-1 rounded border border-hairline bg-subtle px-2 py-0.5 font-mono-code text-[11px] text-primary"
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
                  </MotionChip>
                ))}
              </AnimatePresence>
            </div>
          ) : undefined
        }
        footerRight={
          <span className="rounded-full border border-hairline bg-elevated px-2.5 py-1 font-mono-code text-[11px] text-secondary">
            codex · Medium
          </span>
        }
      />
    </main>
  );
}

const meta = {
  title: "Features/Thread/TiptapComposer",
  component: ComposerHarness,
} satisfies Meta<typeof ComposerHarness>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    showDemoTrays: true,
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
    projectName: undefined,
    initialText: "查看 @",
    initialFileState: { status: "unbound" },
  },
};

export const LongPathsAndNarrow: Story = {
  args: {
    initialText: "核对 @",
    initialFileState: { status: "ready", items: LONG_FILES },
  },
  globals: {
    viewport: { value: "narrow", isRotated: false },
  },
};
