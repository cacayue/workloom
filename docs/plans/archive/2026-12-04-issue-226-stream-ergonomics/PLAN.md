---
type: dev-plan
issue: 226
milestone: M1.4
track: flow
status: archived
code_status: merged
verify_status: verified-l2-and-browser
prs: [235]
created_at: 2026-12-04
updated_at: 2026-12-04
---

# #226 M1.4 长回复阅读、文件芯片、更改文件卡、进度轨与分片富内容预览（m1.4-stream-ergonomics）

## 目标边界与授权

- **绑定 Issue**：父 Issue [#226](https://github.com/cacayue/workloom/issues/226)，子切片 [#227](https://github.com/cacayue/workloom/issues/227)（S1 后端逐文件契约）、[#228](https://github.com/cacayue/workloom/issues/228)（S2 UI 签字稿）、[#229](https://github.com/cacayue/workloom/issues/229)（S3a 正文与资源接线）、[#230](https://github.com/cacayue/workloom/issues/230)（S3b 视口与进度轨接线）、[#231](https://github.com/cacayue/workloom/issues/231)（S4a 代码语法高亮）、[#232](https://github.com/cacayue/workloom/issues/232)（S4b Mermaid 围栏图）、[#233](https://github.com/cacayue/workloom/issues/233)（S4c 惰性静态 HTML 围栏预览），归属 `M1.4` 能力槽 `m1.4-stream-ergonomics`。
- **范围**：复用现有 `react-markdown` + `remark-gfm` + `skipHtml` 底座与单通道增量同步，交付长回复复制与折叠、正文内联文件芯片、按 Run 汇总的本轮更改文件 `+N/-N` 折叠卡、左侧轮次进度刻度轨、离底未读提示、一键回底与切线程恢复阅读锚点；同时预留 MECE 7 类对话内容扩展插槽并分票交付代码语法高亮、Mermaid 围栏图与 `sandbox=""` 惰性静态 HTML 围栏预览。
- **非目标**：本轮更改文件卡不是工作区 Git 净差、Turn Diff、Checkpoint、回滚入口或终态 `EvidenceRef`；正文绝不执行原始 HTML/脚本；KaTeX 数学公式、音视频/PDF/Office/Notebook 预览与 PlantUML/JSON 图表已登记 [TODOS.md](../../../../TODOS.md) 延后；交互式 HTML/批注画布（M4.1）、终端与文件面板（M1.5）、子代理三域卡（M1.6）、插件验收卡（M3.1）保持原里程碑归属。
- **授权状态**：已获人工批准范围、更新台账、创建父子 Issue 并落盘计划包；后续代码实施、写测试、提交与推送须按切片另行确认授权。

## 设计与分析索引

- [design.md](design.md)（MECE 7 类插槽骨架、逐文件 `fileChange` 契约、阅读锚点状态机、安全隔离红线与分票边界）
- 架构基线：[03-workbench-and-tools.md](../../../architecture/03-workbench-and-tools.md#工具结果契约)、[ADR 0011](../../../decisions/0011-conversation-timeline-hot-switch-and-attachments.md)、[ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md)

## 开发前检查

1. **模块归属与过载适配**：
   - 逐文件变更明细结构定义在共享契约 `packages/contracts/src/runtime/thread-read.ts`，映射逻辑收敛在 `apps/server/src/providers/codex/_internal/transcript.ts`，不向 `runtime-store.ts` 扩散；
   - `apps/desktop/src/features/thread/conversation-stream.tsx`（378 行）与 `Threads.tsx`（393 行）接近 400 行阈值，新能力必须拆出独立模块（`code-block.tsx`、`inline-file-chip.tsx`、`turn-changed-files-card.tsx`、`turn-progress-rail.tsx`、`viewport-scroll-store.ts`、`card-frame.tsx`），不把渲染细节与视口状态继续堆入原文件。
2. **实现四选一**：沿用既有 `react-markdown` + `remark-gfm` 与 `use-thread-stream.ts` 单通道归约（**复用 + 扩展**），不整体切换 `streamdown`，不引入第二路事件流、轮询或第二份正文持久化。
3. **互斥阶段非法转换**：
   - 流式生成中禁止触发 Mermaid 绘图，且终态切回历史数据时不得重置读者主动选定的展开/折叠态；
   - 离底态禁止自动追尾抢滚动；线程内未读状态与侧栏“标为未读”严格分离；
   - 静态 HTML 预览恒定 `sandbox=""` 零脚本隔离，禁止升级为 `allow-scripts` 或继承正文外网图片权限。
4. **旧入口退役**：S3b 接通按线程阅读锚点与贴底状态机后，同切片移除 `Threads.tsx` 中单一 `followsTail` ref 裸控滚动逻辑；S3a 接入统一 `CodeBlock` 后移除 `MessageBody` 对 `<pre>` 的无控制裸样式，不留双轨开关。

## 实施步骤

1. **S1 · 逐文件 `fileChange` 契约与 Codex 映射（[#227](https://github.com/cacayue/workloom/issues/227)，`blockedBy: None`）**
   - 扩展 `toolCallDetailSchema.files` 并在 Codex `fileCall` 中逐文件保留路径、变更类型与增删行数，覆盖 live 与 history；
   - 验证：`pnpm run check && pnpm test`。
2. **S2 · 核心体验 UI 签字稿（[#228](https://github.com/cacayue/workloom/issues/228)，`blockedBy: None`，可与 S1 并行）**
   - 按 `workloom-ui-design` 交付 `CodeBlock`、`InlineFileChip`、`TurnChangedFilesCard`、`TurnProgressRail`、未读/回底浮条与 `CardFrame` 同构 TSX 及 Storybook 页级 Story；
   - 停在人工双主题签字闸门，签字后解除 S3 阻塞。
3. **S3a · 正文复制折叠、文件芯片与本轮更改文件卡接线（[#229](https://github.com/cacayue/workloom/issues/229)，`blockedBy: #227, #228`）**
   - 接入 `MessageBody` 复制/折叠/文件芯片与按 Run 聚合的 `TurnChangedFilesCard`，保住 `SafeMarkdownImage`、`MessageAttachments` 与 `RuntimeRequestCard`；完成 Desktop 4A 验收。
4. **S3b · 轮次进度轨与视口锚点状态机接线（[#230](https://github.com/cacayue/workloom/issues/230)，`blockedBy: #228`）**
   - 接入 `viewport-scroll-store`（按 `threadId` 记录锚点、偏移与贴底态）、离底未读提示、一键回底与 `TurnProgressRail`；用同一真实长线程完成 Desktop 4A 验收。
5. **S4a / S4b / S4c · 分片富内容扩展（[#231](https://github.com/cacayue/workloom/issues/231) → [#232](https://github.com/cacayue/workloom/issues/232) → [#233](https://github.com/cacayue/workloom/issues/233)，`blockedBy: #229`）**
   - 按「代码语法高亮 → Mermaid 围栏图 → `sandbox=""` 惰性静态 HTML 预览」顺序挂载到 `CodeBlock` 扩展槽位，每片独立走 UI 签字 → Dev 接线 → Desktop 4A 验收。

## 验收与坐标

- **规划基线**：`milestone/m1.4` @ `92364fb9`（2026-12-04）
- **验证命令**：日常内环 `pnpm run check:fast`；跨包/契约与收口 `pnpm run check && pnpm test`；桌面端固定走 4A（静态检查、Storybook 签字、离屏观测、实页验收），未经明确授权不新增或修改测试文件。
- **未决事项**：无（MECE 范围、更改文件卡口径、安全边界与分票顺序已全部锁定）。
