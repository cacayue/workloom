# #218 设计细化：Tiptap 受限纯文本对话框与 `motion/react` 原语层

## 1. 编辑器内核与原子节点设计

参考 `codeg` 与 `orca` 的收敛实践，放弃富文本 Markdown 双向同步，将 Tiptap v3 严格收敛为「**纯文本 + 内联原子胶囊**」编辑器：

- **StarterKit 裁剪**：仅保留 `document`、`paragraph`、`text`、`hardBreak`、`undoRedo`；关闭 `heading / bold / italic / strike / code / codeBlock / blockquote / bulletList / orderedList / link / horizontalRule / dropcursor / gapcursor`。
- **自定义原子节点 `ComposerChip`**（`inline: true, atom: true, selectable: true`）：
  - 属性：`kind: "file" | "skill" | "pasted-text"`（本槽使用 `"file"` 与 `"skill"`，为 `m1.4-attachments-v1` 预留 `"pasted-text"`）、`label: string`、`value: string`（相对路径、技能名或后续 `attachmentId`）、`meta?: string`（可选字节数或目录提示）。
  - 交互：`Backspace` 在胶囊后隔一个空格时可直接回删胶囊；复制到剪贴板时序列化为可读文本 `@path`（含空格 `@"path with space"`）或 `/<skill>`；外部粘贴 `text/html` 强制降级纯文本。
- **IME 合成态护栏**：`view.composing || event.isComposing || event.keyCode === 229` 期间绝不拦截 `Enter`、`ArrowUp/Down` 或 `Escape`。
- **纯文本序列化事实源**：外部草稿 `draft-store.ts` 继续以纯字符串 `prompt` 为事实源；反水合时仅将合法的 `@path` 还原为 `file` 胶囊。

## 2. 统一触发器状态机（`@` 与 `/`）

由纯函数模块 `apps/desktop/src/features/thread/composer-trigger.ts` 驱动，避免 `@` 与 `/` 双轨维护：

- **`@` 文件引用**：光标位于文档开头或空白后输入 `@<query>` 触发（排除邮箱等紧贴字母数字的 `@`）。
  - 仅检索**当前已绑定项目/Worktree** 的文件列表；未绑定项目时弹出轻量只读说明（`unbound` 态），不报错。
  - 状态矩阵：`unbound` | `loading` | `ready(items)` | `empty` | `error(message, onRetry)`。
- **`/` 斜杠命令与 Skill 分组菜单**：**仅行首**输入 `/<query>` 触发（句中路径 `/` 不触发），同时兼容 `$` 直接唤起 Skill（排除 `$100` 等金额）。
  - **命令分组**：
    - `/clear`（本地执行：清空当前输入草稿）
    - `/model`（本地执行：触发打开模型/推理浮层）
    - `/compact`（透传 Provider：发往运行时，运行中按 ADR 0011 自动回落入 Queue）
  - **Skills 分组**：按目标 Provider 真实发现规则展示可用 Skill（标注 `项目` / `全局` 来源），选中后插入 `kind: "skill"` 内联原子胶囊。
- **键盘导航**：浮层开启时，`ArrowUp` / `ArrowDown` 移动高亮、`Enter` / `Tab` 确认选中、`Escape` 抑制当前触发范围直至光标移出或重新键入。

## 3. `motion/react` 轻量化原语层（`apps/desktop/src/components/ui/motion.tsx`）

遵循 [DESIGN.md](../../../../ui-design/DESIGN.md#8-视觉禁区anti-patterns--non-goals) 克制基调，只用 `motion/react` 解决纯 CSS 难以平滑处理的布局与状态过渡：

- **包体与无障碍**：根部提供 `<MotionProvider>`（封装 `<LazyMotion features={domAnimation} strict>` + `<MotionConfig reducedMotion="user">`），组件内仅用 `m.*`。
- **统一物理预设（零多余回弹）**：
  - `MOTION_SPRING`：`{ type: "spring", stiffness: 520, damping: 38, mass: 0.8 }`（高阻尼精密落位）。
  - `MOTION_FAST`：`{ duration: 0.16, ease: [0.2, 0, 0, 1] }`（浮层显隐与微反馈）。
- **首期导出原语**：
  1. `MotionProvider`：全局 `LazyMotion` + `MotionConfig` 外壳（应用根与 Storybook Decorator 共享）。
  2. `AnimatedHeight`：基于 `ResizeObserver` + `m.div` 平滑过渡内容高度，消除队列条、附件预览条与提示条展开/收起硬跳。
  3. `MotionPopup`：基于 `AnimatePresence` + `m.div` 的浮层入场/退场容器（`y: 4 → 0`, `scale: 0.98 → 1`）。
  4. `MotionMenuHighlight`：基于 `layoutId` 的选中项滑动高亮底板，服务 `@`/`/` 浮层与后续菜单。
  5. `MotionChip`：胶囊/芯片入场与退出微缩放 + `layout` 平滑补位。
- **保留纯 CSS**：边框聚焦、`hover` 变色、`.sidebar-shimmer` 扫光与 `.dot-pulse` 保持纯 CSS，0 JS 开销。

## 4. 与后续 `m1.4-attachments-v1` 的衔接契约

- `tiptap-composer.tsx` 预留 `onPasteFiles?: (files: readonly File[]) => void`、`onLongTextPaste?: (text: string) => boolean` 与顶部 `attachmentTray?: ReactNode` 插槽（由 `AnimatedHeight` 包裹），确保下一槽 `m1.4-attachments-v1` 零返工直接挂接两阶段上传与 32 KiB 大粘贴胶囊。
