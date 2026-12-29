import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  ConversationErgonomicsPreview,
  type PreviewTurn,
} from "./conversation-ergonomics-preview";

const LONG_MARKDOWN_ANSWER = `**T3 的「主工作区」，从线程实际读写文件的角度看，就是当前环境里，这个项目检出所用的默认目录。**“主”指默认使用的那份文件，不是指 Git 的 \`main\` 分支，也不是说整个项目在所有机器上只有一个目录。

### 怎么读你截的这张图

\`设置应用于 MyAgent, 位于 所有环境\` 回答的是：**这次改名、换图标或置顶，设置对谁生效？** 它不是在选择下一个 Agent 去哪里改代码。T3 把这两件事分开了：

1. **项目级元数据**（名称、图标、置顶）：跨环境同步生效。
2. **线程级执行目录**（主工作区 vs 独立 Worktree）：每个线程在创建时决定落盘目录。

### 三方产品对比

| 产品 | 用户从哪里进入工作 | 第二个任务如何隔离 |
| --- | --- | --- |
| **T3** | 从项目 → 线程进入。项目负责归组，线程可使用默认目录或指定工作树。 | 给任务指定独立 Worktree |
| **Orca** | 把工作树本身当作任务空间。原检出可作为主工作树，任务工作树关联 Issue/PR。 | 从仓库拆出独立工作树 |
| **Codeg** | 工作台管理的是打开的文件夹。文件夹可分组，各自记录 Git HEAD。 | 通过新建工作树分支隔离 |

最容易记住的区别是：**T3 问“这个线程在哪儿跑”，Orca 问“这个任务用哪棵工作树”，Codeg 问“当前打开的是哪个文件夹”。**`;

const BASE_TURNS: readonly PreviewTurn[] = [
  {
    runId: "run-01",
    index: 1,
    timeDivider: "12月9日周三 13:02",
    timestampLabel: "12月9日 13:03",
    userText: "当前 T3 的工作区是如何设计的？什么是主工作区？和 Codeg、Orca 有什么区别？",
    userImages: [{ id: "img-1", label: "workspace-settings.png" }],
    status: "completed",
    durationLabel: "1 分 12 秒",
    modelLabel: "GPT-6.2-Astra",
    runMeta: {
      instanceId: "codex-local",
      branch: "milestone/m1.5",
      checkoutRoot: "/home/cacayue/Workspaces/MyAgent",
    },
    processSteps: [
      {
        id: "p1",
        kind: "narration",
        summary: "我先从本地参考源码核对三个产品怎样把项目、会话和实际目录连起来，再解释「所有环境」与「主工作区」的区别。",
      },
      { id: "p2", kind: "read", summary: "读取 Reference/agent-runtimes/t3code/ProjectSettingsPanel.tsx" },
      { id: "p3", kind: "read", summary: "读取 Reference/agent-runtimes/orca/worktree-provisioned-root-params.ts" },
      { id: "p4", kind: "read", summary: "读取 Reference/agent-runtimes/codeg/app-workspace-store.ts" },
      { id: "p5", kind: "thinking", summary: "整理三方项目归属与物理检出隔离模型的对照关系" },
      { id: "p6", kind: "command", summary: "校验本地参考文件路径与引用锚点", detail: "rg -n \"mainWorkspace|worktree\" Reference/agent-runtimes/" },
    ],
    assistantMarkdown: LONG_MARKDOWN_ANSWER,
    answerSnippet: "T3 的「主工作区」，从线程实际读写文件的角度看，就是当前环境里这个项目检出所用的默认目录；并对照了 T3、Orca 与 Codeg 的隔离模型。",
    forkSupported: true,
    branchCount: 1,
  },
  {
    runId: "run-02",
    index: 2,
    timeDivider: "12月9日周三 13:24",
    timestampLabel: "12月9日 13:25",
    userText: "这个是 ChatGPT 的效果，是否应该还在左侧空位渲染目录，提供横杠或者博客式导航？",
    status: "completed",
    durationLabel: "24 秒",
    modelLabel: "GPT-6.2-Astra",
    runMeta: {
      instanceId: "codex-local",
      branch: "milestone/m1.5",
      checkoutRoot: "/home/cacayue/Workspaces/MyAgent",
    },
    processSteps: [
      { id: "p2-1", kind: "read", summary: "核对 T3 TimelineMinimap 与 Codeg useConversationOutline" },
      { id: "p2-2", kind: "thinking", summary: "按左侧自然空位宽度做三档自适应（>=216px 博客目录，48-215px 横杠+悬停预览，<48px 紧凑横杠）" },
    ],
    assistantMarkdown: `利用居中 \`760px\` 正文列左侧的自然空位做三档自适应：

- **宽屏（左侧空位 ≥ 216px）**：直接常驻显示博客式目录，零挤压正文。
- **中屏（48–215px）**：显示 T3 风格极简横杠，悬停弹出「加粗提问标题 + 3 行回答摘要」预览卡。
- **窄屏（< 48px）**：显示紧贴左缘的紧凑横杠，仍可定位对话轮次。`,
    answerSnippet: "利用居中 760px 正文列左侧的自然空位做三档自适应：宽屏显式博客目录，中屏横杠 + 悬停双层预览卡，窄屏显示紧凑横杠。",
    forkSupported: true,
  },
];

