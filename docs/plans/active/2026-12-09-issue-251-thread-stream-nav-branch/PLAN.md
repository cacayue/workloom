---
type: dev-plan
issue: 251
milestone: M1.5
track: flow
status: active
code_status: in-progress
verify_status: verified-isolated-host
prs: []
created_at: 2026-12-09
updated_at: 2026-12-09
---

# M1.5 统一对话展示方案：分界重构、毛玻璃浮层、自然空位目录与 40 万字性能演进

## 目标边界与授权

- 绑定 Issue：[cacayue/workloom#251](https://github.com/cacayue/workloom/issues/251)
- UI 签字状态：**已通过人工视觉审查签字**（v2 双主题实拍截图，见 `design.md §6`）。
- 当前阶段：Slice 1 / 2 已提交（`c9bb3ea4`）；Slice 3 已接入生产 Host 和阅读区，验收见文末。
- 范围：
  1. **P0（止血）**：取消助手最终回答自动折叠与纯文本降级；活跃对话移除输入框下方冗余「项目 / 工作树 / 权限」文字栏，保留 T3 风格毛玻璃浮层输入框与 `pb-36` 尾距；移除 `viewport-scroll-store.ts` 的 `JSON.stringify(snapshot.history)`。
  2. **P1（体验闭环）**：落地四层轮次分界（时间分隔、轮次留白、过程单行合并折叠含中间播报、助手底栏 `复制 / 重试 / ...` 含分支入口）、超长用户输入高度裁剪与图片缩略图网格、居中正文左侧自然空位三档自适应目录（宽屏博客 TOC / 中屏 T3 鱼眼波形横杠+毛玻璃预览卡 / 窄屏隐藏）。
  3. **P2（40 万字长对话与真实分支）**：Markdown 块级切分 + `memo` 冻结、轮次窗口化与滚动锚定、Host 尾部窗口分页 + 轻量 `outline` + 折叠过程懒加载、线程内 `⌘F` 检索、划词引用与 `threads.forkFromRun`。

## 设计与分析索引

- Slice 3 实现依据、三方源码与 40 万字样本：[s3-research.md](s3-research.md)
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
2. **实现四选一**：P0+P1 仅复用现有 Base UI（`Collapsible` / `Popover`）与 `DESIGN.md` Token，零新增三方依赖；P2 采用 Host 24 轮窗口与重叠锚点，不新增列表库（见 [options.md](options.md)）。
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
- **Slice 3（P2：40 万字超长对话与真实 `forkFromRun`）**：
  1. 引入 Markdown 块级切分（对标 T3 `markdownStreamBlocks.ts`）与重叠窗口分页 + 滚动锚定。
  2. Host/Contracts 补齐窗口分页（`runsOffset / totalRuns / outline`）、过程懒加载、`⌘F` 线程检索与 `threads.forkFromRun`。

## 验收与坐标

- 基线：`milestone/m1.5` @ `0184f01e0044047d89a917491a39e20212f0b517`
- 工作树：`.worktrees/thread-stream-nav-branch`（分支 `feat/issue-251-thread-stream-nav-branch`）
- Slice 1 / 2 已通过验证：`pnpm tokens:check`、`pnpm run check:fast`、`pnpm storybook:build`、`pnpm ui:inspect`（双主题 v2 实拍零溢出零报错）。
- Slice 3：24 轮尾页、全轮目录、按需过程详情、历史 Markdown 封块、跨页查找、划词引用与 Codex 终态分叉已接入。按单轮窗口读取历史，不复制原生上下文。
- 40 万字符 / 100 轮隔离样本，Host 与实际 Codex 回读、浏览器翻页锚定、折叠命中和原生子线程已观测；[技术调研](s3-research.md#验收样本与可复核边界)记录输入与判据。

Slice 3 门禁：`pnpm tokens:check`、`pnpm run check`（含 `pnpm storybook:build`）及 `pnpm test` 通过；24 个既有测试文件、195 个用例通过。真实 Chromium 使用隔离 Host 和原生 Codex 历史，验证了翻页、折叠定位、划词引用、分叉与来源回跳。未验证连接在线模型后子线程的下一次生成；此前的设计签字不代替本切片人工验收。
