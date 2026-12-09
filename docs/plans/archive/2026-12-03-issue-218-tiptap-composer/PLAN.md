---
type: dev-plan
issue: 218
milestone: M1.4
track: flow
status: archived
code_status: merged
verify_status: verified
prs: [220]
created_at: 2026-12-03
updated_at: 2026-12-04
---

# #218 M1.4 Tiptap 受限纯文本对话框、@文件与/指令胶囊及 motion/react 原语层

## 目标边界与授权

- **绑定 Issue**：[#218](https://github.com/cacayue/workloom/issues/218)（能力槽：`m1.4-tiptap-composer`，归属 `M1.4`）。
- **已确认范围**：
  1. 补充 Workloom 架构设计中「Skill 发现按 Provider 原生规则对齐与多级目录清单投影」约束（[02-runtime-and-providers.md](../../../architecture/02-runtime-and-providers.md#skill-发现与多级目录对齐)）。
  2. 引入 Tiptap v3（受限纯文本 Schema + `ComposerChip` 内联原子胶囊，参考 `codeg` 与 `orca`）与 `motion`（`motion/react` 轻量化动效原语层）。
  3. `@文件` 仅检索当前已绑定项目/Worktree 的文件列表（未绑定项目时不触发报错，给出轻提示）；`/` 斜杠命令仅在行首触发，明确本地执行（`/clear`、`/model`）与透传（`/compact`）分流。
  4. **本轮授权停在 UI 人工签字闸门**：完成 Plan 文档与 Storybook 同构交互原型 + 4A 验检，**暂不修改真实 Host 接口、不接入真实业务写路径、不提交/推送**；待用户对 Storybook 画面与交互签字后再推进 Dev 接线。
- **Non-Goals**：大段粘贴上传留给 `m1.4-attachments-v1` 复用同一 `ComposerChip` 与 `handlePaste` 接入；不做 `$` 技能与 `[[` 知识双链实装；不做富文本格式与 Markdown 双向同步。

## 设计与分析索引

- 详细模块结构、Schema、触发状态机、`motion/react` 分工与附件衔接契约见同包 [design.md](design.md)。
- 架构与视觉依据：[ADR 0011](../../../decisions/0011-conversation-timeline-hot-switch-and-attachments.md)、[DESIGN.md](../../../../ui-design/DESIGN.md#62-统一对话框unified-composer--对齐-t3-code)。

## 开发前检查

1. **归属**：
   - `motion/react` 通用动效原语归 `apps/desktop/src/components/ui/motion.tsx`（纯展示原语，遵守 C11，不读业务 Store/API）。
   - Tiptap 编辑器与触发器状态机归 `apps/desktop/src/features/thread/tiptap-composer.tsx`（及配套纯逻辑模块 `composer-trigger.ts`），**不塞回**已有 318 行的 `composer.tsx`；Dev 阶段 `composer.tsx` 仅做薄接线替换 `<textarea>`。
2. **实现选择**：
   - 编辑器采用外部成熟内核 `@tiptap/core` + `@tiptap/react` + `@tiptap/pm` + `@tiptap/starter-kit`（v3，仅保留纯文本与自定义原子节点；退出成本低，序列化事实源仍为纯文本 `prompt`）。
   - 动效采用 `motion`（`motion/react`，`<LazyMotion features={domAnimation} strict>` + `<MotionConfig reducedMotion="user">`；兼容 React 19，包体可控，所有动效走统一原语层，随时可降级为无动效容器）。
3. **多阶段状态**：
   - 补全浮层状态机互斥：`closed` / `open(kind: "file" | "command", query, range)` / `suppressed(Esc 后同触发范围不再重弹，直至离开范围或新输入触发符)`；文件检索态：`unbound` / `loading` / `ready` / `empty` / `error`（失败保留重试按钮，不用错误冒充空态）。
4. **旧入口退役**：
   - UI 阶段旧 `<textarea>` 仍在 `composer.tsx` 保持运行，不中断主工作台；Dev 阶段签字接入后在同切片内删除旧 `<textarea>` 分支，**不保留**伪装 `<textarea>` 的代理兼容层。

## 实施步骤

1. **Plan 阶段（本波）**：补充 `02-runtime-and-providers.md` Skill 发现小节；落盘本 `PLAN.md` 与 `design.md`。
2. **UI 阶段（本波，停在人工签字闸门）**：
   - 在 `pnpm-workspace.yaml` catalog 与 `apps/desktop/package.json` 添加 Tiptap v3 与 `motion` 依赖；
   - 新增 `apps/desktop/src/components/ui/motion.tsx` 与 `motion.stories.tsx`；
   - 新增同构 `apps/desktop/src/features/thread/composer-trigger.ts`、`tiptap-composer.tsx` 与页面级 `tiptap-composer.stories.tsx`（覆盖默认、加载、空结果、失败重试、无项目绑定、长路径与 `320×640` 窄视口）；
   - 执行 4A 验证（`pnpm tokens:check`、`pnpm run check:fast`、`pnpm storybook:build`、`pnpm ui:inspect` 截图与可访问性树）后交用户签字。
3. **Dev 阶段（签字后另行授权推进）**：
   - `packages/contracts` + `apps/server` 增补当前绑定项目/Worktree 只读文件检索端点；
   - `UnifiedComposer`、`draft-store.ts` 与队列编辑接线替换旧 `<textarea>`，完成实页端到端验收。

## 验收与坐标

- **基线**：`origin/milestone/m1.4`（`b0ee7960`），工作分支 `feat/issue-218-tiptap-composer`。
- **本波验证命令**：`pnpm tokens:check`、`pnpm run check:fast`、`pnpm storybook:build`、`pnpm ui:inspect --story <id> --snap --tree`。
- **未决事项**：等待 UI 阶段 Storybook 人工签字后再启动 Dev 接线与后端检索端点实现。