const LONG_USER_PROMPT = `下面是完整的报错堆栈与复现步骤，请帮我定位为什么底部输入区会和正文重叠，以及如何重构布局：

1. 在 1440x900 窗口下打开一条包含 3000 字表格的长回复。
2. 点击「展开」按钮后，向上滚动查看前文。
3. 此时底部输入区（ConversationPane 的 absolute 浮层）没有任何背景遮罩。
4. 导致底栏的「MyAgent / 项目主目录 / 权限·完全访问」直接叠在正文文字上面。
5. 同时「回到底部」按钮直接盖住了输入框上方两行正文。

期望结果：
- 助手正常回答不再默认折叠，也不再退化成纯文本预览。
- 超长用户消息才按高度裁剪，保留排版。
- 活跃会话移除冗余的底部上下文栏，输入区回到常规 Flex 流，彻底杜绝透底重叠。`;

const MANY_TURNS: readonly PreviewTurn[] = Array.from({ length: 10 }, (_, idx) => {
  const prompts = [
    "梳理当前对话流折叠策略与纯文本降级根因",
    "对比 T3 Code 与 Codeg 的轮次分界方案",
    "活跃对话移除冗余底栏并修复透底遮挡",
    "左侧自然空位如何自适应横杠与博客式目录？",
    "消息底部操作条与创建对话分支（Fork）怎么设计？",
    "超长用户消息按渲染高度裁剪的阈值定多少合适？",
    "40 万字超长对话的窗口分页与虚拟滚动架构",
    "Markdown 块级切分与流式冻结缓存方案",
    "线程内 ⌘F 全文检索与划词引用回复规划",
    "整理最终实施计划与 Storybook 签字清单",
  ];
  const prompt = prompts[idx]!;
  return {
    runId: `run-${String(idx + 1).padStart(2, "0")}`,
    index: idx + 1,
    ...(idx === 0 ? { timeDivider: "12月9日周三 10:00" } : idx === 5 ? { timeDivider: "12月9日周三 13:15" } : {}),
    timestampLabel: `12月9日 ${10 + Math.floor(idx / 2)}:${String((idx % 2) * 25 + 10).padStart(2, "0")}`,
    userText: prompt,
    status: "completed",
    durationLabel: `${18 + idx * 7} 秒`,
    modelLabel: "GPT-6.2-Astra",
    runMeta: {
      instanceId: "codex-local",
      branch: "milestone/m1.5",
      checkoutRoot: "/home/cacayue/Workspaces/MyAgent",
    },
    processSteps: [
      { id: `step-${idx}-1`, kind: "read", summary: `核对第 ${idx + 1} 轮相关源码与设计规范` },
    ],
    assistantMarkdown: `第 **${idx + 1}** 轮结论：完整呈现 Markdown 回答内容，保持轮次间 \`pt-7\` 清晰留白与底部收尾操作条，支持通过左侧自然空位目录瞬间定位。`,
    answerSnippet: `第 ${idx + 1} 轮结论：完整呈现 Markdown 回答内容，保持轮次间清晰留白与底部收尾操作条，支持通过左侧目录快速定位。`,
    forkSupported: true,
  };
});

const meta: Meta<typeof ConversationErgonomicsPreview> = {
  title: "Design-Only/Thread Stream & Navigation",
  component: ConversationErgonomicsPreview,
  parameters: {
    layout: "padded",
  },
};

