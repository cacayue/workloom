---
milestone: M1.10
feature: run-details
status: done
ref: https://github.com/cacayue/workloom/issues/578
---

# 对话洞察 C：采集、持久化与授权读取

[实施计划 C](../plans/2026-12-25-conversation-insights/PLAN.md#c--采集与读取契约providerhost按-b-的单项结论推进) · [B 的实测准入和反例](conversation-insights-b.md#c-按这张表接线)。在 #564 工作树接续 `e46b2d79`，C 为独立本地工作项。

## 验收标准

- [x] Codex 累计、Pi 会话统计、ACP prompt 终态各按原生口径记录。窗口与用量分开；只有可确认归属的原生压缩生命周期才可见。无稳定发送边界不采集请求组成。
- [x] 重投、断线、重启不重复计算，乱序不刷新旧值。切项目、撤权、删除不可读；采集故障不阻断执行，并明确留下缺口。新增数据、日志和响应不含正文。

## 执行步骤（Tasks）

- [x] 用独立 Provider 事件采样；Host 核对会话和 Attempt 所属的线程，异步限量写入。
- [x] 从现有本地线程认证扩展分页读取，沿用旧用量和运行详情。
- [x] 以隔离 Host 读回三路实际 Provider 数值、迁移、写入故障、读权限和恢复。

## D 如何取数

使用已有桌面 oRPC 客户端的 `runDetails.insights`，即 [POST /api/run-details/insights](../../packages/contracts/src/runtime/conversation-insights.ts)。传 `{threadId, projectId}`；通用线程传 `projectId: null`。默认 50 条，最多 100 条；`entries` 按 Host `seq` 倒序，传回 `nextBefore` 作为 `before` 翻历史。每次请求按当前权限重读，无服务端响应缓存。切项目、换线程、收到 401/404 时丢弃旧读数；重连从首页取当前窗口。数据仍在排队时返回 `recording_pending`，结算后可重读，不重发 prompt。

- **窗口**：`latestWindow` 不随历史翻页变化。只有 `used` 和 `capacity` 同时可用才画占用率；`used: null` 不回填先前读数。与 `latestAttempt.generation` 不同，或采样明显早于当前操作时，标最近观测时点，不标当前轮。窗口为会话级，不能据此生成 Run 归属。模型、会话代次、来源口径变化或缺页时断开比较。
- **用量**：按 `sample.runId` / `sample.attemptId` 取 Attempts，不按时间配对。看 `coverage`、`reason` 和 `counts`；`counts: null` 表示无可报告用量。Codex 的缓存读已含在 input；Pi 与 ACP 的缓存读单列。读取模型不算费用、不把总量当窗口，也不从父线程合计扣算成员用量。
- **压缩**：`kind: "compaction"` 按原生生命周期键读同一事件。Codex 记录同 item 起止，重算窗口标估算；Pi 只记录有原生条目键的成功完成，随即给出占用未知。ACP 不生成压缩事件。三个来源都不返回请求组成、末次请求快照或压缩节省量。
- **缺口**：`collector_loss` 表示乱序、写入或队列丢样，`retention` 表示所取历史已裁剪，`attempt_unobserved` 表示保留期内已结束的 Attempt 没有可读采集记录。断线后同一进程已观察到的累计可作为基线；重新打开进程不跨代求差，Codex 对恢复后首个无法排除重发的窗口不刷新。相同 Attempt 的采集记录只接受更晚的源序号，不能累加重投记录。

[独立 SQLite 增量迁移](../../apps/server/drizzle/20261225025954_conversation_insights/migration.sql)沿用业务库版本 17，新建两张表，不重写旧会话。每线程最多 1,024 条、保留 30 天，随线程删除；到期立即从查询剔除，后台分批物理清理。Host 采集队列最多 256 条、正常每批最多 16 条；繁忙写锁不等待，业务写入不依赖采集是否成功。历史业务表的用量和原 `/api/run-details/query` 不变。

## 验收证据

2026-12-25 · 复用 A 的合成项目及 B 的获准 CLI 身份，新建隔离 Host、会话与本地数据库。证据在 `~/.local/share/agent/artifacts/Workloom/run-details/c/`。

| 正式 Host 路径 | 工具轮读回 | 同次最后窗口 |
| --- | --- | --- |
| Codex 0.180.0 | input 42,579、output 37；cacheRead 41,692 已含在 input。首轮缺基线只返回部分，旧 Attempt 用量仍为原口径 | 21,329 / 258,400；原生活动窗口 |
| Pi 1.11.0 | input 154、output 38、cacheRead 5,195、cacheWrite 0；缓存与原生 input 分项 | 2,715 / 272,000；Pi 原生估算 |
| Antigravity 1.6.4 / ACP v1 | prompt 终态 input 5,359、output 557、cacheRead 22,473；窗口未参与求和 | 14,237 / 1,048,576；会话窗口 |

- `host-{codex,pi,acp}.json`：真实纯问答及读文件工具轮成功，重复命令命中原回执、重读不增加采集记录；历史分页不重复，重启前后 JSON 读回一致。错项目和撤权（含异步授权后的最后一刻收回）均 404，错凭据 401，响应 `private, no-store`；测量关闭仍可读旧运行详情。
- `host-codex.json`：采集表注入拒绝写入后真实模型仍完成回复，读回保留既有样本并返回 `collector_loss` / `attempt_unobserved`；撤掉故障后恢复采集。删除该隔离线程返回 200，查询 404，采集表归属行归零。新增样本未发现专用测试提示、工具文件名、文件内容或凭据；导出的响应只含数值、范围及来源。
- `storage.json`：从 A 的 v17 隔离数据库只读备份升级，旧线程、Run、Attempt、流事件及既有用量行数不变，外键核对通过。重复、乱序窗口四次投递只落两条，后到的旧序号未覆盖最新；同 Attempt 四次用量投递只留新末值。注入竞争写锁时采集送写立即返回并留缺口；超队列与超 1,024 条均可见缺样，过期窗口不读出，子线程窗口由自己的线程查询。
- `native-codex.json`：用真实 CLI 通知走 C 的解码和投影。原生中断未刷新窗口，显式重试只报有依据的部分差；同 item 的压缩起止均记录，24,814 / 258,400 为压缩重算估算，续问恢复普通口径；没有节省量字段。
- `native-pi-reference.jsonl`：沿用 B 的隔离压缩设置，Pi 1.11.0 用真实 RPC 成功压缩；C 的只读扩展报告稳定条目键。压缩前 2,826 / 272,000，成功后占用未知、容量 272,000；会话累计量增加 543 Token，不能计入续问或当作节省量。两组较短历史的真实拒绝均没有 C 压缩事件，记录在 `native-pi-two-turn-rejection.json` 与 `native-pi.json`。正式 Host 验证了窗口和用量；成功压缩经原生隔离入口取证。
- 首次测试保留在 `test-first-failure.log`：增量表试改业务库版本 18 时，两个 v17 兼容断言失败。迁移改为只增表并保留 v17 后，根 `pnpm run check` 全部六项通过，`pnpm test` 43 个文件、434 项通过，未更改测试。C 实现与自验交付，里程碑独立验真仍为 verifying。

## 2026-12-26 独立复核（[归档与候选](m1.10-track-b-final.md)）

首次按标题误入同名 Pi，按实际线程重核：Codex 输入 22,717 含缓存 22,406，Pi 输入 344 另计缓存 3,938，ACP 输入 5,359。重启两次一致，五页 20 条无重复，错项目 404。乱序、撤权删除、采集失败标缺口及敏感字段沿用原专项。
