# Workloom 统一对话展示方案（对标 T3 Code / Codeg / Orca / ChatGPT）

本方案系统解决当前 Workloom 对话页的五大痛点：**助手长回复误折叠成裸 Markdown、轮次内外无分界、底部输入区透底遮挡且上下文栏冗余、长对话缺少快速定位、40 万字超长讨论性能瓶颈**。

---

## 1. 空间骨架与底部输入区（零遮挡 + 去冗余）

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ 顶栏 (40px)：项目徽标 / 线程标题                         [收尾会话]      │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│   [左侧自然空位 Gutter]     ┌──── 居中阅读列 max-w-[760px] ────┐         │
│   · >=220px: 博客式 TOC     │  时间分隔 / 对话轮次 / 正文      │         │
│   · 48–219px: 横杠 Minimap  │  (独立 overflow-y-auto 滚动)     │         │
│     悬停弹「标题+3行摘要」  │                                  │         │
│   · <48px: 自动隐藏         │         [ ⌄ 滚动到底部 ]         │         │
│                             └──────────────────────────────────┘         │
├─────────────────────────────────────────────────────────────────────────┤
│ 常规 Flex 下栏 (shrink-0, bg-surface)：                                  │
│   · 活跃对话：纯输入卡片（不渲染冗余的项目 / 工作树 / 权限栏）            │
│   · 新建草稿：保留项目 / 工作树 / 权限选择器，首条发送后锁定              │
└─────────────────────────────────────────────────────────────────────────┘
```

- **毛玻璃浮层输入框（对齐 T3 `surface-glass`）**：不采用生硬的横线“一刀切”底栏，消息滚动区直达底部并留足 `pb-36`（`composerInset`）尾距；输入框以**半透明毛玻璃圆角卡片**（`bg-elevated/80 backdrop-blur-xl backdrop-saturate-150 shadow-composer`）悬浮于底部，正文向上滚动时柔和透出毛玻璃质感。
- **活跃对话移除底部冗余文字栏**：旧版之所以重叠，是因为毛玻璃卡片**下方**还挂了一行透明的「项目 / 工作树 / 权限」文字栏导致文字叠字。项目与分支已由顶栏面包屑与左侧线程行承接，权限沿用不可改——因此活跃会话直接移除该底栏（仅新建草稿态展示），彻底根治文字重叠同时保留毛玻璃美感。
- **回到底部胶囊**：滚动离开底部时，于毛玻璃输入框正上方居中浮出毛玻璃胶囊 `⌄ 滚动到底部`。

---

## 2. 左侧自然空位渐进目录（融合 T3 Minimap 与博客式 TOC）

不增加带厚重边框的“第三侧边栏”，而是利用主区域减去居中 `760px` 列后的**左侧自然空位** `sideGutter = (paneWidth - 760) / 2` 做三档自适应：

| `sideGutter` 宽度 | 呈现形态 | 交互行为 |
| --- | --- | --- |
| **`>= 220px`**（宽屏 / 侧栏收起） | **显式博客式 TOC 目录** | 自动常驻显示在左侧空位：序号 + 提问首句摘要 + 状态微点；支持点击直达、当前轮次高亮、手动收起为横杠。 |
| **`48px – 219px`**（中屏 / 双栏打开） | **T3 风格鱼眼波形横杠 Minimap** | 整条统一感应区监听 `pointerY`（非逐个按钮框选，鼠标点击无焦点框）；各横杠仅用 GPU `origin-left` + `transition-transform duration-150` 按与指针距离做 `scale-x` 波形自动变长（`1.0 → 0.667 → 0.417 → 0.333`）；**鼠标移入弹出随指针高度跟随的毛玻璃双层预览卡**（加粗提问标题 + 3 行回答摘要），点击直达对应轮次。 |
| **`< 48px`**（窄屏 / 分屏） | **自动隐藏** | 优先保障阅读列宽度，零重叠。 |

---

## 3. 对话内容四层分界与折叠铁律

### 3.1 折叠铁律（What Folds vs Never Folds）
- **永不折叠**：助手最终回答（任何字数均完整渲染 Markdown）、交付物卡片（变更文件汇总、待审批卡、结构化问答卡、HTML/Mermaid 预览）。
- **必须折叠**：
  1. **中间过程**：思考流、工具调用、以及最终回答之前的中间播报（如“我先从本地参考源码核对……”）。运行中默认展开，完成后统一折叠为单行摘要 `思考与执行了 1 分 12 秒 · 6 步过程 >`（对齐 ChatGPT 与 T3 `deriveTurnFolds`）。
  2. **超长用户输入**：实际渲染高度超过 `220px` 时，以 CSS `max-h-44 overflow-hidden` 裁剪并保留原有排版，底部提供 `展开全部输入 / 收起输入`。
  3. **超长代码块**：超过 12 行默认折起前 6 行，顶部保留语言标签与一键复制。

### 3.2 四层视觉分界
1. **层 1（时间与系统分隔）**：相邻两轮间隔 `> 15 分钟` 或跨自然日时，居中显示轻量时间（`12月2日周三 14:10`）；模型热切、上下文压缩、分支来源统一使用居中双线 Divider。
2. **层 2（用户消息与图片缩略图）**：右对齐轻量气泡（`max-w-[82%] bg-subtle rounded-xl`）。图片附件直接展示**圆角缩略图网格**（点击灯箱放大），不再用占满整宽的文件列表横条包小图；非图片文件保持紧凑文件卡。
3. **层 3（过程与最终回答分界）**：过程单行摘要位于用户气泡下方、最终回答上方，带极细底边线 `border-b border-hairline/70`；展开态带 `border-l border-hairline pl-3` 引导线。最终回答紧随其下，视觉干净无干扰。
4. **层 4（轮次收尾操作条与对话分支）**：每条助手最终回答底部挂载紧凑操作条：
   - 左侧：`复制`、`重试`、`...` 更多菜单（精确时间戳、`重试`、**`创建对话分支 >`**、`查看运行详情`）以及派生徽标（`已派生 N 个分支`）。
   - 右侧：低对比等宽元信息（模型名 · 总耗时）。
   - **状态诚实**：流式生成中或底层 Provider 不支持历史分叉时，「创建对话分支」显式禁用并给出原因文案。

---

## 4. 40 万字超长对话的原始设计路线（实际选型见第 7 节）

40 万字对话（≈ 800KB–1.2MB 纯文本、上百轮、数千 Markdown AST 节点）分 4 层治理：

1. **协议层（尾部窗口分页 + 轻量 Outline + 过程懒加载）**
   - 参考 Codeg `turn-window.ts`：首屏只拉尾部最近 20–30 轮（`runsOffset / totalRuns`），向上滚动按需分页。
   - 独立下发轻量 `outline`（仅 `runId + 提问前 50 字 + 回答前 90 字摘要 + 时间 + 步数`，40 万字对话仅数 KB），支撑左侧目录跨未加载页直达与悬停双层预览。
   - 参考 T3 `useDeferredWorkLoading`：历史已折叠轮次的详细工具输出与思考文本默认不进首屏内存，点击展开再按需拉取。
2. **列表层（虚拟滚动 + 滚动锚定）**
   - 引入虚拟列表（`virtua` 或 `@legendapp/list`），视口外轮次不挂载 DOM。
   - 参考 T3 `preserveReadingPosition` 与 Codeg `EscapeLockOnUserScroll`：展开过程或顶部加载旧页时锁定视觉锚点不跳屏；用户上滑即刻释放吸底锁。
3. **渲染层（Markdown 块级切分 + 冻结缓存）**
   - 参考 T3 `markdownStreamBlocks.ts`：按空行/代码块边界将长回答切分为独立 Block，已封口 Block 用 `memo` + `content-visibility: auto` 冻结，流式输出仅重解析末尾 1 个 Block。
   - 立即移除 `viewport-scroll-store.ts:55` 的全量 `JSON.stringify(snapshot.history)`。
4. **检索与长讨论协作（对照 T3 / Codeg / Orca 补齐）**
   - **线程内 `⌘F` 全文检索**：Host/SQLite FTS5 毫秒命中 40 万字原文，点击自动加载目标页并展开折叠过程定位高亮。
   - **划词引用回复**：选中长回答片段浮出「引用到输入框」直接追问。
   - **上下文压缩分割线**：自动压缩上下文时居中呈现可折叠说明条。
   - **被中断/重试旧尝试折叠**：重试或手动中断的旧尝试单独收起，不丢失现场也不干扰当前结论。
   - **一键导出**：长讨论支持导出结构化 Markdown/HTML 沉淀进知识库。


---

## 5. Dev 接线改造清单（Slice 1 + Slice 2 逐文件矩阵）

| 目标文件 | 改动类型 | 具体改造内容 |
| --- | --- | --- |
| `apps/desktop/src/features/thread/message-markdown.tsx` | 修改 | 删除 2400 字/24 行 `preview` 纯文本截断与助手折叠逻辑；用户消息改用 `CollapsibleUserBubble`（高度 `>216px` 裁剪）+ 图片缩略图网格。 |
| `apps/desktop/src/features/thread/code-block.tsx` | 修改 | `MessageOutput` 移除 `preview` / `expanded` 助手折叠按钮，保留 `CopyText` 与超 12 行 `CodeBlock` 折叠。 |
| `apps/desktop/src/features/thread/draft-hero-layout.tsx` | 修改 | 保留 T3 风格毛玻璃浮层输入卡（`bg-elevated/80 backdrop-blur-xl backdrop-saturate-150`）与 `pb-36` 滚区尾距；`⌄ 滚动到底部` 改为毛玻璃胶囊置于输入框正上方。 |
| `apps/desktop/src/features/thread/composer.tsx` | 修改 | 仅在新建草稿（Draft Hero）态渲染 `ComposerContextStrip`（项目 / Worktree / 权限）；活跃会话隐藏该底栏，彻底消除叠字。 |
| `apps/desktop/src/features/thread/conversation-stream.tsx` | 修改 | 引入时间间隔分隔（>15 分钟或跨天）；完成后将最终回复之前的中间播报、思考与工具合并入 `TurnProcessFold`；每轮最终回答下方挂载 `AssistantTurnFooter`（复制 / 重试 / `...` 菜单含运行详情与分支入口）。 |
| `apps/desktop/src/features/thread/Threads.tsx` | 修改 | 用 `ProgressiveOutlineRail` 替换旧 `TurnProgressRail`，通过 `ResizeObserver` 注入 `sideGutter`，并接入当前激活轮次与平滑跳转。 |
| `apps/desktop/src/features/thread/viewport-scroll-store.ts` | 修改 | 移除 `JSON.stringify(snapshot?.history)`，改为基于 `runs.length`、末条消息长度与流式版本号的轻量 revision。 |
| `apps/desktop/src/features/thread/turn-progress-rail.tsx` | 删除 | 被 `progressive-outline-rail.tsx` 与新毛玻璃 `ReturnToBottom` 完整替代，接线同切片清理。 |

---

## 6. UI 人工签字记录

- **签字版本**：`.worktrees/thread-stream-nav-branch`（v2 评审稿）
- **签字结论**：人工审阅 v2 双主题实拍截图后明确确认通过（2026-12-09）。
- **已验证 Story ID**：
  - `design-only-thread-stream-navigation--medium-gutter-minimap-preview`（T3 风格毛玻璃浮层输入框 + 左侧鱼眼波形横杠 Minimap + 悬停双层预览卡）
  - `design-only-thread-stream-navigation--wide-gutter-auto-blog-outline`（宽屏左侧自然空位自动显式博客式 TOC 目录）
  - `design-only-thread-stream-navigation--long-user-prompt-and-streaming`（超长用户输入裁剪 + 流式运行中态与分支诚实禁用）
  - `design-only-thread-stream-navigation--forked-thread-banner`（分支来源居中分割线）
  - `design-only-thread-stream-navigation--narrow-viewport`（`390px` 窄屏隐藏目录与零遮挡）

## 7. Slice 3 实际接线和验收边界

阅读区从尾部 24 轮开始，保留原生滚动容器。目录按 Host 的全轮摘要直达目标页。上一页与下一页各保留一轮共同的锚点；点击过程摘要再读该轮思考和工具输出。Markdown 使用同一套 GFM 渲染器，流式追加重算开放块，跨段引用定义保持整篇语义。

`⌘F / Ctrl+F` 打开线程检索。Enter / Shift+Enter 跳至下一处 / 上一处，Esc 关闭并还焦。命中折叠过程时打开外层及目标项。划词后可把选区作为 Markdown 引用追加到现有输入，不会发送。分支菜单只有可用适配器、已记录终态且工作区允许时才可执行；分割线标明原线程和轮次，点击回到来源。徽标来自 Host 已登记的派生事件。

[调研与隔离实页样本](s3-research.md)列出验证过的原生前缀和页面交互。这里没有为正文建 FTS5 索引，也未实现连续无限滚动、导出或上下文压缩事件；这些设计方向不计入本次结果。

在 1440 × 900 的中文实页中，上滚 12 px 后即可看到「回到底部」；展开过程前后，触发器的纵坐标同为 95 px。选中「第 1 轮观察」后，输入框得到 `> 第 1 轮观察`。从子线程顶部点击来源，可定位父线程第 1 轮及派生徽标。
