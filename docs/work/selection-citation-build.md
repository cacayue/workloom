---
milestone: M1.11
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/872
---

# 对话选文引用与批注 · 实施与集成

## 验收标准

- [x] 按[方案 A](../plans/2027-01-01-selection-citation/PLAN.md)先完成 P0，记录清理前基线、移除旧路径并核对保留行为。
- [x] [P1 交互候选](selection-citation-story.md)补齐异常、长摘录及恢复场景并获得人工签字。（用户确认 P1 提问与回答版及暖灰、古铜配色 B，授权正式开发）
- [x] P2–P6 按计划完成当前对话批注、发送恢复及逐条回源，在真实桌面与隔离 Host 独验。

## 执行步骤（Tasks）

- [x] 先 P0，验收后补齐 P1。签字前不接正式入口或 Host，清理中间态不单独发布。
- [x] 签字后按 P2 → P3 与 P4 → P5 → P6 推进，不跨线程汇总。

## 验收证据

### P0 清理前基线（Storybook `features-conversation--streaming-timeline`，1440×900 dark zh-Hans）

- 单段引用：选中「两份入账凭证的退款金额一致。」→ 点击旧「引用到输入框」→ `storedPrompt: "> 两份入账凭证的退款金额一致。\n\n"`，`storedChipDoc: null`，聚焦 `#message-input`，选区清空，DOM 尾部多出 2 个空 `<p>`。
- 多行引用（同条 run）：选中 `run-2` 全段 → 日期、模型切换、状态及空行均被逐行拼入 `> `（含 `> \n`）。
- 跨消息引用：从 `run-1` 拖选至 `run-2` → 连带代码块语言标识 `ts`、时间戳 `15:00`、状态及空行均被逐行拼入 `> `。
- 混合草稿（纯文本）：原草稿「请再核对一下：」→ 追加后 `storedPrompt: "请再核对一下：\n\n> 两份入账凭证的退款金额一致。\n\n"`，`storedChipDoc: null`。
- 混合草稿（含 `composerChip`）：原草稿 `{ prompt: "@refund.md 请检查", chipDoc: [file chip, " 请检查"] }` → 页面双写 `prompt` 与 `chipDoc`，手造分隔空段、引用段及尾部 2 个空段。
- 保留能力基线：普通复制（`Ctrl+C` → `"部分退款的金额如何校验？"`）、切线程选区恢复（切走清空，切回精确恢复）、旧草稿读写（`> 旧手写引用\n\n补充说明` 重载完整读回）。

### P0 清理与退出条件核验（仅本地，不单独合入或发布）

- 移除 [transcript-reader.tsx](../../apps/desktop/src/features/thread/transcript-reader.tsx) 的 `quote` 状态、旧 `selectionchange` 监听、底部按钮与 `onQuote` 接口。
- 移除 [Threads.tsx](../../apps/desktop/src/features/thread/Threads.tsx) 传入 `TranscriptReader` 的 `onQuote` 双写回调；保留 `reading-selection.ts`、普通 Markdown、线程复制与授权。
- 全仓无悬空调用后移除 [thread-controls.ts](../../apps/desktop/src/i18n/thread-controls.ts) 中英文 `quoteSelection` 文案。
- 退出复验：全仓 `rg` 残留检查 `NO_DANGLING_REFS`；`pnpm --filter desktop run typecheck` 通过；重建 Storybook 后在 `features-conversation--streaming-timeline` 确认旧按钮计数为 0，普通复制、切线程选区恢复、旧草稿读写正常；`features-thread-reference--in-conversation` 正常渲染，零 `pageerror`。

### P1 候选与静态检查

- 详见[P1 同构 Story 评审](selection-citation-story.md)（已按评审意见完成 `HistoryRetry` 按页加载与语义锚点返回修复，并复验删除/发送后顶部加载、无重复、无残留及窄屏长摘录滚动）。本轮未接正式新入口或 Host，未修改测试，未提交推送，未代签。
- `pnpm tokens:check`、`pnpm run check:fast`（conventions、storyboards、lint、knip、typecheck:desktop）、`pnpm storybook:build` 均退出码 0。
- 更新后静态评审目录：`artifacts/selection-comment/story-p1/`（旧壳 `artifacts/selection-comment/story/shell.html` 保留不动）。

### P2 契约交接

已核对 citation.ts、citation-source.ts、citation-projection.ts 与快照、SSE 路由。输入用实际 inputId，回答用根输入、messageId 与 revision；偏移基于原始正文 UTF-16。桌面通过 citationVersion: 1 协商。contracts 和 server 类型检查通过；桌面首次检查缺 Runtime:CitationInvalid 映射，交由 P3–P5 补齐。真实派发、重连及旧端往返待 P6 验证。

### P3–P6 桌面接入与验证

正式桌面已接入输入器、选区、草稿和历史回源。协议桩下验证同文第二处、提问引用、仅批注发送、队列编辑、归档与旧 Host 保护。正式高亮已改用共享配色，修正编辑器拦截点击的问题。协议桩不能验证真实派发与重启。

首次 verify 因六个未使用导出失败；移除五个内部导出和一个未使用函数后，治理、lint、Knip、类型、构建及 Storybook 六项均通过。测试 426/434，verify 仍为 FAIL。以 git archive 导出未修改的 ad46db7f3，复用安装依赖、独立解析基线工作区包，运行 server 项目：190/198，失败用例名与候选完全相同（五项 WorktreeUnavailable、两项预设与 Crew、一项文件边界）。保留原门禁，未改测试。本地日志在 artifacts/selection-comment/p6/ 下的 verify-first.log、verify-after-knip.log 和 base-server.log。

### P6 短对话独验 · 局部通过

