---
type: dev-plan
issue: 248
milestone: M1.4
track: flow
status: archived
code_status: merged
verify_status: verified-l2-and-browser
prs: [249]
created_at: 2026-12-06
updated_at: 2026-12-09
---

# M1.4 对齐 T3 质感重构 Unified Composer 外壳、底栏与新建会话居中布局（#248）

## 目标边界与授权

- **Issue**：[#248](https://github.com/cacayue/workloom/issues/248)（`M1.4: 对话底座重构与完整交互闭环` · `track:flow`）
- **范围（In Scope）**：
  1. **P0 · 去原生 `<select>` 与底部单行透明底条**：移除 `ComposerWorktreePanel` 的原生 `<select>` 与常驻说明段，将「项目 / 工作目录（主目录与已有 Worktree 槽位）/ 权限」收敛到输入框下方唯一一行 Base UI 透明触发器条。
  2. **P0 · 新建会话空态垂直居中**：借鉴 T3 `ChatView` 的 CSS `::before` 弹性垫片 + 脱离文档流标题锚点（`bottom-full`），使新建会话时标题与 Composer 居于视觉中线，多行输入只向下延展、不跳动，首条消息发送后平滑落回底部停靠区。
  3. **P0 · 输入框外壳比例与轻质感**：升级圆角（`16px` / `rounded-2xl`）、舒展内边距（`px-4 pt-3.5 pb-2`）、约 2 行起步高度（`min-h-12`）与亮色极轻贴地阴影（同步更新 `ui-design/DESIGN.md` 与 Token 守卫），聚焦态不加刺眼蓝框。
  4. **P0 · 框内底栏去噪**：统一无框透明 `ComposerControl` 触发器，模型选择器改为 `[Provider 图标] 模型名 + 灰度推理档位` 纯文本形态；移除常驻「默认：中途插话 / 排队」按钮，收口至菜单/运行态轻提示。
  5. **P1 · 编辑手感补齐**：空白区点击精准定位光标（`codeg` `focusAtCoords`）与空输入框方向键翻阅发送历史（`T3`）。
- **非目标（Non-Goals）**：不引入 T3 式 Typora 行内 Markdown 双向富文本编辑（维持 `#218` 受限纯文本 + 原子胶囊）；不改 Host 契约与 Worktree 只读切换边界（维持 `#237`）；不做语音输入与移动端复杂 FLIP 折叠引擎；遵循 ADR 0012 不新增前端测试套件。
- **当前授权**：已授权建单（#248）、创建 worktree（`feat/issue-248-composer-t3-polish`）与落盘本计划包；实际设计 Token 更新、Storybook 签字稿、Dev 接线、commit/push 须在计划确认后按阶段授权执行。

## 设计与分析索引

- [design.md](design.md)：历史漂移溯源、Workloom vs T3 / codeg / orca 横向取舍、五项核心视觉与交互改造细则、模块防过载拆分方案与 4A 验收清单。
- 关联历史计划：[#110](../../archive/2026-11-29-issue-110-thread-ui-t3-alignment/PLAN.md) · [#206](../../archive/2026-12-03-issue-206-steer-and-queue/design.md) · [#218](../../archive/2026-12-03-issue-218-tiptap-composer/design.md) · [#237](../../archive/2026-12-04-issue-237-project-lifecycle-sidebar-worktree/design.md)。
- 参考源码：`Reference/agent-runtimes/t3code`（`ChatComposer.tsx`、`ComposerSurface.tsx`、`ComposerControl.tsx`、`BranchToolbar.tsx`、`ChatView.tsx`）、`Reference/agent-runtimes/codeg`（`message-input.tsx`、`rich-composer.tsx`、`session-settings-picker.tsx`）、`Reference/agent-runtimes/orca`（`NativeChatComposerField.tsx`、`NativeChatComposerActions.tsx`、`NativeChatComposerWorkspace.tsx`）。
- 现行规范：[DESIGN.md](../../../../ui-design/DESIGN.md) · [ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md)。

## 开发前检查

1. **模块归属与过载适配**：
   - `apps/desktop/src/features/thread/tiptap-composer.tsx`（397 行）与 `Threads.tsx`（397 行）已紧贴 400 行红线，**禁止继续塞入新职责**。
   - 新增通用无框触发器样式与底栏控件归属 `apps/desktop/src/features/thread/composer-control.tsx`；外部单行上下文条归属 `composer-context-strip.tsx`（取代 `worktree-panel.tsx`）；新建会话居中壳层封装至 `draft-hero-layout.tsx`（`Threads.tsx` 仅做薄接线）；P1 光标定位与历史翻阅独立为 `composer-ergonomics.ts` 纯函数/hook。
2. **实现四选一**：复用现有 Tiptap v3、`@base-ui/react/menu`、`@base-ui/react/popover`、`Button`、`popoverSurfaceClass` 与 6 态 `ComposerPrimaryAction`，仅重构视觉外壳、控件层级与新建会话布局，不引入新第三方依赖。
3. **互斥阶段与非法转换**：
   - 新建会话（`isDraftHero`：无 `id` 且无已发送消息）与已有会话（`isServerThread`）的布局模式互斥：草稿升格为正式线程时保持同一个 `UnifiedComposer` 挂载不卸载、不丢焦点；
   - IME 组合态（`isComposing || keyCode === 229`）与触发菜单激活态禁止触发方向键历史翻阅与发送；
   - 只读 Worktree 槽位或失效槽位在单行底条菜单中保留 `disabled` / 告警态，不可绕过现有权限与槽位校验。
4. **旧入口清理**：同切片直接删除 `apps/desktop/src/features/thread/worktree-panel.tsx`（仅 `composer.tsx` 唯一消费），并移除 `composer.tsx` 中常驻底栏右侧的 `toggleFollowUp` 独立按钮，不留双套旧入口。

## 实施步骤

1. **Step 1（设计真值与 Token 同步）**：修订 `ui-design/DESIGN.md`（修正 `#237`/`#206` 漂移、更新 `--radius-composer: 16px`、新增亮色极轻 `--shadow-composer` 并明确新建会话居中与底栏去噪规范），运行 `pnpm tokens:sync && pnpm tokens:check`。
2. **Step 2（同构组件与 Storybook 签字稿）**：实现 `composer-control.tsx`、`composer-context-strip.tsx`、`draft-hero-layout.tsx` 并更新 `composer.tsx` / `tiptap-composer.tsx` 外壳与底栏；补齐 `tiptap-composer.stories.tsx` 与页面级签字场景（新建会话居中、已有会话贴底、多行输入、运行中 6 态、亮/暗双主题、窄宽），停在 UI 人工签字闸门。
3. **Step 3（P1 手感补齐与真实页面 4A 验收）**：UI 签字通过后接线 `Threads.tsx`、删除 `worktree-panel.tsx`，补齐 `composer-ergonomics.ts`（`focusAtCoords` 与空框方向键历史）；执行 `pnpm run check:fast`、`pnpm storybook:build` 与实页 4A 验收。

## 验收与坐标

- **基线**：`milestone/m1.4` @ `bd899222f1eb526b06bc615a0b14e770c4d9801b`；worktree `/home/cacayue/.t3/worktrees/MyAgent/feat-issue-248-composer-4ad7ae3dee4f618a`（分支 `feat/issue-248-composer-t3-polish`）。
- **验证命令**：`pnpm tokens:check && pnpm run check:fast && pnpm storybook:build` + 实页 4A 人工验收（ADR 0012）。
- **待决事项**：确认计划范围后，决定是否直接推进 Step 1–2（设计 Token + 同构 Story 签字稿）。
