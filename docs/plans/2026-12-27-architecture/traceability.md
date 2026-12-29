# 从用户结果定位改造切片

[总计划](PLAN.md) · [20 类观察与处置](survey.md) · [决策](decisions.md) · [验收](acceptance.md) · [迁移与退回](migration.md)

编号沿用 70118746 能力研究和 4cdfecde 产品推演。下表为回归影响索引，批次是首要核查者，不表示每项都要重写。按意图找 C 编号，再从机制表找现有文件、批次和反例。

从故障开始时，先按 A 编号找主责。例如 A01 对应 M19 的答复，A02 横跨 M09 的线程建立和 M12 的历史截止，A29 对应 M02 与 M41 的迁入和恢复。P3.1a、P3.2a 先核外部动作，b 段再处理其余写入。下表保留原有 166 条直接关联；新增反例不重复计作新能力。

## 12 类意图与 46 项能力

- I01  守护宿主进程与数据升级迁入：C01、C02
- I02  定制壳环境与修复本地设置：C03、C04、C05
- I03  绑定与切换代码工作区：C06、C07、C08、C09
- I04  浏览、查找与对比工作区原件：C10、C29
- I05  编排待发送上下文（草稿/附件/引用/命令）：C11、C12、C13、C14
- I06  受理输入、插话与管理执行队列：C15、C16、C17、C18、C19、C20
- I07  控制在途执行与人机裁决：C21、C22、C23
- I08  阅读、定位、分叉、导入与处置对话历史：C24、C25、C26、C27、C28
- I09  审计运行事实、会话洞察与用量费用：C30、C31、C32、C33
- I10  管理驱动实例、登录探测与目标协商：C34、C35
- I11  定义、复用与辅助生成执行模板：C36、C37、C38
- I12  委派成员协作、共享底稿与采纳成果：C39、C40、C41、C42、C43、C44、C45、C46

共享的十组操作：切换、编排、提交、队列、控制、裁决、历史、检视、处置、配置。操作相同不代表权限相同。原 46 项静态推演分为 17 项可对应、24 项附条件、5 项待补设计（C23、C25、C28、C32、C34）；这是历史分类，不是验收通过数。

## 44 类机制与 166 条直接关联