固定 Web 桌面 index-DHaZixgU.js（dist-p6 与 verify 产物目录对比一致）连接本树隔离 Host、受控本地 Provider。首次仅普通对话，拖选受阻；改用 Chrome 鼠标拖选后，提问与回答批注、编辑删除、仅发送三条、三条独立 ID 落盘、同文第二处重启定位（4–14、31–41）、生成中限制、归档提问、刷新保留、排队一次送达均有读回。旧端三种队列覆盖返回 409。首次归档恢复后浮层未出现，刷新及再次恢复正常，保留首现。证据：.local/selection-citation-independent-20270101/answer-p6.html。尚不能外推到长对话、中断恢复、Electron 或外部模型。

### P6 长对话首败 · FAIL

100 轮、538,624 字符。第 95 轮两处及第 80、50、20 轮共五处批注；切线程重启，改 80、删 20。Provider 和数据库读回四条，前三处可定位。第四处第 50 轮 segment 返回 200，但桌面未加载目标页；停 Host 后恢复重试仍失败。保留 .local/selection-citation-independent-20270101/answer-long.html 及 long-thread.json 对应现场，前端负责修复后按原四条复验。首次进入提示能力不可用、刷新后正常，待核。队列编辑、离线草稿重连手动发送一次、旧端 SSE 与展开只读投影通过；不代表回执未知已验证。

### P6 回执与重试专项 · PASS

隔离 Host 受理批注后阻断 POST 响应，浏览器重启再核对显示已接收。原冻结片段与落盘一致，后续输入保留，受控 Provider 收到一次。另一次普通提问执行失败，显式重发后成功，保留首败和新草稿。未覆盖 Host 未受理或无法查询回执。证据：.local/selection-citation-independent-20270101/receipt-special/answer.html。

### P6 跨页复验 · 回源通过，返回位置待复验

index-D4u72Yg1.js 首次进入可批注，原四处回源与第 50 轮断线重试通过。返回时外层 scrollTop 保持 87513，但折叠提问内按钮从 y=462 移至 620。现场：.local/selection-citation-independent-20270101/crosspage-reverify/answer.html。index-YepAZLui.js 记录并恢复原按钮所属提问的内部滚动位置，桌面构建与类型检查通过，待同场景复验。

跨页版 verify 425/434：8 项服务端失败与原 HEAD 相同，另有 P15 5 秒超时，原限时单跑 4/4 通过。见 artifacts/selection-comment/p6/verify-crosspage.log。

### P6 折叠提问返回复验 · PASS

index-YepAZLui.js 在原隔离副本上逐条回源，第 95 轮两处同文、第 80 和 50 轮均定位正确。返回后四个按钮纵坐标依次保持 286、368、354、434 px。另复现原滚到底的条件，第 50 轮内层保持 158 px、外层 87601 px、按钮 y=374 px；断线后重试（502 → 200）返回也一致。证据：.local/selection-citation-independent-20270101/return-reverify/answer.html、positions.json、full-offset.json、offline-measures.json。混合引用、旧数据兼容与定位歧义另验。

### P6 混合发送通过，跨消息摘录首败

index-YepAZLui.js：正文、文件、线程引用和含 @ 的批注送达受控 Provider，线程索引只读，未触发委派；技能名摘录未产生执行点名。归档只读、手写引用、生成中和结束后入口通过。撤销来源后快照保留，404 可重试；不等于同源重排或歧义定位。跨消息 Copy 和 Quote 混入 11:28 AM、Done· 0 seconds，见 .local/selection-citation-independent-20270101/mixed-independent/answer.html。index-B66n8iof.js 改为仅收集选区相交的正文，消息间空行分隔，类型检查通过，待复验。

### P6 跨消息与旧数据复验 · PASS

index-B66n8iof.js 在原选区复制出两段正文，引用草稿没有时间或运行状态。跨过已发批注卡片时，两种操作均排除了卡片意见。单条、生成中与归档只读复制通过。旧版 ad46db7f3 桌面和 Host 实写一问一答及纯文本引用草稿，同源同隔离库升级后历史、草稿可读，追加文字刷新后保留，受控 Provider 收到引用及补充说明。证据：.local/selection-citation-independent-20270101/excerpt-reverify/answer.html。剩余同源改版场景使用独立副本准备数据，单列结论。

### P6 同源改版与最终检查

在一次性隔离库副本中保持消息身份，版本 1 → 2，使用正式 Web 桌面 index-B66n8iof.js 与真实隔离 Host。唯一上下文从偏移 5 移到 14，正确高亮；偏移 5、32 两处同文且上下文相同，提示无法唯一定位；无匹配提示来源已改变或缺失。后两项均未误高亮，三项批注与基线相同。唯一与重复场景的 Host JSON 为按相同条件重建后读回。见 .local/selection-citation-independent-20270101/version-special/answer.html，汇总见同级任务目录 delivery.html。

功能独验通过，范围为 Web 桌面、真实隔离 Host 与受控本地 Provider，不涵盖 Electron 原生壳、外部模型或 MCP 按需读取。首次交付前 verify 失败，当时保留 verifying：6 项工程检查通过，测试 425/434。8 项服务端失败与 ad46db7f3 基线相同，另有 P15 增量诊断在全量运行中再次超过 5 秒，此前单跑通过。详见 artifacts/selection-comment/p6/verify-excerpt.log。

### #872 交付复验 · PASS

同一组 8 项服务端用例在 Git 仓内临时目录复现失败，在仓外临时目录下基线和候选均 8/8 通过。仓外 TMPDIR、6 核亲和性下运行 pnpm run verify，6 项工程检查及 434/434 测试通过，P15 保留原 5 秒限制。日志：artifacts/selection-comment/p6/verify-872.log。功能证据与受控环境范围见上文。
