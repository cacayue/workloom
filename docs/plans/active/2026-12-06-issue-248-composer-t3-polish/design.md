# 设计方案：对齐 T3 质感重构 Unified Composer 外壳、底栏与新建会话居中布局（#248）

## 1. 目标与不变量

### 1.1 历史漂移溯源
对照本仓历史计划与现行桌面端实现，当前对话框观感落后于 T3 Code 的核心原因并非编辑器内核，而是连续迭代中积累的布局与控件漂移：
- **内核选型本身正确**：`#218` 已将 `<textarea>` 替换为 Tiptap v3 受限纯文本 + 原子胶囊（与 `codeg`、`orca` 路线一致）。
- **`#237` 造成的表单化漂移**：[DESIGN.md](../../../../ui-design/DESIGN.md) 原本规划无外框单行底栏；`#237` 收缩为“UI 只读切换 Worktree”后，实装成了独立 `<section>` + 原生 `<select>` + 常驻提示段（`worktree-panel.tsx:11-24`），直接破坏卡片整体感。
- **`#206` 造成的底栏噪声**：`followUpBehavior` 缺独立设置入口，被直接塞成底栏右侧常驻「默认：中途插话」按钮（`composer.tsx:251`）。
- **新建会话未规划垂直居中**：`Threads.tsx` 始终固定为上方滚动空态 + 底部 `shrink-0` 贴底 Composer，造成首屏大片空白断层。
- **外壳比例偏扁**：`p-2.5` + `min-h-7` + 无阴影导致卡片缺乏呼吸感与悬浮层次。

### 1.2 必须保持的不变量
1. **底层编辑器与草稿模型不变**：保持 Tiptap v3 受限纯文本 + `ComposerChip`（`@` 文件、`/` 命令、粘贴附件），`draft-store.ts` 继续以纯字符串 `prompt` 为事实源，不引入富文本 Markdown 双向同步。
2. **协议与权限语义不变**：不修改 Host API、不改动 Worktree 只读切换边界、不绕过失效/只读槽位拦截与运行时权限交集校验。
3. **6 态单主按钮与防误触不变**：保留 `#206` 的右下角单按钮位 6 态状态机、500ms 停止落地防误触与 `Cmd/Ctrl` 实时反转队列/插话行为。
4. **主题与无障碍不变**：亮/暗双主题均满足可读对比度，全部控件保持 Base UI 键盘可达与 `aria-label` 语义，遵循 `DESIGN.md` 零过冲动效与无蓝紫 AI 渐变红线。

---

## 2. 参考项目横向取舍矩阵（T3 / codeg / orca）

| 能力维度 | T3 Code | codeg | orca | Workloom #248 取舍 |
| --- | --- | --- | --- | --- |
| **编辑器内核** | Tiptap + 2,600 行 Typora 双向 Markdown 富文本 | Tiptap v3 受限纯文本 + 6 种芯片 | Tiptap v3 受限纯文本 + 6 种芯片 | **保持受限纯文本**（不照搬 T3 富文本层，避免 IME 与双坐标维护地狱） |
| **外壳与阴影** | `rounded-2xl`、半透明玻璃、`::after` 1px 描边、亮色 `0 1px 2px`、聚焦不加蓝框 | `rounded-xl`、无阴影、聚焦强 ring、双高度地板 | `rounded-xl`、`shadow-xs`、`[contain:paint]`、聚焦不闪边框 | **采用 T3 比例 + orca 克制边框**：`rounded-2xl`、`px-4 pt-3.5 pb-2`、`min-h-12`、亮色极轻贴地阴影（暗色无阴影）、聚焦仅微调边框不加刺眼蓝框 |
| **框内底栏** | 无边框透明 `ComposerControl`，模型+推理合一，权限默认隐藏 | 单一聚合药丸放左侧，运行中分裂按钮 | 权限放左、模型钉右、按优先级折入 `...` | **采用 T3 `ComposerControl` 去噪**：无边框透明模型触发器（图标+模型名+灰度推理档位），移除常驻「默认：中途插话」按钮 |
| **外部底条** | `BranchToolbar` 单行透明条（左工作副本、右分支+权限），已有会话默认隐藏 | 单行贴底条（目录/分支 + 用量） | `h-5.5` 极细单行底条（主机/目录/分支） | **彻底删除原生 `<select>`**，收敛为单行透明条：左「项目 · 工作目录」，右「权限」（已有会话弱化/收起冗余文案） |
| **新建会话布局** | CSS `::before` 垫片居中 + 标题 `absolute bottom-full` + 发送后 FLIP 落底 | 双 `flex-1` spacer 居中 + `tall` 增高 | 始终贴底 | **采用 T3 `::before` 垫片方案**：纯 CSS 约 15 行，多行输入只向下生长不跳动 |
| **手感细节** | 32KB 折叠附件、边缘上下键翻历史、Tab 建议 | `focusAtCoords` 点空白区定位、失焦选区保活 | 32KB 落盘转文件芯片、纯 CSS `lh` 测高 | **P1 引入** `codeg` 的 `focusAtCoords` 与 `T3` 的空框上下键历史翻阅 |

