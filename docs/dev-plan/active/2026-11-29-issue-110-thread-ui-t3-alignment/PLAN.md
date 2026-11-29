---
type: dev-plan
issue: 110
milestone: M1.3
track: flow
code_status: implemented
verify_status: verified
prs: []
updated_at: 2026-11-29
created_at: 2026-11-29
task_type: 桌面端会话展示（配置提示 / 顶栏收尾 / 过程区层级 / 底部留白 / 角色与输入区）对齐 T3 体验规范
status: active
---

# #110 桌面端会话展示对齐 T3 体验规范

所属 [Issue #110](https://github.com/cacayue/workloom/issues/110)。实施基线：`milestone/m1.3`（`b85eb2dc`）。既有上下文与架构约束：[ADR 0011](../../../decisions/0011-conversation-timeline-hot-switch-and-attachments.md)、[#92 归档计划](../../archive/2026-11-29-issue-92-conversation-baseline-and-m1-4/PLAN.md)、[03-workbench-and-tools.md](../../../architecture/03-workbench-and-tools.md)。参考实现：`Reference/agent-runtimes/t3code`（`ChatHeader.tsx`、`MessagesTimeline.tsx`、`TimelineWorkGroupRows.tsx`、`TimelineUserMessageRow.tsx`、`TimelineAssistantRows.tsx`、`ComposerSurface.tsx`、`ComposerModelEffort.tsx`、`TraitsSpeed.tsx`）。

**目标与授权**：在不重做整个会话架构、不改动后端持久化与共享契约的前提下，集中收敛 `apps/desktop` 会话页的 6 项视觉与信息层级问题——优先修复配置变更提示失真、消除空次级栏与双横线、收敛执行状态与单步过程冗余层级、确保末行与输入框之间留白充足，并统一消息角色与 Composer 空态排版。本阶段仅完成建单与 `PLAN.md` 落盘；编码实施、提交、推送与合入须按后续授权推进。

**非目标**：
- 不改动 `packages/contracts`、`apps/server` 持久化结构或 `run_timeline_items` 契约；
- 不引入 Tiptap 编辑器、附件上传、Steer/Queue 或代码块复制高亮（已归属 M1.4）；
- 不复制 T3 的毛玻璃/阴影主题皮肤，继续使用 Workloom 既有 Design Tokens；
- 遵守默认 4A 测试边界，不新增、修改或删除测试文件。

**已确认产品取舍**：
1. **消息角色样式（方案 A）**：用户消息采用轻量右对齐气泡（最大宽 80%）且不署名；助手正文保持通栏 Markdown 不套卡，仅在多模型或切换模型场景下展示该次 Run 记录的模型展示名（严禁用 Composer 当前模型倒填历史消息）。
2. **过程区默认展开策略（方案 A）**：单步过程直接显示一行「思考过程 ›」（正文折叠）；多步过程运行中默认展开、完成后自动收起；失败与待确认项始终直接展开可见。

## 1. 所有权与核心不变量

| 职责 / 展示项 | 唯一所有者 | 不变量 |
| --- | --- | --- |
| 配置变更文案与有效值归一化 | [conversation-stream.tsx](../../../../apps/desktop/src/features/thread/conversation-stream.tsx)（必要时抽纯函数模块）消费 `providers` 的 `optionDescriptors` | 所有选项键与选项值优先按模型 `optionDescriptors` 与中文表映射；比较的是**有效值**而非原始 `undefined` vs `"default"`，绝不输出「默认 → Default」伪变更或暴露 `serviceTier` 原始驼峰键名。 |
| 会话收尾入口与状态提示 | [workbench-shell.tsx](../../../../apps/desktop/src/components/workbench/workbench-shell.tsx)、[workbench-top-bar.tsx](../../../../apps/desktop/src/components/workbench/workbench-top-bar.tsx) 与 [Threads.tsx](../../../../apps/desktop/src/features/thread/Threads.tsx) | 活跃会话不再渲染空荡的整行次级操作栏；侧边栏（[sidebar-items.tsx](../../../../apps/desktop/src/components/workbench/sidebar-items.tsx)）收起时仍可从顶栏触发「收尾会话」；仅在 `isSettled` 或存在 `settleBlock` 阻塞提示时显示状态条，且保留全部既有禁用逻辑与「取消收尾」能力。 |
| 运行摘要 vs 中间过程分层 | [conversation-stream.tsx](../../../../apps/desktop/src/features/thread/conversation-stream.tsx)（`RunRow` 与过程分组） | 运行状态摘要与思考/工具过程保持清晰职责边界：正常完成不与单步思考形成双重折叠入口；诊断元数据（Run ID / Attempt / Checkout / 错误）收进命名明确的「运行详情」，失败态直接外露错误；单步去外层包装，多步运行中展开、完成后折叠；不破坏 `timelineByRun` / `timelineOrder` 真实穿插顺序。 |
| 消息流尾部留白与自动滚底 | [Threads.tsx](../../../../apps/desktop/src/features/thread/Threads.tsx) 滚动容器与内容流末尾 | 滚动到底部时，末行正文与 Composer 顶部稳定保持 `20–24px` 留白；不给每条回复额外叠加大下边距，也不用渐隐遮罩遮挡末行；不破坏 `followsTail` 手动上翻暂停自动滚底的行为。 |
| 消息角色与可追溯模型名 | [conversation-stream.tsx](../../../../apps/desktop/src/features/thread/conversation-stream.tsx)（`renderMessage`） | 助手侧展示模型名时，**必须取自该次 `run.firstContext?.selection` 对应的历史记录**，严禁拿 Composer 当前选中模型倒填旧消息；移除英文硬编码 `You` 与全小写原始实例名 `codex`。 |
| Composer 空态与底栏绑定 | [composer.tsx](../../../../apps/desktop/src/features/thread/composer.tsx) | 空态输入高度收敛为 1 行起步，保留 `field-sizing-content` 自动增高与 `max-h-[min(32dvh,224px)]` 上限；保留底栏项目切换器（可操作绑定）与权限控件，不因去重删除项目选择器。 |

## 2. 分优先级实施步骤

### Step 1（P0）· 修复配置变更提示的可信度与可读性
- **改动对象**：
  - [Threads.tsx](../../../../apps/desktop/src/features/thread/Threads.tsx)（向 `ServerConversation` → `ConversationStream` 透传 `providers`）
  - [conversation-stream.tsx](../../../../apps/desktop/src/features/thread/conversation-stream.tsx)（升级 `selectionChange`，必要时提取纯函数工具文件）
- **改动要点**：
  1. 根据目标 `instanceId` + `model` 从 `providers` 查找对应模型 `optionDescriptors`，建立字段中文名（如 `reasoningEffort` → `推理强度`、`serviceTier` → `服务档位`）与选项值标签映射（如 `low/medium/high` → `低/中/高`、`default/priority` → `默认/优先`）。
  2. 先对 `before` / `after` 两侧基于 `optionDescriptors` 归一有效值再做 diff：仅当有效值真实变化时输出；若确认「缺省 = 显式 `default`」则直接过滤，彻底消除「默认 → Default」伪变更。
  3. 统一文案格式为 `字段名：旧值 → 新值`，多项变更以中文分号 `；` 分隔（不再混用同一圆点 `·`）；模型切换时明确约定是否追加同轮选项变化（默认仅展示模型展示名变更，避免单行过长）。
  4. 取消配置变更行在消息流最顶部的多余 `border-t`，仅当上方存在上一条 run 时才保留轻量分隔线，避免与顶栏底边框贴合形成双横线。
- **验证命令**：`pnpm run check:fast`
- **预期结果**：连续切推理档位仅展示「推理强度：高 → 低」，无 `serviceTier` 裸键名、无「默认 → Default」伪变更、顶部无双横线。
- **回退条件**：纯展示格式化逻辑变更，异常可直接回退该步骤改动。

### Step 2（P1）· 收敛顶栏「收尾会话」操作栏与双横线
- **改动对象**：
  - [workbench-shell.tsx](../../../../apps/desktop/src/components/workbench/workbench-shell.tsx)
  - [workbench-top-bar.tsx](../../../../apps/desktop/src/components/workbench/workbench-top-bar.tsx)
  - [Threads.tsx](../../../../apps/desktop/src/features/thread/Threads.tsx)（L238–L249）
- **改动要点**：
  1. 将活跃会话的「收尾会话 / 取消收尾」操作按钮接入 `WorkbenchTopBar` 右侧操作区，遵循 `apps/desktop` 依赖方向（由 `workbench-shell.tsx` 组合数据与回调，不引入 `features -> components/workbench` 逆向依赖），确保侧边栏收起时仍可单点收尾，保留既有 `disabled` 与 `settling` 状态。
  2. 移除 `Threads.tsx` 中对所有已有会话无条件渲染的次级底边框行；仅当 `isSettled`（已收尾说明）或 `settleBlock`（运行中 / 待核对阻塞提示）成立时，渲染紧凑状态条。
- **验证命令**：`pnpm run check:fast`
- **预期结果**：正常活跃会话顶栏下方仅有一条分隔线，不再出现整行空操作栏；窄屏优先截断标题；已收尾及阻塞态提示与「取消收尾」按钮功能完好。
- **回退条件**：若窄视口顶栏操作区过挤，优先保持标题 `truncate` 并将收尾操作收敛为紧凑图标按钮。

### Step 3（P1）· 重整执行状态与过程折叠区层级及对齐
- **改动对象**：
  - [conversation-stream.tsx](../../../../apps/desktop/src/features/thread/conversation-stream.tsx)（`WorkingTime`、`RunRow`、思考行与 `rows` 过程分组，L58–L93、L284–L321）
- **改动要点**：
  1. 统一运行中与完成后的中文耗时文案与空格规范（如运行中 `思考中 · 已耗时 9 秒` / 完成后 `已完成 · 耗时 9 秒`，消除 `已工作` vs `工作` 与中英文数字空格不一致）。
  2. 区分 `RunRow` 与过程分组的视觉职责：正常完成态展示精简状态摘要，将 Run ID / Attempt / Checkout 等诊断信息收进命名明确的「运行详情」弱入口；失败或待核对态直接外露错误与处理提示。
  3. 过程分组按已确认方案 A 扁平化：**单步过程（`group.length === 1`）不包外层「共 1 步过程」**，直接展示该步骤（如「思考过程 ›」，正文折叠）；多步过程（`group.length > 1`）才渲染「查看 N 步过程」，运行中默认展开、完成后自动收起。
  4. 修复思考行箭头错位：把 `<ChevronRight>` 紧贴「思考过程 / 正在思考」标题右侧；首行预览文本仅在非空时渲染于箭头之后，不再渲染空 `span` 占用 `gap-2`。
- **验证命令**：`pnpm run check:fast`
- **预期结果**：单步思考仅呈现一层紧凑触发行，箭头紧贴标题，失败与待确认信息始终直接可见，时间线穿插顺序保持不变。
- **回退条件**：保留原 `timelineByRun` / `timelineOrder` 排序数据结构，仅调整展示分组，可单文件回退。

### Step 4（P1）· 校准回复末行留白与自动滚底行为
- **改动对象**：
  - [Threads.tsx](../../../../apps/desktop/src/features/thread/Threads.tsx)（L74–L76、L250–L266）
- **改动要点**：
  1. 开工前先在当前 `milestone/m1.3` 同窗口尺寸下实测末行正文与 Composer 顶部的像素间距及滚底位置。
  2. 将尾部留白明确落到消息内容流末尾（`pb-6`，保证 `20–24px` 稳定视觉呼吸空间），避免在滚动容器溢出或 `min-h-full` 场景下末行贴边；验证短会话、长会话自动滚底、流式增长与手动上翻（`followsTail` 阈值判断）四类场景均正常。
- **验证命令**：`pnpm run check:fast` + 实机窗口复测。
- **预期结果**：末行正文与 Composer 顶部留白稳定且不过度浪费空间，手动上翻不强制回弹。
- **回退条件**：纯布局间距调整，异常可立即还原。

### Step 5（P2）· 升级消息角色样式与收紧 Composer / 底栏比例
- **改动对象**：
  - [conversation-stream.tsx](../../../../apps/desktop/src/features/thread/conversation-stream.tsx)（`renderMessage`，L147–L154、L272–L278）
  - [composer.tsx](../../../../apps/desktop/src/features/thread/composer.tsx)（L211–L219、L241–L255）
- **改动要点**：
  1. 按已确认方案 A 改造消息角色布局：用户消息改用右对齐轻量气泡（最大宽 80%、移除 `You` 署名）；助手消息保持通栏 Markdown 不套卡，仅当会话存在多模型或发生模型切换时，展示该次 Run 记录的模型展示名（移除全小写原始实例名 `codex`，且不拿 Composer 当前选中模型倒填历史消息）。
  2. 收紧 Composer 空态高度：`textarea` 改为 `rows={1}` 与更紧凑的最小高度，保留 `field-sizing-content` 自动增高与 `max-h-[min(32dvh,224px)]` 上限。
  3. 保留底栏项目切换能力，将空态文案由「无项目」改为「选择项目」，避免与顶栏面包屑「无项目」在视觉上重复；实机确认底栏外层 `pb-3.5` 在目标窗口下无贴边截断。
- **验证命令**：内环 `pnpm run check:fast`；合入前执行 `pnpm run check && pnpm test`。
- **预期结果**：用户与助手消息靠视觉轮廓一眼可辨、无中英混排署名；Composer 空态轻盈协调；底栏选择器语义清晰。
- **回退条件**：仅涉及两处展示组件样式与文案，可独立回退。

## 3. 验收标准与 Test Selection

- **代码静态与已有测试门禁（4A 边界）**：
  - 严格遵守 [4A 边界](../../../../.agents/skills/workloom-guide/flows/testing-and-verify.md) 与 [测试编写边界](../../../handbook/standards/engineering-and-writing.md#测试编写边界)：**默认只运行已有验证套件并如实汇报，不新增、修改或删除任何测试文件**；若后续需为 `selectionChange` 等格式化纯函数补充单测，须在动手前另获 **4B 写测试授权**。
  - 日常内环验证：`pnpm run check:fast`
  - PR 提交/合入前验证：`pnpm run check && pnpm test`
- **实机 / 视觉验收清单（须基于当前版本实测，不以旧截图替代）**：
  1. 同模型切换推理强度（High → Low）且 `serviceTier` 保持默认：仅展示「推理强度：高 → 低」，无 `serviceTier` 裸键名、无「默认 → Default」伪变更、无顶部双横线；
  2. 活跃会话主区顶部无空白次级栏；侧边栏收起时可在顶栏触发「收尾会话」；已收尾态与阻塞态提示及「取消收尾」正常；
  3. 单步思考无「共 1 步过程」外层套娃、箭头紧贴标题；多步过程运行中展开、完成后自动收起；失败错误与待确认卡片直出；运行中与完成后中文耗时文案一致；
  4. 短会话、长会话滚底、流式输出三种场景下，末行正文与 Composer 顶部留白 `20–24px`，手动上翻后 `followsTail` 行为正常；
  5. 用户消息为右对齐轻量气泡且无 `You`；助手通栏无小写 `codex`，多模型/切换场景仅展示该次 Run 历史模型名；Composer 空态 1 行起步且多行正常增高；底栏空态显示「选择项目」。

## 4. 坐标与证据

- 所属任务：[Issue #110](https://github.com/cacayue/workloom/issues/110)
- 参考项目（仅本地主仓 `Reference/`）：
  - `Reference/agent-runtimes/t3code/apps/web/src/components/chat/ChatHeader.tsx`
  - `Reference/agent-runtimes/t3code/apps/web/src/components/chat/MessagesTimeline.tsx`
  - `Reference/agent-runtimes/t3code/apps/web/src/components/chat/TimelineWorkGroupRows.tsx`
  - `Reference/agent-runtimes/t3code/apps/web/src/components/chat/TimelineUserMessageRow.tsx`
  - `Reference/agent-runtimes/t3code/apps/web/src/components/chat/TimelineAssistantRows.tsx`
  - `Reference/agent-runtimes/t3code/apps/web/src/components/chat/ComposerSurface.tsx`
  - `Reference/agent-runtimes/t3code/apps/web/src/components/chat/ComposerModelEffort.tsx`
  - `Reference/agent-runtimes/t3code/apps/web/src/components/chat/TraitsSpeed.tsx`
- 本仓受影响前端入口：
  - [conversation-stream.tsx](../../../../apps/desktop/src/features/thread/conversation-stream.tsx)
  - [Threads.tsx](../../../../apps/desktop/src/features/thread/Threads.tsx)
  - [composer.tsx](../../../../apps/desktop/src/features/thread/composer.tsx)
  - [workbench-shell.tsx](../../../../apps/desktop/src/components/workbench/workbench-shell.tsx)
  - [workbench-top-bar.tsx](../../../../apps/desktop/src/components/workbench/workbench-top-bar.tsx)
  - [sidebar-items.tsx](../../../../apps/desktop/src/components/workbench/sidebar-items.tsx)
