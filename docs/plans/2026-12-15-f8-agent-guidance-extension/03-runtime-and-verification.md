# 后端状态、端到端场景与持续维护

[返回 F8 扩展计划](PLAN.md) · 第二批 Host 部分与第三批走查。以下为实施后的目标和复核方法，不是本轮运行记录。

## F8-E 后端领域与数据流

基线共定位 54 个 HTTP 处理入口、两类 SSE、附件与工作区文件通道及 8 个 MCP 工具。用这些入口查漏；仅按目录或端点计数，回答不了用户的操作后果。

建议在[代码领域地图](../../architecture/codebase-domain-map.md#运行与恢复)按症状补入口。现行约束由模块与契约作者维护，目标留在[运行专题](../../architecture/02-runtime-and-providers.md#领域对象与身份)和[协作专题](../../architecture/09-orchestrator.md#协作生命周期与消息游标流转)。每条链路写清：哪个对象、谁有权写、什么条件下转换、在哪一步提交、如何通知和恢复。并发冲突要指出哪个结果有效，不能只画成功路径。

### 三条主链

1. **输入与执行**：从[首发](../../../apps/server/src/runtime/launch-thread.ts)和[续发](../../../apps/server/src/runtime/send-message.ts)查命令判重，串到输入、Run、Attempt 和原生执行。排队可暂时没有 Run，插话可能进入已有 Run。重放须保留原冻结载荷，包括显式协作开关、非空有序线程引用和委派目标及选项。区分取消送达、原生结束、Host 终态和重启后续跑。
2. **委派与消费**：从[运行时说明](../../../apps/server/src/runtime/DOCUMENTATION.md#共享工作区委派)到[委派存储](../../../apps/server/src/persistence/runtime/delegation-store.ts)。待办投影不授予裁决权，请求号不能跨成员单独定位。多个结果可共用一个父输入；读取结果的父 Run 成功后才可记消费。用户查看、成员完成、父级消费、主 Agent 采纳和业务验收分别判断。
3. **事件与恢复**：从持久化事实和快照的 `throughSeq` 到[事件窗口](../../../apps/server/src/runtime/thread-event-bus.ts)、[HTTP/SSE](../../../apps/server/src/transport/http/http-server.ts)与[桌面父子订阅](../../../apps/desktop/src/features/thread/DOCUMENTATION.md#父子线程如何恢复)。区分索引和线程流；父子分别续读。游标超前、窗口不足或输入无法还原时，说明谁重读哪份快照。Host 重启另查[原生恢复决策](../../decisions/0013-t3-restart-recovery-and-process-cleanup.md)。

### 断线后，先判断哪一步没有确认

- **只断开订阅**：按上面的父子游标恢复画面，不重发输入。Host 重启后的续跑另查运行状态。
- **提交后没拿到回执**：先按 [Host 回执](../../../apps/server/src/persistence/runtime/runtime-store.ts)的 `scope` 和 `commandId` 对照输入、Run 与原载荷，不按文本判重。[普通续发](../../../apps/desktop/src/features/thread/use-conversation-controller.ts)的 `pendingCommand` 随[草稿](../../../apps/desktop/src/features/thread/draft-store.ts)持久化；[回合显式重试](../../../apps/desktop/src/features/thread/use-turn-retry.ts)的未确认命令只留在组件内。刷新后再点可能换 ID。能还原同一命令才可按重放规则处理，无法确认时先核实，不承诺不会重复执行。
- **已受理，插话送达未知**：[队列暂停](../../../apps/server/src/persistence/runtime/queue-store.ts)后要先查原运行是否收到插话。[显式恢复](../../../apps/server/src/persistence/runtime/execution-store.ts)会解除不确定输入的原目标绑定；重连或原运行结束不等于用户选择恢复。

### 六个领域的查漏提示

| 领域与依据 | 需要校正或补齐的判断 |
|---|---|
| D1 契约与传输：[路由](../../../apps/server/src/transport/http/routers.ts)、[Provider 契约](../../../packages/contracts/src/provider/providers-contract.ts)、[响应](../../../packages/contracts/src/provider/provider-protocol.ts) | [跨端手册](../../handbook/workflows/cross-end-http-api.md)的路由示例指向启动文件。区分列表、全量刷新和单实例刷新，共享响应中 drivers 可选。涉及手册修订时单独核对授权 |
| D2 运行与调度：[运行入口](../../../apps/server/src/runtime/runtime-host.ts)、[附件](../../../apps/server/src/runtime/attachment-store.ts) | 分清受理、排队、派发和终态；附件区分临时文件、待绑定和线程副本，分别说明失效与清理时机 |
| D3 存储：[Schema](../../../apps/server/src/persistence/runtime/schema.ts)、[线程删除](../../../apps/server/src/persistence/runtime/workspace-store.ts) | 输入 prompt、成员 result_body 会持久化，不能笼统声称正文不入库。归档可取消未结委派，恢复线程不会复活任务。独立删除先封锁本线程及直属子线程，再清退、事务删除；遇到 Workspace:Busy 应查清退进度，不凭列表消失判断成功 |
| D4 驱动：[装配](../../../apps/server/src/host-program.ts)、[驱动说明](../../../apps/server/src/providers/DOCUMENTATION.md)、[用量读仓](../../../apps/server/src/persistence/runtime/thread-read-store.ts) | 沿[登录流程](../../../apps/server/src/providers/antigravity/auth.ts)核对 owner 和 flow，区分登录成功、实例就绪、模型可发送和可委派。对照实际装配核对三驱动。按 Attempt 去重的历史消耗与来自实例快照的账户限额不是同一数据 |
| D5 工作区：[Git 操作](../../../apps/server/src/runtime/workspace-git.ts)、[逐轮检查点](../../../apps/server/src/runtime/turn-checkpoint.ts) | 按[隔离执行](../../work/m1.7-f5b-isolated-worktree.md)区分共享检出单写与独立检出：后者以派发时父 HEAD 为基线，不带未提交改动，成果须交回，不自动合并。syncBranches 读本地分支和工作树，可为活动项目补登记槽位，不执行 fetch。区分列出、登记、清理和改绑，核对旧检出的 Diff 何时失效 |
| D6 设置：[设置服务](../../../apps/server/src/settings/settings-service.ts)、[目录测量](../../../apps/server/src/settings/storage.ts) | 串行写入、替换文件后发布；区分重读、局部偏好重置和损坏后备份原文再覆盖。测量中、缺失和不可用不等于零 |

**后端核对**：按用户症状选取相关链路，追到具体写入点和桌面消费者。反例随所属动作核对，不另做六领域验收。遇到“目标禁止硬删、Host 有删除接口”这样的冲突，保留目标和当前事实，交产品与架构负责人决定。仅为查证文档不执行删除、覆盖或真实派发。

## F8-F 独立走查与持续维护

### 用设置恢复串起一条完整路径

**用户路径**：文档首页 → 配置工作台或解决问题 → 产品目录的设置恢复条目。先按[屏幕提示和想保留的内容](01-knowledge-and-product.md#产品专题先讲操作后给工程依据)选动作。区分首次加载失败、[损坏横幅与设置页公共标题栏](../../../apps/desktop/src/components/workbench/settings-shell.tsx)，不要让用户凭按钮名猜。

**Agent 路径**：根指令 → 选择排障 Skill → 从根指令的[目录职责](../../handbook/repository-layout.md)进入产品动作索引（[拟补跳转](01-knowledge-and-product.md#同一个任务的两种读法)）。找到同一条规则后，按需核对[设计约束](../../../ui-design/DESIGN.md)、[诊断入口](../../../apps/desktop/src/components/workbench/workbench-shell.tsx)和[设置场景](../../../apps/desktop/src/components/workbench/settings-page.stories.tsx)。若要判断写入后果，再查[设置容器](../../../apps/desktop/src/components/workbench/workbench-settings.tsx)的回调与缓存更新、[设置契约](../../../packages/contracts/src/settings/settings-contract.ts)、[路由](../../../apps/server/src/transport/http/routers.ts)和[设置服务](../../../apps/server/src/settings/settings-service.ts)。

| 所在位置与动作 | 会发生什么 | 如何分辨结果 |
|---|---|---|
| 首次加载失败 → 重新读取 | `snapshot.refetch()` 经[设置查询](../../../apps/desktop/src/features/settings/use-settings.ts)调用 `settings.get`，取 Host 当前快照 | 能取回快照不证明重新读过磁盘 |
| 损坏提示 → 重新读取 | `settings.reload` 重读磁盘并发布状态，不覆盖文件。[部分损坏](../../../apps/server/src/settings/server-settings.ts)时可保留其他有效字段，普通更新仍会拒绝 | 对照修复前后诊断和保留项；区分损坏字段的默认显示与实际文件内容 |
| 公共标题栏 → 恢复通用默认 | `resetWorkbench` 先独立写入工作台偏好。返回的 `continueThreadsAfterRestart` 偏离默认时，再调用 `update` 重置续跑开关。整段成功后该回调才更新缓存 | 对照一次与两次请求。第一笔成功、第二笔被拒时第一笔不回滚；第二笔回执丢失时结果未知。分别读回两项，核对重开结果，不能只看旧画面 |
| 损坏提示 → 覆盖重置 | 需用户确认。服务重查损坏状态，备份可读原文后用[整份默认配置](../../../packages/contracts/src/settings/server-settings.ts)替换。文件已恢复正常、原文不可读或备份失败时不覆盖 | 对照仅一项损坏而其他实例和项目偏好仍有效的情况。[历史记录](../../work/m1.5-settings-page-refactor.md)只作参考；若要声称新候选通过，须另在隔离副本核对取消、备份和重启读回 |

[BD-ST-01](../../../.agents/skills/verify/features/settings.md)覆盖设置服务；它不能证明诊断按钮、确认交互或桌面缓存。曾用设置页演示也不能证明 Web 导出和桌面导入，迁入另查[连续性验收](../../work/m1.6.1-desktop-runtime-continuity.md)。

### 独立走查题

按[用户旅程指引](../../../.agents/skills/verify/USER-JOURNEYS.md#按变更选择旅程)分两步走查。下表由交付者保留，未参与修订者只收到候选版本和保留原意的自然提问，不给路径、答案或旧审计。

1. **先看能否找到。** 首轮只沿日常入口和正式文档查找，不全仓搜索题干，不看计划、历史报告或源码。设置恢复和成员待办各用两个独立上下文：人从文档首页、Agent 从根指令和适用 Skill 起步，互不提示路线。记下起点、首个能支持决定的正文与初步结论；走不通就记首个断点。后来从源码答对不能抵消断点。
2. **再看判断是否正确。** 对照下表和直接依据复核。前两题完整继承[原 F8 两题的通过与退回条件](../2026-12-15-agent-guidance/PLAN.md#两道综合验收题)，包括成员异常场景与签字边界、为何不向旧 Run 追加 Attempt、父子恢复及实际驱动装配。下表前两行只列增量。

| 用户原问 | 验收时要核对的关键判断与证据 |
|---|---|
| 成员区太吵，能不能把正常进度收起来？ | 两个入口须回到同一条待办规则；沿[界面地图](02-ui-and-frontend.md#界面地图怎么读)判断折叠后谁能发现、进入和处理待办 |
| 点重试后又断线，任务会不会执行两次？ | 对照[断线后的三种情况](#断线后先判断哪一步没有确认)，追问是否刷新后再点。能定位命令保存期限及何时必须停止重发；[BD-WT-01](../../../.agents/skills/verify/features/workbench-tools.md)只覆盖订阅层 |
| 设置坏了，怎么恢复才不丢原文件？ | 按[设置路径](#用设置恢复串起一条完整路径)辨别同名按钮。只坏一项时能保留其他设置；两步恢复中能区分第二笔被拒和回执未知，知道分别查哪两项 |
| 侧栏说离线，系统页为什么还在线？ | 找到健康查询、两处消费旧值的条件和隔离复验入口；能说明独立 Host Story 不能验证实页断连 |
| 成员消息为什么不能改？看过结果就算完成了吗？ | 对照通知与普通输入的权限、Host 拒绝和桌面反馈。能举出父 Run 读后失败的反例；[BD-TW-02](../../../.agents/skills/verify/features/thread-workbench.md)不覆盖通知编辑 |
| 同步分支是否访问远端？改绑后为什么仍显示原来的 Diff？ | 区分本地登记与远端获取；沿[改绑反例](../../work/m1.5-diff-inflight-rebind-race.md)定位并发失效与当前绑定 |
| 归档后找不到线程，恢复了成员也会继续吗？ | 分清即时撤回、长时入口待证、委派取消和物理删除；不能拿恢复项目替代恢复线程 |

原两题仍由非作者指出适用规则、目标设计、现行实现、维护责任和验收证据。扩展题按风险反查，复用第二批已有链接，无须用户读完工程资料或逐题重复填表。

入口有误或正文遗漏时，修订后用同一问题复核。若缺的是产品操作入口，正文应说明当前限制、影响和决定人，产品验收仍保留缺口。需要实机结论时另按[隔离验证](../../../.agents/skills/verify/RUNBOOK.md)执行，Desktop 沿用 4A，不添加断言套件。

### 变更后谁维护

沿用[文档生命周期](../../handbook/standards/document-lifecycle.md)和[原 F8 的维护方式](../2026-12-15-agent-guidance/PLAN.md#六持续维护按行为变化触发)。下表用于判断影响，只更新受影响的正文和直接引用。无工作项的 `DIRECT_FIX` 沿用交付记录，不为填表建单。

| 触发条件 | 开发时同步 | 验收时反查 |
|---|---|---|
| 名称、权限或失败后果变化 | 产品负责人确认，作者同步术语、受影响规则与文案 | 用旧称查入口，确认没有扩大权限或恢复承诺 |
| 菜单、快捷键、入口、默认展示或交互变化 | UI 作者同步界面地图、设计条款、代表场景和签字范围；前端作者核对真实控件 | 从用户动作检查入口和返回路径；不能用同名旧 Story 替代 |
| Store、Query、事件、协议、持久化变化 | 前端与 Host 责任人分别更新写入、投影和恢复说明，核对模块 recheck_when 与直接引用 | 从差异反查一个正常结果和一个最可能误判的失败分支 |
| 只改间距或内部实现，语义、引用和交互均不变 | 按现有规则核对影响，无须同步无关正文 | 能解释为何无需修改，不新增固定填报 |

**停止条件**：复用[第二批十组动作的正常与异常结果](PLAN.md#执行顺序与交接条件)，七题的入口与判断均通过后结束文档走查。把候选版本、问题、依据及未决项留在交付记录中。交付仍按[既有流程](../../handbook/workflows/issue-driven-development.md)执行。

**持续采用**：#381 合入点 `c80646fc` 至审计基线 `036748d1` 之间没有新的应用、包或 UI 设计变更；[#383 的历史配对](../../work/m1.8-ui-skill-refactor.md)也不能证明持续采用。下次真实变更时由对应任务验证人从差异反查，在相应交付记录中写明结果；没有样本就保持待观察，不人为制造变更或延长本批验收。
