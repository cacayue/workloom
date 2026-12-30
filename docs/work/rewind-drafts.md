---
milestone: M1.11
feature: bugfix
status: done
ref: https://github.com/cacayue/workloom/issues/787
---

# 撤销消息时保留当前输入并支持找回原稿

## 验收标准

- [x] 从正式会话撤销未派发消息：空白框回填；已有输入和附件时保留当前内容，可从查看草稿找回原消息及引用，切换和重开不丢稿、不重复发送。
- [x] 阅读时无常驻草稿提示；发送、未知和待重试时可查阻塞原因。取消或首次拒绝无多余副本，结果未知再被拒时保留一份恢复副本。

## 执行步骤（Tasks）

- [x] 独立验真正式入口和恢复分支，运行 pnpm run verify，归档证据。
- [ ] 合入 M1.11。

## 验收证据

关联 [A2 #743](conversation-rewind.md)，仅交付桌面草稿交互，不改变 Host 回退范围和原人工终审。开发证据见原单 2026-12-29 记录。

### 2026-12-30 独立验真：未通过验收，必验旅程未触发

- 候选 `63e716d4`，基线 `fdb86d90`；验真开始时 HEAD 为候选且工作树无差量。`pnpm run verify` 退出 0：6 项检查通过，43 个测试文件、436 项测试通过。完整[门禁日志](../../.local/verification/63e716d4/independent-787/verify.log)。P4 索引已封存，不新增样本。
- **NOT_TRIGGERED · 未派发消息撤销**：期望从正式会话撤销已取消、未派发的消息并核对原稿。隔离真实 Host 使用仓库受控 Provider，首轮保持运行；正式桌面入口排队“A 等待撤销原消息”，再点“Remove from queue”。同轮只读数据库显示输入 `f796acb6-a745-42af-85b9-61989ec14b5c` 为 `cancelled`，无关联 Run；页面不再显示该输入，未出现撤销入口，刷新后仍如此。请求记录中撤销请求为 0。该初态没有形成目标的可撤销会话轮，不能判断撤销行为或据此断言产品缺陷。[画面](../../.local/verification/63e716d4/independent-787/cancelled-queue.png) · [请求](../../.local/verification/63e716d4/independent-787/controlled-requests.json) · [只读数据库摘录](../../.local/verification/63e716d4/independent-787/controlled-readback.json)。
- **首个未达前提**：第一套受控驱动将首轮停在启动中，第二条输入未形成队列；调整驱动时序后才形成上述队列。该情况是夹具时序问题，不是候选产品 FAIL。未观察到可归因于本次变更的产品首败。
- **UNVERIFIED · 完整草稿旅程**：空白回填、已有输入与附件/引用的保存交换、切换与重开持久化及不重复发送，均未进入目标撤销动作，不能判通过。需要由验真人或 Host 负责人提供可经正式入口操作、带已取消 Run 且未派发的隔离初态，并在同一候选、同实例下补做画面和持久化读回。
- **UNVERIFIED · 已派发异常**：发送中、未知、待重试阻塞，以及取消、首次明确拒绝、未知后拒绝和文件部分失败，尚未在正式入口及同轮持久化读回；受控模拟也尚未执行。需要准备可控回执的隔离场景后逐项补验。
- **Story 局部观察**：`design-only-conversationrewind--blocked-retry` 聚焦撤销后可见待重试原因及定位入口；`--executed` 打开确认框后取消可关闭；`--draft` 点击后保留编辑内容并展示模拟草稿副本。仅证明指定组件状态，不证明真实 Host 副作用或草稿持久化。[阻塞画面](../../.local/verification/63e716d4/independent-787/story-retry-focus.png) · [草稿画面](../../.local/verification/63e716d4/independent-787/story-draft-result.png)。
- 环境：第二套受控 Host `127.0.0.1:42755`、桌面代理 `127.0.0.1:52756` 的健康接口均为 200，实例 `a1423c5e-285d-41a1-b5eb-8ff65acaf415`、构建 `dev-a1423c5e-285d-41a1-b5eb-8ff65acaf415` 一致；隔离库 28 项迁移与候选目录一致。受控 Provider 不连接真实账号，也不证明真实 Codex 行为。A2 #743 真实账号终审不在本轮范围。
- **结论：BLOCKED / UNVERIFIED，不满足 #787 独立验真收口条件。** 验收条款和工作项保持开放；由 Host 负责人协助准备上述初态，验真人补完正式入口及受控异常后再按原条件裁决。

### 2026-12-30 续验：独立验真通过

保留上面的首轮记录；本轮按用户授权离线准备本任务隔离库，不再以取消队列代替已取消会话轮。候选仍为 `63e716d4`，复用首轮同候选 L2：6 项检查、43 个测试文件、436 项测试通过。真实 Host 和桌面代理使用独立端口、数据目录及浏览器配置，未连接真实账号。

- **PASS · 空框**：真实 Host 快照确认线程空闲、无 queued，末条用户输入及关联 Run 为 cancelled，目标无派发尝试；从正式页面点 Undo，原稿回填，刷新仍可编辑。撤销前后快照从两轮变一轮，本次仅有一次 unsent 撤销请求、无发送请求。[初态](../../.local/verification/63e716d4/independent-787/empty-before.json) · [结果及请求](../../.local/verification/63e716d4/independent-787/empty-result.json) · [撤销后快照](../../.local/verification/63e716d4/independent-787/empty-after.json)。
- **PASS · 当前稿、附件和引用**：另一隔离库同样核对合法初态，原稿 A 含引用和 `original-a.txt`；用户在正式页面输入 B 并上传 `current-b.txt` 后撤销。B 和附件保留；查看草稿显示 A、引用及 A 的附件。交换后切到引用来源再返回、刷新，A 的引用和附件与保存的 B 及其附件均从浏览器存储读回；两个文件内容经同实例 Host 读取为 200。请求记录仅包含附件上传和一次 unsent 撤销，无发送。受限于隔离环境无已登录 Provider，页面提示无法校验引用，引用芯片和所属内容仍可读。[初态](../../.local/verification/63e716d4/independent-787/rich-before.json) · [操作及存储读回](../../.local/verification/63e716d4/independent-787/rich-journey.json) · [查看草稿](../../.local/verification/63e716d4/independent-787/rich-view.png) · [刷新画面](../../.local/verification/63e716d4/independent-787/rich-reload.png) · [撤销后快照](../../.local/verification/63e716d4/independent-787/rich-after.json)。
- **PASS · 客户端重开**：独立持久浏览器配置中撤销并交换草稿后关闭整个浏览器上下文，再以同一配置重新启动，手选原线程；A 位于输入框，B 和 `reopen-b.txt` 在另一份草稿中。该轮无发送请求。[关闭前后数据](../../.local/verification/63e716d4/independent-787/reopen-result.json) · [重开手选画面和读回](../../.local/verification/63e716d4/independent-787/reopen-selected.json)。
- **PASS · 引用和两份附件随客户端重开**：再以新隔离库和持久浏览器配置执行完整撤销、交换、关闭和重开；手选原线程后，A 的引用芯片与 `original-a.txt`、保存的 B 与 `rich-reopen-b.txt` 同时可见且存储归属一致。两份文件均由同实例 Host 读回 200；该轮仅上传 B 和发起一次 unsent 撤销，未发送消息。Host 与桌面代理实例 `c8431679-19df-4000-9516-940d366680e5` 一致，隔离库 28 项迁移与候选一致。[初态](../../.local/verification/63e716d4/independent-787/rich-reopen-before.json) · [重开画面和存储](../../.local/verification/63e716d4/independent-787/rich-reopen-result.json) · [画面](../../.local/verification/63e716d4/independent-787/rich-reopen-result.png) · [撤销后快照](../../.local/verification/63e716d4/independent-787/rich-reopen-after.json)。
- **PASS · 回执期间编辑**：隔离真实 Host 的 unsent 撤销返回 200；通过路由暂缓向页面交付该真实响应，在此期间输入 C。交付响应后 C 仍在输入框，原稿恰一份存于草稿，Host 快照只剩先前一轮。[结果](../../.local/verification/63e716d4/independent-787/late-result.json) · [Host 读回](../../.local/verification/63e716d4/independent-787/late-after.json)。
- **PASS · 已派发受控异常**：Playwright 路由仅模拟已派发快照、预览和撤销回执，浏览器草稿初态独立；阅读态无常驻草稿提示。发送中、未知、待重试分别给出阻塞原因；待重试定位到对应输入。确认框取消和首次 blocked 均无额外草稿；500 未知后再 blocked 保留一份原稿，不报成功；模拟存储配额失败未发撤销，恢复存储后可继续。选择文件恢复并返回 `files_failed` 时显示文件未恢复告警及查看草稿。此组证明桌面响应与本地草稿，不证明真实 Provider 或 Host 文件回退。[阻塞与定位](../../.local/verification/63e716d4/independent-787/continuation-blockers-locate.json) · [取消、拒绝及未知](../../.local/verification/63e716d4/independent-787/continuation-route-results.json) · [保存失败](../../.local/verification/63e716d4/independent-787/continuation-save-retry-results.json) · [文件部分失败](../../.local/verification/63e716d4/independent-787/files-failed-proper.json)。

**裁决：M1.11 #787 独立验真 PASS，工作项转 done。** 首轮夹具未达前提和本轮 SQLite 触发器函数、外键导致的离线准备失败均已保留；事务未提交，不是产品首败。本轮未发现候选产品首败。合入 M1.11 仍为单独交付动作；A2 #743 真实账号终审不在本轮范围。