---

## 3. 架构与模块边界（防过载拆分）

`tiptap-composer.tsx`（397 行）与 `Threads.tsx`（397 行）已紧贴 400 行上限，改造严格按职责拆分：

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `apps/desktop/src/features/thread/composer-control.tsx` | **新增** | 统一的透明无框 `ComposerControl` 样式原语（无默认边框/底色，hover/open 浮现 `bg-hover`/`bg-active`，用于模型、项目、工作目录、权限触发器） |
| `apps/desktop/src/features/thread/composer-context-strip.tsx` | **新增** | 输入框下方唯一一行透明上下文条：左侧「项目切换 Menu」+「工作目录/Worktree 切换 Menu（内置只读/失效标识与底部轻提示）」，右侧「权限 Popover」；支持新建态/已有会话态密度切换 |
| `apps/desktop/src/features/thread/draft-hero-layout.tsx` | **新增** | 新建会话居中壳层：用 `before:basis-[max(0px,calc(50%-5.5rem))]` 把 Composer 定位在视觉中线，将问候标题/副标题以 `absolute inset-x-0 bottom-full` 锚定于输入框正上方，推荐提示胶囊置下方轻区 |
| `apps/desktop/src/features/thread/composer-ergonomics.ts` | **新增（P1）** | 两个纯逻辑辅助：`focusEditorAtCoords(editor, clientX, clientY)`（点击外壳空白区 clamp 到 ProseMirror rect 精准落光标）与 `useComposerPromptHistory(threadKey, items)`（空框上下键翻阅本会话历史） |
| `apps/desktop/src/features/thread/tiptap-composer.tsx` | **精简改造** | 调整外壳圆角/内边距/阴影/起步高度与 placeholder；接入外壳点击 `focusEditorAtCoords` 与历史翻阅回调，净行数控制在 400 行以内 |
| `apps/desktop/src/features/thread/composer.tsx` | **改造** | 消费 `ComposerControl` 与 `ComposerContextStrip`；将 `ModelPicker` 触发器改为无框纯文本样式；把 `followUpBehavior`（中途插话/排队默认偏好）移出常驻底栏，收进模型/运行选项菜单或仅在运行中轻量展示 |
| `apps/desktop/src/features/thread/Threads.tsx` | **薄接线** | 新建会话草稿态（`localDraft`）渲染 `DraftHeroLayout`，正式会话态渲染原滚动流 + 底部停靠，且保持 `UnifiedComposer` 键位连续不卸载 |
| `apps/desktop/src/features/thread/worktree-panel.tsx` | **删除** | 同切片彻底清理旧原生 `<select>` 面板 |

---

## 4. 核心视觉与交互改造细则

### 4.1 输入框外壳与 Design Token 变更
- `ui-design/DESIGN.md` 调整：
  - `--radius-composer`: `14px` → `16px`（对齐 Tailwind `rounded-2xl`）；
  - 新增 `--shadow-composer`：亮色 `0 1px 2px rgba(24, 24, 27, 0.05), 0 2px 8px rgba(24, 24, 27, 0.03)`，暗色 `none`（配合 `border-hairline` 保持哑光克制，不突破“禁止 `shadow-md/lg`”红线）；
  - 编辑区容器：`px-4 pt-3.5 pb-2`，编辑器本体 `min-h-12 max-h-[min(32dvh,224px)] text-[14px]/relaxed`，空态不再压扁成单行；
  - 聚焦态：维持 `focus-within:border-strong`，禁止刺眼外蓝框。
  - Placeholder 文案更新为提示核心快捷能力（如 `想问什么都可以。@ 引用文件，/ 输入命令`）。

