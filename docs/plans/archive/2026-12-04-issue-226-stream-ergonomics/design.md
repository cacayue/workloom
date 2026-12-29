# #226 设计说明：M1.4 对话流阅读增强、更改文件卡、进度轨与 7 类扩展骨架

## 1. 架构分层与 MECE 7 类扩展插槽

参考 T3 Code（安全边界与分块分派）、Orca（`sandbox=""` 惰性静态预览与统一卡片外壳）、Codeg（真实视口驱动的轮次进度轨与流中/终态分层），在不替换现有 `react-markdown` + `remark-gfm` + 单通道归约底座的前提下，为对话流建立可扩展槽位：

| 插槽 / 模块 | 职责与 M1.4 实装 | 后续扩展挂载点 |
| --- | --- | --- |
| `CodeBlock` (`code-block.tsx`) | 围栏代码统一容器：语言标签、复制原文、折叠、可选 `viewToggle` 槽位；S4a 挂语法高亮，S4b 挂 Mermaid，S4c 挂静态 HTML 预览 | 后续按需挂 PlantUML / JSON Charts，不改主流程 |
| `InlineFileChip` (`inline-file-chip.tsx`) | 拆分为路径解析器与胶囊外观组件；仅对可确认的明确文件/行号引用渲染芯片，无法确认退回普通行内代码 | 后续扩展分支、Issue、线程、引用来源芯片 |
| `TurnChangedFilesCard` (`turn-changed-files-card.tsx`) | 挂载在 Run 回复底部，默认折叠显示本轮成功工具调用报告的逐文件 `+N/-N` 摘要 | 轮次底部产物区后续承接 M1.5 EvidenceRef 入口 |
| `CardFrame` (`card-frame.tsx`) | 统一对话流卡片的边框、标题栏与间距外壳，不合并各卡状态机 | 复用给 M1.6 三域聚焦卡与 M3.1 决策/验收卡 |
| `TurnProgressRail` + `viewport-scroll-store.ts` | 基于真实滚动容器的轮次定位、离底未读提示、一键回底与按 `threadId` 锚点恢复 | 独立于侧栏未读态，不耦合消息渲染树 |

## 2. S1 后端逐文件 `fileChange` 契约

- **现状问题**：`apps/server/src/providers/codex/_internal/transcript.ts` 的 `fileCall` 将多个路径以 `", "` 拼入 `target`、多个 diff 以 `\n` 拼接，且 `packages/contracts/src/runtime/thread-read.ts` 的 `toolCallDetailSchema` 缺少逐文件数组。
- **契约扩展**：在 `toolCallDetailSchema` 中新增可选 `files` 字段：
  ```ts
  files: z.array(z.object({
    path: z.string(),
    kind: z.enum(["add", "modify", "delete", "rename"]).exactOptional(),
    additions: sequence.exactOptional(),
    deletions: sequence.exactOptional(),
  })).exactOptional()
  ```
- **映射与前端聚合规则**：
  1. Codex `fileCall` 遍历 `item.changes[]` 逐文件计算 `additions`/`deletions`，同步覆盖 live 与 history；
  2. 前端以 `runId` 归属、`toolCallId` 去重，仅汇总状态为 `completed` 的编辑类工具调用；
  3. 同一文件在同一 Run 多次编辑时累加工具报告行数；原生明细缺失时仅展示可得信息，不伪造 `0/0`；
  4. 口径声明：该卡表示**本轮工具调用报告的变更摘要**，不代表工作区最终 Git 净差（Turn Diff）。

## 3. 视口锚点与未读状态机（S3b）

- 按 `threadId` 维护 `{ anchorRunId: string | null; offsetTop: number; pinnedToBottom: boolean; hasUnreadBelow: boolean }`：
  - **贴底态（`pinnedToBottom = true`）**：距底 `< 50px`；新流式内容到达时保持贴底，`hasUnreadBelow = false`。
  - **离底态（`pinnedToBottom = false`）**：用户主动上滚离开底部即切换，停止一切自动追尾；新内容到达时仅置 `hasUnreadBelow = true`（不按 token 跳数）。
  - **切线程恢复**：离开线程时记录当前视口顶部可见的 `runId` 及相对偏移；切回时恢复锚点位置，不抢回底部。
  - **一键回底**：点击底部浮条平滑滚到底部，恢复 `pinnedToBottom = true` 并清零 `hasUnreadBelow`。

## 4. 安全与性能红线

- **内容安全**：
  - Markdown 正文恒定 `skipHtml`，永不执行内联原始 HTML；
  - `SafeMarkdownImage` 白名单保持不变，静态 HTML 预览不继承正文外网图片权限；
  - S4b Mermaid 禁用主动脚本与外链动作，流式期间不绘图，报错优雅降级源码；
  - S4c 静态 HTML 预览必须经 `DOMPurify`（`WHOLE_DOCUMENT: true`）净化，挂载在 `iframe sandbox=""`（禁 `allow-scripts`、禁 `allow-same-origin`、`referrerPolicy="no-referrer"` + 禁网 CSP），不桥接 Host。
- **流式性能**：
  - 重型渲染（Shiki / Mermaid / HTML 预览）全部按需懒加载且不逐 token 触发；
  - 历史 Run 保持 `memo` 稳定，流式增量仅更新活跃 Run 尾块，终态交接不重置读者已选的折叠/展开态。