| 机制 | 批次 | 能力 | 基线入口 | 移除反例 |
|---|---|---|---|---|
| M01 宿主启动与退出 | P0 | C01 C02 | [host.mts](../../../apps/desktop/electron/host.mts) | 关闭窗口后进程归属不明 |
| M02 安装升级与数据迁入 | P0 | C02 | [README.md](../../../apps/desktop/README.md) | 换版丢失原入口或历史 |
| M03 窗口导航与焦点 | P1.2 | C03 C04 C11 C40 | [workbench-shell.tsx](../../../apps/desktop/src/components/workbench/workbench-shell.tsx) | 返回时错位或操作错误线程 |
| M04 语言主题与偏好应用 | P1.2 | C04 | [start.ts](../../../apps/desktop/src/i18n/start.ts) | 重开后偏好失效 |
| M05 草稿与待确认版本 | P2.1 | C11 C12 C15 C17 C18 C19 C41 | [draft-store.ts](../../../apps/desktop/src/features/thread/draft-store.ts) | 迟到回执清除新稿 |
| M06 结构化编辑和点名 | P2.2 | C12 C13 C14 C15 C35 C39 | [tiptap-composer.tsx](../../../apps/desktop/src/features/thread/tiptap-composer.tsx) | 同名成员发生误派 |
| M07 阅读锚点和页切换 | P2.1 | C11 C24 C25 C30 | [transcript-reader.tsx](../../../apps/desktop/src/features/thread/transcript-reader.tsx) | 旧页查找后无法回到原处 |
| M08 检查器页签与来源 | P2.2 | C10 C29 C40 C45 | [right-panel-store.ts](../../../apps/desktop/src/stores/right-panel-store.ts) | 切线程时串读文件 |
| M09 线程身份与生命周期 | P3.1 | C07 C11 C15 C16 C25 C26 C27 | [thread-read-store.ts](../../../apps/server/src/persistence/runtime/thread-read-store.ts) | 归档与收尾无法区分 |
| M10 可见历史与来源 | P3.2 | C24 C25 C27 C28 C32 C44 | [conversation-store.ts](../../../apps/server/src/persistence/runtime/conversation-store.ts) | 解绑后原文不可读 |
| M11 索引和线程增量 | P2.1 | C11 C24 C26 C27 | [thread-event-bus.ts](../../../apps/server/src/runtime/thread-event-bus.ts) | 断线丢变更或重发 |
| M12 引用范围与历史截止 | P3.2 | C13 C25 C32 C44 | [thread-reference.ts](../../../apps/server/src/persistence/runtime/thread-reference.ts) | 引用后新消息泄露 |
| M13 运行事实查询 | P3.1 | C30 C31 C32 | [run-query.ts](../../../apps/server/src/persistence/runtime/run-query.ts) | 三入口解释不同 |
| M14 用量与观测聚合 | P3.2 | C30 C33 | [usage-report.ts](../../../apps/server/src/persistence/runtime/usage-report.ts) | 费用和缺失混淆 |
| M15 检查点和差异版本 | P2.2 | C29 | [git-diff-summary.ts](../../../apps/server/src/runtime/git-diff-summary.ts) | 旧轮差异被当前文件替换 |
| M16 受理指纹与回执 | P3.1 | C12 C15 C17 C18 C20 C22 C39 C41 | [runtime-store.ts](../../../apps/server/src/persistence/runtime/runtime-store.ts)、[execution-store.ts](../../../apps/server/src/persistence/runtime/execution-store.ts)、[orchestration-facade.ts](../../../apps/server/src/runtime/orchestration-facade.ts) | 重连重复受理 |
| M17 队列与插话 | P3.1 | C17 C19 C20 C22 C41 | [queue-store.ts](../../../apps/server/src/persistence/runtime/queue-store.ts) | 排队与已送达混淆 |
| M18 派发与尝试终态 | P3.1 | C15 C17 C20 C21 | [run-dispatch.ts](../../../apps/server/src/runtime/run-dispatch.ts) | 外发结果未知时重复执行 |
| M19 审批与控制 | P3.1a | C20 C21 C23 C42 C43 | [attempt-control.ts](../../../apps/server/src/runtime/attempt-control.ts) | 旧请求控制新执行 |
| M20 重启与续跑判定 | P3.1 | C22 | [execution-store.ts](../../../apps/server/src/persistence/runtime/execution-store.ts) | 自动重启越过用户停止 |
| M21 实时输出与检查点 | P3.2 | C24 | [live-stream-hub.ts](../../../apps/server/src/runtime/live-stream-hub.ts)、[message-recording.ts](../../../apps/server/src/runtime/message-recording.ts) | 用户看不到在途内容 |
| M22 可信主体与撤权 | P1.1 | C23 C24 C27 C28 C30 C31 C32 C33 | [write-guard.ts](../../../apps/server/src/transport/http/write-guard.ts)、[agent-run-details.ts](../../../apps/server/src/runtime/agent-run-details.ts)、[server.ts](../../../apps/server/src/transport/run-details/server.ts)、[http-server.ts](../../../apps/server/src/transport/http/http-server.ts) | 入口可绕过权限 |
| M23 项目与检出绑定 | P3.1 | C06 C07 C08 C09 C10 C15 C29 C39 | [workspace.ts](../../../apps/server/src/runtime/workspace.ts) | 任务写入错误工作树 |
| M24 文件路径和读取范围 | P3.2 | C06 C10 C12 C13 C29 C45 | [workspace-file-guard.ts](../../../apps/server/src/runtime/workspace-file-guard.ts) | 读取越界 |
| M25 附件持有与认领 | P3.2 | C12 | [attachment-store.ts](../../../apps/server/src/runtime/attachment-store.ts) | 重试丢附件或重复占用 |
| M26 设置校验与保存 | P0 | C04 C05 C34 C36 | [settings-service.ts](../../../apps/server/src/settings/settings-service.ts)、[storage.ts](../../../apps/server/src/settings/storage.ts) | 无效配置覆盖可用设置 |
| M27 驱动种类与实例可用性 | P1.3 | C14 C17 C28 C33 C34 C35 C36 | [provider-registry.ts](../../../apps/server/src/providers/provider-registry.ts) | 离线实例被当作可运行 |
| M28 原生会话与租约 | P1.3 | C14 C17 C26 C34 | [session-manager.ts](../../../apps/server/src/runtime/session-manager.ts) | 关闭尝试误杀复用会话 |
| M29 进程占用与孤儿核对 | P3.1 | C01 C08 C09 C21 C22 C39 C43 | [provider-process-registry.ts](../../../apps/server/src/process/provider-process-registry.ts) | 冲突写者并行 |
| M30 权限模式协商 | P1.3 | C17 C23 C35 C39 C41 C42 | [policy-resolver.ts](../../../apps/server/src/runtime/policy-resolver.ts)、[permission-policy.ts](../../../apps/server/src/runtime/permission-policy.ts) | 只读委派获得写权 |
| M31 预设和团队配置 | P2.2 | C35 C36 C37 C38 C39 | [execution-presets.ts](../../../apps/server/src/runtime/execution-presets.ts) | 调用时无法确定采用版本 |
| M32 委派身份与复用 | P3.1 | C39 C40 C41 C42 C43 C45 C46 | [orchestration-facade.ts](../../../apps/server/src/runtime/orchestration-facade.ts) | 重复派发或错认成员 |
| M33 共享底稿与修订 | P3.2 | C44 | [board-store.ts](../../../apps/server/src/persistence/runtime/board-store.ts) | 并发修改相互覆盖 |
| M34 成果消费与处置 | P3.1 | C45 C46 | [delegation-store.ts](../../../apps/server/src/persistence/runtime/delegation-store.ts) | 读过误当采用 |
| M35 Agent 会话与工具范围 | P1.1 | C32 C39 C42 C44 | [mcp-session-registry.ts](../../../apps/server/src/mcp/mcp-session-registry.ts) | 旧令牌或角色越权 |
| M36 Git 操作与隔离 | P3.1 | C06 C08 C09 C29 C39 | [workspace-git.ts](../../../apps/server/src/runtime/workspace-git.ts) | 分支和独立检出语义丢失 |
| M37 历史导入与缺口 | P3.2 | C28 | [history-import.ts](../../../apps/server/src/runtime/history-import.ts) | 补缺静默覆盖已确认历史 |
| M38 菜单与快捷键 | P1.2 | C03 | [menus.mts](../../../apps/desktop/electron/menus.mts) | 原生入口不可用 |
| M39 本机 CLI 发现与查询 | P0 | C31 | [server.ts](../../../apps/server/src/transport/run-details/server.ts) | 命令行无法连接正确实例 |
| M40 输入重试和来源绑定 | P3.1 | C18 | [use-turn-retry.ts](../../../apps/desktop/src/features/thread/use-turn-retry.ts) | 重试错误输入 |
| M41 持久化迁移与恢复 | P0 | C01 C02 C05 | [host-state-db.ts](../../../apps/server/src/persistence/host-state-db.ts) | 升级后状态不可恢复 |
| M42 运行详情阅读与刷新 | P2.1 | C30 | [run-inspection.tsx](../../../apps/desktop/src/features/thread/run-inspection.tsx) | 无新序号时详情保持过期 |
| M43 工作区技能发现 | P1.3 | C13 C36 | [workspace-skills-refs.ts](../../../apps/server/src/runtime/workspace-skills-refs.ts) | 无法按工作区解析技能 |
| M44 自动标题与手工命名防覆盖 | P3.1 | C16 | [thread-title.ts](../../../apps/server/src/runtime/thread-title.ts) | 晚到标题覆盖人工命名 |

## 哪些判断值得合并

六组定义由 16 处收至 7 处是待核假设，不是减少 9 个文件。逐项对照调用方；若输入、权限时刻或错误含义不同，保留分支。

| 候选 | 现有→候选 | 主责 | 必留反例 |
|---|---|---|---|
| 活跃运行 C17 C21 C24 | 5→2 | P2.1 | 终态迟到不清新运行 |
| 详情不可用 C30 | 3→1 | P2.1 | 项目不匹配的404不撤无关权限 |
| 交互模式 C35 C39 | 2→1 | P3.1 | 只读委派不获写权 |
| 恢复失败 C22 C41 | 2→1 | P2.1 | 恢复失败不刷新另一个成员 |
| 未知送达 C20 C25 | 2→1 | P3.1、P3.2 | 只核共享结果分类；取消不能证明未送达，分叉须独立对账 |
| 混合金额 C33 | 2→1 | P3.2 | 实报与估算混合返回未知 |

一处规则可在多个时间点检查。P3.1 的插话上下文和恢复队首选择只共享判断，不缓存许可；同库读者合并只计一次构造。P3.2 的用量投影离开 HTTP 后仍保留各端编码。P4 若未触发，以上机制仍由表列批次负责。