export default meta;
type Story = StoryObj<typeof ConversationErgonomicsPreview>;

export const MediumGutterMinimapPreview: Story = {
  args: {
    projectName: "MyAgent",
    threadTitle: "T3 风格毛玻璃浮层输入框 + 左侧鱼眼波形横杠 Minimap",
    turns: [...BASE_TURNS, ...MANY_TURNS.slice(2, 7)],
    outlineMode: "bar",
    initialActiveRunId: "run-01",
    initialHoverIndex: 2,
  },
};

export const WideGutterAutoBlogOutline: Story = {
  args: {
    projectName: "MyAgent",
    threadTitle: "宽屏左侧自然空位自动显式博客式 TOC 目录（10 轮）",
    turns: MANY_TURNS,
    outlineMode: "blog",
    initialActiveRunId: "run-04",
  },
};

export const LongUserPromptAndStreaming: Story = {
  args: {
    projectName: "MyAgent",
    threadTitle: "超长用户输入裁剪与流式运行中态",
    turns: [
      BASE_TURNS[0]!,
      {
        runId: "run-streaming",
        index: 2,
        timeDivider: "12月9日周三 13:40",
        timestampLabel: "12月9日 13:40",
        userText: LONG_USER_PROMPT,
        status: "running",
        durationLabel: "19 秒",
        modelLabel: "GPT-6.2-Astra",
        runMeta: {
          instanceId: "codex-local",
          branch: "feat/issue-251-thread-stream-nav-branch",
          checkoutRoot: "/home/cacayue/Workspaces/MyAgent/.worktrees/thread-stream-nav-branch",
        },
        processSteps: [
          { id: "s1", kind: "thinking", summary: "分析 ConversationPane 的绝对定位层叠上下文" },
          { id: "s2", kind: "read", summary: "读取 apps/desktop/src/features/thread/conversation/ConversationPane.tsx" },
        ],
        assistantMarkdown: "正在整理修改方案：首先将对话态输入区从 `absolute` 改为常规 Flex 下栏，并移除活跃会话下方的冗余上下文栏……",
        answerSnippet: "正在整理修改方案：首先将对话态输入区从 absolute 改为常规 Flex 下栏，并移除活跃会话下方的冗余上下文栏。",
        forkSupported: true,
      },
    ],
    outlineMode: "bar",
    initialActiveRunId: "run-streaming",
  },
};

export const ForkedThreadBanner: Story = {
  args: {
    projectName: "MyAgent",
    threadTitle: "分支实验：对比虚拟列表 virtua vs LegendList",
    branchOrigin: {
      sourceTitle: "当前 T3 的工作区如何设计的？什么是主工作区？",
      sourceTurnIndex: 2,
    },
    turns: BASE_TURNS.slice(1),
    outlineMode: "auto",
  },
};

export const NarrowViewport: Story = {
  args: {
    projectName: "MyAgent",
    threadTitle: "窄屏紧凑目录与底栏零遮挡验证",
    turns: BASE_TURNS,
    outlineMode: "auto",
  },
  decorators: [
    Story => (
      <div className="mx-auto w-[390px]">
        <Story />
      </div>
    ),
  ],
};

const readingPrompts = [
  "这个效果怎么优化", "这个也有问题", "继续分析", "目录收起后放在哪里？",
  "提供新的样式查看", "窄屏时不要挡住正文", "长对话如何快速找到之前讨论过的设计方案？",
  "保留当前阅读位置", "对比浅色和深色主题", "整理最终方案",
];
const readingArgs = {
  projectName: "MyAgent",
  threadTitle: "主工作区 · 对话阅读与导航",
  turns: MANY_TURNS.map((turn, index) => ({
    ...turn,
    userText: readingPrompts[index] ?? turn.userText,
    status: index === 9 ? "running" as const : turn.status,
  })),
  initialActiveRunId: "run-01",
};

export const ReadingOutlineOpen: Story = { args: { ...readingArgs, readingOutline: "open" } };
export const ReadingOutlineClosed: Story = { args: { ...readingArgs, readingOutline: "closed" } };
export const ReadingOutlineSingle: Story = {
  args: { ...readingArgs, turns: readingArgs.turns.slice(0, 1), readingOutline: "closed" },
};
export const ReadingOutlineOriginal: Story = { args: readingArgs };
