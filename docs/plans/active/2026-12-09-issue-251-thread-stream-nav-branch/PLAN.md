---
type: dev-plan
issue: 251
milestone: M1.5
track: flow
status: active
code_status: planning
verify_status: pending
prs: []
created_at: 2026-12-09
updated_at: 2026-12-09
---

# M1.5 统一对话展示方案：分界重构、毛玻璃浮层、自然空位目录与 40 万字性能演进

## 目标边界与授权

- 绑定 Issue：[cacayue/workloom#251](https://github.com/cacayue/workloom/issues/251)
- UI 签字状态：**已通过人工视觉审查签字**（v2 双主题实拍截图，见 `design.md §6`）。
- 当前阶段：Plan 与 UI 设计定稿已完成；生产代码接线（阶段 1 / 阶段 2）待后续开发授权启动。
- 范围：
  1. **P0（止血）**：取消助手最终回答自动折叠与纯文本降级；活跃对话移除输入框下方冗余「项目 / 工作树 / 权限」文字栏，保留 T3 风格毛玻璃浮层输入框与 `pb-36` 尾距；移除 `viewport-scroll-store.ts` 的 `JSON.stringify(snapshot.history)`。
  2. **P1（体验闭环）**：落地四层轮次分界（时间分隔、轮次留白、过程单行合并折叠含中间播报、助手底栏 `复制 / 重试 / ...` 含分支入口）、超长用户输入高度裁剪与图片缩略图网格、居中正文左侧自然空位三档自适应目录（宽屏博客 TOC / 中屏 T3 鱼眼波形横杠+毛玻璃预览卡 / 窄屏隐藏）。
  3. **P2（40 万字长对话与真实分支）**：Markdown 块级切分 + `memo` 冻结、虚拟滚动与滚动锚定、Host 尾部窗口分页 + 轻量 `outline` + 折叠过程懒加载、线程内 `⌘F` 检索、划词引用与 `threads.forkFromRun`。

## 设计与分析索引

- 统一展示设计与逐文件接线矩阵：[design.md](design.md)
- 源码调用链与根因证据：[analysis.md](analysis.md)
- 关键架构与交互选型裁决：[options.md](options.md)
- 已签字同构展示组件与 Storybook 评审稿：
  - [`progressive-outline-rail.tsx`](../../../../apps/desktop/src/features/thread/progressive-outline-rail.tsx)
  - [`assistant-turn-footer.tsx`](../../../../apps/desktop/src/features/thread/assistant-turn-footer.tsx)
  - [`conversation-ergonomics-preview.tsx`](../../../../apps/desktop/src/features/thread/conversation-ergonomics-preview.tsx)
  - [`conversation-ergonomics.stories.tsx`](../../../../apps/desktop/src/features/thread/conversation-ergonomics.stories.tsx)

## 开发前检查

1. **模块归属与过载适配**：新增纯展示组件拆分为 `progressive-outline-rail.tsx` 与 `assistant-turn-footer.tsx`（单文件均 `< 280` 行），避免 `Threads.tsx`（391 行）与 `conversation-stream.tsx`（328 行）超过 400 行阈值。
2. **实现四选一**：P0+P1 仅复用现有 Base UI（`Collapsible` / `Popover`）与 `DESIGN.md` Token，零新增三方依赖；P2 虚拟列表在 `virtua` 与 `@legendapp/list` 中二选一（见 [options.md](options.md)）。
3. **互斥阶段与非法转换**：
   - 草稿态（Draft Hero）展示项目 / Worktree / 权限选择；活跃会话锁定项目与权限，底部不再渲染上下文切换栏。
   - 运行中轮次保持过程展开、禁用「创建对话分支」与「重试」并展示诚实禁用说明。
   - 左侧自然空位 `< 48px` 时自动隐藏目录，绝不遮挡正文。
4. **旧入口清理**：P0 接线时直接删除 `message-markdown.tsx` 的 2400 字/24 行纯文本 `preview` 分支、`code-block.tsx` 的 `MessageOutput` 助手折叠按钮以及 `turn-progress-rail.tsx` 旧实现。

## 实施步骤

- **Slice 1（P0：折叠修正 + 毛玻璃去重 + 性能止血）**：
  1. 改 `message-markdown.tsx` 与 `code-block.tsx`：移除助手消息折叠与纯文本降级；新增 `CollapsibleUserBubble` 高度裁剪与图片缩略图渲染。
  2. 改 `draft-hero-layout.tsx`、`composer.tsx`、`Threads.tsx`：保留毛玻璃浮层输入卡 + `pb-36` 尾距，仅在草稿态渲染 `ComposerContextStrip`，升级 `⌄ 滚动到底部` 毛玻璃胶囊。
  3. 改 `viewport-scroll-store.ts`：用 `runCount / lastMessageVersion` 替代 `JSON.stringify(snapshot.history)`。
- **Slice 2（P1：四层分界 + 左侧自然空位目录 + 底栏菜单）**：
  1. 改 `conversation-stream.tsx`：相邻轮次跨 15 分钟/跨天插入时间分隔；完成后将「中间播报 + 思考 + 工具」收口进单行 `TurnProcessFold`；接入 `AssistantTurnFooter`（复制 / 重试 / `...` 菜单含运行详情与分支占位）。
  2. 改 `Threads.tsx`：用 `ProgressiveOutlineRail` 替换 `TurnProgressRail`，绑定容器 `ResizeObserver` 计算 `sideGutter` 与视口当前轮次。
- **Slice 3（P2：40 万字超长对话与真实 `forkFromRun`，建议独立子单推进）**：
  1. 引入 Markdown 块级切分（对标 T3 `markdownStreamBlocks.ts`）与虚拟列表 + 滚动锚定。
  2. Host/Contracts 补齐窗口分页（`runsOffset / totalRuns / outline`）、过程懒加载、`⌘F` 线程检索与 `threads.forkFromRun`。

## 验收与坐标

- 基线：`milestone/m1.5` @ `0184f01e0044047d89a917491a39e20212f0b517`
- 工作树：`.worktrees/thread-stream-nav-branch`（分支 `feat/issue-251-thread-stream-nav-branch`）
- 本阶段已通过验证：`pnpm tokens:check`、`pnpm run check:fast`、`pnpm storybook:build`、`pnpm ui:inspect`（双主题 v2 实拍零溢出零报错）。
- 后续 Dev 验收（4A，无自动化断言套件）：`pnpm run check:fast` + Storybook 4A 核对 + 真实 Host 实页长对话（含表格、图片、滚动）手测验收。
