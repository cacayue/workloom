# D1–D6 全仓只读审查根因台账与证据分析

- **审查基线**：`milestone/m1.5` @ `d9c6c3ca`
- **审查执行**：`codex/gpt-6.2-sol`（`reasoningEffort: high`），6 个独立只读分片（D1–D6），零文件改动。
- **总体结论**：未发现有充分证据定为 P0 的问题；跨分片去重后，共锁定 **21 项 P1 实质风险**（业务源码 13 项、治理脚本 6 项、测试架构 2 项）、**6 项高/中优先级架构文档漂移**、**6 项可机械固化的隐性约定** 与 **4 大核心高风险测试盲区**。
- **与 [#265](https://github.com/cacayue/workloom/issues/265) 的边界**：前序 A/B/C 治理波次（`AGENTS.md`/技能发现面/手册瘦身/ADR 索引、Router 否定点名、`sync-skills` 占位保护、`delivery` `checksStatus: none`）由 `#265` 独立承接，本台账不重复立项。

## 一、业务源码去重实质风险（D2 Server + D3 Desktop + D4 Packages）

### P1 高优先级（13 项）

| 编号 | 归属 | 根因、失败条件与后果 | 源码锚点 |
| --- | --- | --- | --- |
| **B-P1-01** | Server + Contracts | **审批响应未绑定会话身份**：同一 Thread 重建 Codex 会话后请求编号从 0 复用，旧审批卡延迟提交会被误授给当前 Attempt。 | `apps/desktop/src/features/thread/runtime-request-card.tsx:35`、`packages/contracts/src/runtime/thread-contract.ts:92`、`apps/server/src/runtime/attempt-control.ts:125` |
| **B-P1-02** | Server | **单个原生 RPC 无回执堵死全局派发**：唯一消费循环串行等待无截止时间的会话建立与 `turn/start`，单进程挂起阻塞全部 Thread 新输入。 | `apps/server/src/runtime/runtime-host.ts:104`、`apps/server/src/runtime/run-dispatch.ts:145`、`apps/server/src/providers/codex/_internal/rpc-requests.ts:76` |
| **B-P1-03** | Server | **瞬时 SQLite 错误/defect 终止派发 fiber**：`claimNext`、`finishPreflight` 及认领后读库不在错误边界内，`Effect.catch` 不处理 defect，fiber 退出后已认领输入永不重试。 | `apps/server/src/persistence/sqlite.ts:17`、`apps/server/src/persistence/runtime/execution-store.ts:140`、`apps/server/src/runtime/runtime-host.ts:104` |
| **B-P1-04** | Server | **插话送达未知被当作可重发**：超时/断连全归类 `SteerUnavailable` 并清空 `targetRunId`，若原生已接收则原回合结束后会重复执行同一输入。 | `apps/server/src/runtime/attempt-control.ts:101`、`apps/server/src/persistence/runtime/queue-store.ts:104` |
| **B-P1-05** | Server | **回环 HTTP 缺统一 Host 校验**：写守卫可被无 `Origin`/`Sec-Fetch-Site` 请求绕过，Thread/Index SSE、Workspace Image 与 Attachment Content 未纳入读保护。 | `apps/server/src/transport/http/http-server.ts:30`、`apps/server/src/transport/http/write-guard.ts:13`、`apps/server/src/transport/http/attachments.ts:12` |
| **B-P1-06** | Server + Contracts | **无效 Provider 配置可保存成功却导致下次 Host 无法启动**（D2+D4 共证）：共享设置 Schema 将 `config` 视为 `unknown`，PATCH 漏跑驱动完整解码，刷新只探旧实例，重启装配失败阻塞 HTTP 监听。 | `packages/contracts/src/settings/server-settings.ts:26`、`apps/server/src/settings/settings-service.ts:59`、`apps/server/src/providers/driver-registry.ts:44` |
| **B-P1-07** | Server + Contracts | **局部设置字段损坏时保存无关偏好覆盖原配置**（D2+D4 共证）：字段级回退不置 `corrupt: true`，改主题等无关保存写回默认化对象并跳过备份路径，抹掉同组有效实例。 | `apps/server/src/settings/server-settings.ts:27`、`apps/server/src/settings/settings-service.ts:52` |
| **B-P1-08** | Server | **禁用 Provider 后运行层仍接受派发**：`refreshAll` 仅刷启动期实例，`findEnabled` 沿用旧 `enabled`，重启前仍消费被禁用实例。 | `apps/server/src/transport/http/routers.ts:25`、`apps/server/src/providers/provider-registry.ts:49` |
| **B-P1-09** | Server | **旧进程未确认退出仍可自动续跑**：进程清场失败只告警不向续跑资格传递结果，新旧进程可并发作用于同一工作区。 | `apps/server/src/process/provider-process-registry.ts:67`、`apps/server/src/runtime/runtime-host.ts:43` |
| **B-P1-10** | Desktop | **「同分支新建对话」可能沿用错误工作树**：按项目复用空草稿保留旧绑定，首发按草稿中旧 worktree A 而非源线程 B 提交。 | `apps/desktop/src/components/workbench/workbench-shell.tsx:315`、`apps/desktop/src/features/thread/draft-store.ts:107` |
| **B-P1-11** | Desktop | **续发结果未知时仅保留 `commandId` 未冻结原载荷**：重试重新推导投递/模型触发 Host 指纹冲突，清 ID 后再次提交可能重复执行。 | `apps/desktop/src/features/thread/use-conversation-controller.ts:234`、`apps/server/src/runtime/send-message.ts:8` |
| **B-P1-12** | Desktop | **终帧先于 HTTP 回执导致已结束续发卡在「排队中」**：迟到回执写入 `acceptedRun` 未与最新快照对账，输入器持续禁用后续发送。 | `apps/desktop/src/features/thread/use-thread-stream.ts:53`、`apps/desktop/src/features/thread/use-conversation-controller.ts:252` |
| **B-P1-13** | Contracts + Desktop | **`Project:Archived` 漏入 `launchRecovery` 锁死草稿**：归档项目明确拒绝首发却走 `retryOriginal` 保留 `pending`，阻止编辑、换绑与丢弃。 | `apps/server/src/runtime/workspace-git.ts:110`、`packages/contracts/src/runtime/thread-promotion.ts:10`、`apps/desktop/src/features/thread/draft-store.ts:181` |

### P2 次级风险（13 项）

- **Server（4 项）**：分支列表 GET 持久登记可写槽位绕过写守卫（`workspace-git.ts:91`）；隔离首发提交后解锁失败跳过派发唤醒（`launch-thread.ts:18`、`runtime-host.ts:286`）；定向清理缺失目录退回整仓 `worktree prune`（`workspace-git.ts:120`）；Codex 子进程继承完整 Host 环境且探测输出拼入状态快照（`launch.ts:63`、`status-probe.ts:67`）。
- **Desktop（5 项）**：`sendBlocked` 挡住运行中回合停止入口（`composer-action.ts:10`）；线程改绑后 Inspector 文件预览缓存未失效（`use-workspace-file.ts:8`）；分支/项目生命周期 Story 偏离生产 `ThreadSidebar` 与延迟草稿流（`workspace-branch-management.stories.tsx:187`、`project-lifecycle.stories.tsx:78`）；全工作台 Story 主题/语言被默认 fixture 覆盖（`story-transport.ts:65`）；热流刷新因 `onOpenDiff` 新引用破坏历史回合 `memo`（`transcript-reader.tsx:135`）。
- **Packages（4 项）**：SSE 回放合并制造跳号触发 Desktop 误判丢包全量重同步（`thread-event-bus.ts:37`）；自定义模型额外选项与 `interactionMode: "plan"` 通过受理校验却未被 Codex 适配器传递或拒绝（`codex-adapter.ts:162`、`policy-resolver.ts:16`）；设置回读把不透明 `providerInstances[*].config` 原样带入浏览器（`settings-service.ts:37`）；传输 Schema 混入 `.trim()` 且 `provider-core` 暴露无消费端口与孤立类型 `ProjectScript`（`provider-instance.ts:34`、`project-settings.ts:1`）。

## 二、`scripts/` 剩余门禁与取证风险（D5）

### P1 高优先级（6 项）

1. **S-P1-01｜`plan:archive` 未校验前置状态与主工作树**：`scripts/archive-plan.mts:9-27,58` 可将 `draft`/`in-progress` 直接标成 `code_status: merged`、`status: archived`。
2. **S-P1-02｜`sync-progress` 离线/在线完成口径分裂**：`scripts/sync-progress.mts:126-165,188` 面对主计划覆盖多切片时在线判 `verified`、离线判 `planned`，远端里程碑关闭还会跳过 `pending-verify` 槽。
3. **S-P1-03｜`check:fast` / `flow-context` 选择器盲区**（D5+D6 共证）：`scripts/flow-context.mts:36-38,168,218` 与 `scripts/check-fast.mts:38-55` 漏掉 `docs/plans/*.mts`、纯 SQL 迁移、`apps/server/scripts/verify-sqlite-migration.mts`、共享包下游测试与纯删除目标。
4. **S-P1-04｜`metrics:mutate` 隔离根可被透传 `--root` 覆盖**：`scripts/check-refactor-metrics.mts:91-101` 后置用户参数导致可写回原工作区，传绝对路径静默零目标返回 0。
5. **S-P1-05｜`delivery sync --cleanup` 凭本地分支判合入**：`scripts/delivery.mts:235-285` 本地领先远端即可通过 `--ff-only`/`--merged`，可能过早删除未推送切片且先删目录后删分支。
6. **S-P1-06｜`ui-inspect-live` 取证未绑定运行版本与目标 thread/run**：`scripts/ui-inspect-live.mts:27-65` 累加任意线程事件、仅验滚动总量非零，旧构建或无关活动可进入 `AWAITING_REVIEW`。

### P2 重点项与冗余合并

- `archive-plan`/`sync-progress` 写盘缺少原子续跑边界；`delivery start/sync/watch` 部分成功未反映在 JSON/退出码；`test-policy` C9/C10 仅验声明文本与直写形式（D5+D6 共证）；`conventions` 扫描范围窄于规则声明；`knip.jsonc` 预登记全部根 `.mts` 掩盖死文件；`markdown-links` 无条件去四空格行且漏 Setext 标题；`storyboard-build/governance` `verified/compliant` 超出实际证据；`ui-inspect` 复用输出目录残留旧 PNG/summary；`sync-skills` 增量覆盖残留上游已删文件；`workloom-router` `bench` 红线非零仍退出 0 且 daemon 启停缺串行身份核对；`dev.mts` 端口探活存在 TOCTOU 间隙。
- **合并机会**：合并 3 套 PLAN 解析与状态机；合并 3 套 AST import 提取与边判定；收紧 `design-tokens.mts` 无外部消费导出。

## 三、架构与产品文档漂移及术语漂移（D1）

- **高优先级漂移**：忙时拒绝与 Outbox 派发已过时（实际为 `thread_inputs` 持久化队列 + 插话）；`thread_events` 承载快照重建事实，不能按游标窗口裁剪。
- **中优先级漂移**：中断恢复说明滞后（现为收口旧 Run + 暂停不确定提拔 + `continuation.sourceRunId`）；桌面工作树管理超出“只切换与只读概览”；本机来源检查 ≠ 已认证会话/主体；堆叠图 WebSocket/Vue 已过时；Effect 边界已涵括 Host 编排与 `provider-core`；多驱动与原生 Skill 发现实装仅 Codex 且 `skills` 为空。
- **低优先级漂移**：总览“尚未实现”标签遮住已接线底座；C25 约定清单未列出 `persistence → runtime` 与 `runtime/transport → persistence`。
- **术语漂移（`docs/product/glossary.md`）**：`Run/Attempt/重试` 仍保留原 Run 加 Attempt 示例，缺 `ThreadInput` 与独立 `Archived` 条目；`PendingRequest` 与 `General` 需补 UI 别称。

## 四、测试代码现状、架构风险与 4 大覆盖盲区（D6）

- **资产全景**：全仓跟踪 `.test.*`/`.spec.*` 共 38 文件，根 Vitest 纳入 25 文件 / 195 静态用例；`apps/desktop` 0 断言测试 + 30 Story，严格遵守 ADR 0012。
- **架构风险（P1）**：
  1. `host-state-db.test.ts:26` WAL 归档用例先关闭最后连接导致已 checkpoint，漏拷 WAL 仍可通过；
  2. `execution-store.test.ts:54` 与 `runtime-store.test.ts:242` 串行双连接且未注入事务中途失败，不能证明锁竞争与回滚原子性。
- **架构风险（P2）**：C9 仅验声明不验收集；`runtime-host.test.ts:156` 恢复断言停在“第二次开始”；`app-server-client.stdio.test.ts:204` 依赖精确墙钟区间与数字 PID 清理。
- **4 大核心高风险盲区（按优先级）**：
  1. 生产迁移（v2/v3 → v4 原地升级保全）、事务回滚不发订阅通知；
  2. 真实 `guardWrite → oRPC → SQLite → SSE` 端到端接线、游标回放切实时流与断连释放；
  3. 进程清场与 Host 重启联合恢复（启动屏障防并发 Host/未退出旧进程）；
  4. 附件上传/认领失败与设置损坏/覆盖前备份的服务级读回。

## 五、经排除的关键疑点（不立项）

- 正常首发不是事务内调 Provider，ADR 0018 已退役 `outbox_dispatches`，`withWriteTx` 同步 `BEGIN IMMEDIATE` + 提交后通知成立。
- Stop ACK 不伪造取消终态；工作区文件读取与 Git argv 调用无常规路径穿越或 shell 拼接漏洞；v2→v4 迁移无删业务表。
- Desktop 切线程已有 `AbortSignal`/代次/EventSource 隔离；未出现断言测试回流，Story transport 复用真实 `outputSchema`。
- `packages/contracts` 与 `packages/provider-core` 依赖方向单向干净，无反向穿透。