### 4.2 框内底栏去噪
- **左侧**：保留极简回形针按钮（`size="iconSm"`，透明无框，hover 出底色）。
- **右侧**：
  1. `ModelPicker` 触发器：去掉 `rounded-full border border-hairline bg-elevated font-mono-code`，改为 `ComposerControl` 无框透明按钮，内部结构为 `[Provider 图标] [模型名 text-primary] [推理档位 text-secondary]`，hover 或展开时才浮现背景色；
  2. 移除常驻「默认：中途插话」按钮：将 `followUpBehavior`（运行中默认：中途插话 / 排队等待）收口到 `ModelPicker` 底部设置区（或独立轻量开关），并在运行中通过主按钮 Tooltip / 修饰键实时预览表达当前动作，彻底消除空闲态底栏噪声；
  3. 最右为 6 态圆形主按钮（`size-8 rounded-full`），成为底栏唯一视觉强锚点。

### 4.3 单行透明外部底条（`ComposerContextStrip`）
- 布局：`flex min-h-8 items-center justify-between gap-2 px-1.5 pt-1.5 text-[12px] text-secondary`。
- **左侧**：
  - 项目切换触发器（`Folder` + 项目名 + `ChevronDown`）；
  - 选中项目后，同一行紧接工作目录/Worktree 切换触发器（`GitBranch` + `主目录` 或槽位名 + `ChevronDown`），以 Base UI `Menu` 替代原生 `<select>`；
  - 原说明文字「工作树由工作流或 CLI 创建与清理」下沉为 `Menu.Popup` 底部 `border-t border-hairline px-2.5 py-1.5 text-[11px] text-muted` 轻注脚，不再常驻主画布。
- **右侧**：
  - 运行权限触发器（`Shield` + 权限模式 + `ChevronDown`）。
- **告警态保留**：`worktreeIssue` 与 `readOnlyUnsupported` 仅在异常时按需显示在卡片上方，不占用正常态空间。

### 4.4 新建会话垂直居中（`DraftHeroLayout`）
- 当 `localDraft` 激活时，主画布容器采用弹性锚点居中：
  - 上方垫片 `before:basis-[max(0px,calc(50%-6rem))]`（小屏矮窗口自动退让 `max-height: 34rem` 时收缩）；
  - 问候标题与「或无项目自由对话」副标题用 `absolute inset-x-0 bottom-full pb-6 text-center` 锚定在 Composer 正上方；
  - 推荐快捷提示胶囊置于单行上下文条正下方（低对比度、轻量间距），不把标题和输入框撑开；
  - 发出首条消息转为正式会话时，保持 `UnifiedComposer` 节点结构稳定落回底部停靠区。

---

## 5. 长期真值提炼目标与 4A 验收清单

### 5.1 长期真值更新
- [ui-design/DESIGN.md](../../../../ui-design/DESIGN.md)：同步更新 Composer 外壳半径/轻阴影 Token、底栏控件克制规则、单行上下文条规范及新建会话居中布局规范，并执行 `pnpm tokens:sync`。

### 5.2 4A 验收清单（遵循 ADR 0012）
1. **A1 静态门禁**：`pnpm tokens:check`、`pnpm run check:fast` 全绿；`worktree-panel.tsx` 已删除且无残留引用；`tiptap-composer.tsx` 与 `Threads.tsx` 行数均 ≤ 400 行。
2. **A2 同构 Storybook 签字**：`pnpm storybook:build` 通过，覆盖：新建会话居中（有项目/无项目）、已有会话贴底、多行输入不跳动、工作目录 Menu 展开与只读/失效态、无框模型触发器、运行中 6 态按钮、亮/暗双主题与窄宽。
3. **A3 离屏观测**：通过离屏截图核验亮/暗双主题下的边框、阴影、对齐与无原生 `<select>`。
4. **A4 实页人工验收**：在真实桌面工作台验证新建会话居中 → 发送消息落底过渡、工作目录切换、权限切换、模型与推理切换、空白区点击落光标及空框方向键翻历史。
