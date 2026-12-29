# 20 类普查：每项观察怎样影响重构

[返回计划](PLAN.md) · [批次与负责人](PLAN.md#开发顺序) · [文件交接](migration.md) · [能力验收](acceptance.md) · [原有机制](traceability.md)

以 `998655e3` 的源码对照 `f77ca1df` 的方案。两份独立调查共 71 条原始意见（21 + 50），同一根因合并、复合意见拆开，再补查直接调用和恢复入口。69 条观察各按一个主类列一次。源码链接指向代表入口，行号对应普查版本。筛查范围和对照版本见[基线](baseline.md)。

- **评审项**按失败代价、可达性与恢复成本分级。高 3、中 27、低 5，共 35 项。高风险是已见故障窗口或指引冲突，不是已发生事故。
- **原稿**指当时对这项具体情形的设计覆盖：完整 12 项、部分 19 项、未覆盖 4 项。A37、A62 补产品判据；A23、A48 移交工程工具评审。此列刻意保留修订前判断，不表示现行实现通过。
- **另列**待测 9、保留 18、边界 7，不并入前述分母。[待测条件](acceptance.md#九个待测判断怎样决定是否改)给出会改变决定的证据。表内批次是主责，其他受影响能力仍按 C01–C46 回归；P0 只核基线与决定是否另立变更。

## 高：优先确定故障恢复结果（3）

| 编号 | 主类 | 原稿 | 观察与源码 | 主责与验收 | 处理或停止条件 |
|---|---|---|---|---|---|
| A01 | 09 事务边界 | 完整 | [答复后审计可能失败](../../../apps/server/src/runtime/attempt-control.ts#L185) | [P3.1a](state-and-recovery.md) C23/C42 | 先记录不含答案的意图；成功只补审计，未知不可重答 |
| A02 | 10 幂等与重试 | 完整 | [原生已建而本地未登记](../../../apps/server/src/runtime/runtime-host.ts#L851) | [P3.2a](state-and-recovery.md) C13/C25 | 操作键先于外部创建，核查原生证据；无凭证不自动另建 |
| A29 | 18 版本演进 | 部分 | [备份指引未含独立证据](../2026-12-13-m1.6.1-desktop/continuity.md#升级前备份失败时从副本重开) | [P0](state-and-recovery.md) C02/C27 | 同源可信证据配旧库；隔离重开验证未删可读且已删不复活 |

## 中：随对应切片处理（27）

| 编号 | 主类 | 原稿 | 观察与源码 | 主责与验收 | 处理或停止条件 |
|---|---|---|---|---|---|
| A03 | 11 跨介质一致性 | 部分 | [活线程可能留有孤件](../../../apps/server/src/runtime/attachment-store.ts#L51) | [P3.2b](state-and-recovery.md) C12/C19 | 首发、续发、编辑逐一中断；复核持有人、在途和引用后才允许回收 |
| A04 | 01 规则分散 | 完整 | [Pi 从 parent 工具集过滤](../../../apps/server/src/providers/pi/orchestration-extension.ts#L2) | [P1.1](contracts.md) C32 | 按已签发角色解析；仅 root 样例验证漏挂风险，不能据此声称现有越权 |
| A05 | 01 规则分散 | 完整 | [菜单与 Web 分写四个动作](../../../apps/desktop/electron/menus.mts#L19) | [P1.2](migration.md) C03/C04 | 同源生成绑定与提示；保留平台键、输入法、禁用及单次触发 |
| A09 | 04 状态分散 | 完整 | [索引与详情分开更新](../../../apps/desktop/src/features/thread/thread-index.ts#L22) | [P2.1](migration.md) C11/C24 | 共享接收条件，保留不同游标；旧代响应不得覆盖新目标 |
| A14 | 14 持久性 | 完整 | [500 ms 依赖新片段](../../../apps/server/src/runtime/message-recording.ts#L12) | [P3.2b](state-and-recovery.md) C24 | 明确最后持久版本，正常补尾；静默后崩溃不把部分标成完整 |
| A16 | 17 操作上下文 | 完整 | [冻结稿与新输入交接](../../../apps/desktop/src/features/thread/draft-store.ts#L155) | [P2.1](user-journeys.md) C11/C15 | 首发和续发分别核中文输入、离开和迟到回执，不能清新稿 |
| A19 | 18 版本演进 | 部分 | [旧稿四驱动范围不明](../../../apps/server/src/host-program.ts#L81) | [P0](baseline.md) C34 | 按[已确认的三种默认驱动](baseline.md)验收；未具名的第四种本次不适用，保留历史读法，具体历史或注入对象单列 |
| A20 | 07 依赖泄漏 | 部分 | [设置默认导入 Codex 私有实现](../../../apps/server/src/settings/settings-service.ts#L8) | [P1.3](migration.md) C05/C34 | 装配点提供驱动解析，先证明显式与缺省调用均兼容 |
| A21 | 02 契约重复 | 部分 | [spawn 参数值域双写](../../../apps/server/src/mcp/orchestration-tools.ts#L62) | [P1.1](contracts.md) C32/C39 | 共享枚举，分别核公开描述、严格解析、缺省及旧错误 |
| A22 | 08 变更扩散 | 部分 | [交互模式包含判断分散](../../../apps/server/src/providers/provider-registry.ts#L192) | [P3.1b](migration.md) C35/C39 | 共享缺省和包含判断，不合并本机与委派的授权结果 |
| A23 | 19 故障诊断 | 未覆盖 | [损坏缓存可能挡住监听](../../../.agents/servers/decision-router/server.py#L39) | [工程工具](#工程工具另评) 路由启动 | 分开坏缓存与模型不可用；前者保留现场，只有确认可重建才提出恢复方案 |
| A26 | 07 依赖泄漏 | 完整 | [HTTP 负责用量投影](../../../apps/server/src/transport/http/routers.ts#L114) | [P3.2b](migration.md) C33 | 下移至用量用例；沿用既有 Run 查询，关闭报表仍记录原始观测 |
| A27 | 07 依赖泄漏 | 完整 | [控制层识别 Codex 私有码](../../../apps/server/src/runtime/attempt-control.ts#L215) | [P1.3](migration.md) C23/C34 | 由驱动报告确证失效；暂时拒绝或超时不丢请求 |
| A28 | 01 规则分散 | 完整 | [主辅对话重复分类](../../../apps/desktop/src/features/thread/use-conversation-controller.ts#L287) | [P2.1](migration.md) C22/C41 | 共用恢复失败判定，通知和刷新仅针对原对象 |
| A30 | 11 跨介质一致性 | 部分 | [证据与主库分属不同根](../../../apps/server/src/shared/runtime-paths.ts#L7) | [P0](state-and-recovery.md) C01/C02 | 记录 HOME 与 stateDir 的真实位置；只换状态目录不算隔离 |
| A32 | 09 事务边界 | 部分 | [事务内写文件与 ADR 有冲突](../../../apps/server/src/persistence/runtime/workspace-store.ts#L173) | [P3.2b](state-and-recovery.md) C27 | 窄例外须评审，先测刷盘失败与持锁时间；决定前不改删除屏障 |
| A34 | 06 生命周期分散 | 部分 | [证据先于首次身份提交](../../../apps/server/src/persistence/runtime/deletion-evidence.ts#L36) | [P0](state-and-recovery.md) C02/C27 | 首启中断与旧证据丢失分开；无身份但有证据不得接管 |
| A35 | 01 规则分散 | 部分 | [游标另写删除过滤](../../../apps/server/src/host-program.ts#L46) | [P3.1b](migration.md) C24/C27 | 按同库同作用域核对快照和流，保留订阅前读权核验 |
| A36 | 03 权限分散 | 部分 | [私有读依赖路径清单](../../../apps/server/src/transport/http/http-server.ts#L88) | [P0](contracts.md) C10/C30/C33 | 核每个实际入口的主体、缓存、撤权；预览另验来源、令牌与当前根 |
| A39 | 04 状态分散 | 完整 | [停止请求与快照交错](../../../apps/desktop/src/features/thread/use-conversation-controller.ts#L74) | [P2.1](user-journeys.md) C21 | 按原 Run 收敛停止状态；完成抢先不发稿，不误停新运行 |
| A40 | 04 状态分散 | 部分 | [右栏按更新顺序保留 30 项](../../../apps/desktop/src/stores/right-panel-store.ts#L50) | [P2.1](migration.md) C10/C40 | 旧键只迁有效对象和位置；第 31 项、版本变化、撤权各验，不假定已存 HTML |
| A41 | 05 配置分散 | 部分 | [正常退出读取最新保存值](../../../apps/server/src/runtime/runtime-host.ts#L282) | [P3.1b](state-and-recovery.md) C05/C22 | 开关双向变更各核正常退出与中断；区分系统续跑、已有排队 Run 与尚无 Run 的普通输入首次执行，不追溯已结算任务 |
| A45 | 06 生命周期分散 | 部分 | [残留目录阻止 CLI 发布](../../../apps/server/src/transport/run-details/server.ts#L21) | [P0](contracts.md) C31 | 保护 Host 降级；仅确证归属和无占用才另行授权处置 |
| A46 | 07 依赖泄漏 | 完整 | [历史解析反向依赖 MCP](../../../apps/server/src/providers/antigravity/runtime.ts#L1) | [P1.3](migration.md) C28/C34 | 共享有序只读前缀；精确去一次，保留相似正文 |
| A52 | 11 跨介质一致性 | 部分 | [绑定中断或残留](../../../apps/server/src/providers/antigravity/paths.ts#L37) | [P1.3](migration.md) C34 | 保留独占创建；核原生身份、线程与真实目录，不能自动清理未知绑定 |
| A55 | 13 数据语义 | 部分 | [会话费用与汇总范围不同](../../../apps/desktop/src/features/usage/usage-coverage.tsx#L99) | [P3.2b](migration.md) C33 | 保留原币；同源同币种的非重叠观测才合计，不把累计快照重复相加 |
| A66 | 17 操作上下文 | 部分 | [本地配额失败的恢复提示不足](../../../apps/desktop/src/features/thread/draft-store.ts#L53) | [P2.1](user-journeys.md) C11/C15 | 保留内存新稿、显示未保存；秘密不持久，旧 ID 稿不重放 |

## 低：先核兼容与成本（5）

| 编号 | 主类 | 原稿 | 观察与源码 | 主责与验收 | 处理或停止条件 |
|---|---|---|---|---|---|
| A37 | 02 契约重复 | 未覆盖 | [路径解码可能归入 500](../../../apps/server/src/transport/http/http-server.ts#L89) | [P0](contracts.md) HTTP 错误 | 录下真实错误信封；区分输入与内部故障，兼容裁决前不改码 |
| A44 | 06 生命周期分散 | 部分 | [长周期失败重置计数](../../../apps/desktop/electron/host.mts#L74) | [P0](contracts.md) C01 | 分别核短期、跨 60 秒与 HostBusy；可见断连且能退出 |
| A48 | 08 变更扩散 | 未覆盖 | [三段里程碑被候选筛选排除](../../../.github/workflows/pm-sync.yml#L35) | [工程工具](#工程工具另评) PM 同步 | 区分 dev 提交说明与之前的同步；单候选、多候选分别查，不能推导漏镜像 |
| A62 | 19 故障诊断 | 未覆盖 | [可选功能缺失败分类](../../../apps/server/src/runtime/thread-title.ts#L34) | [P3.2b](migration.md) C05/C16 | 标题与存储采用最少脱敏分类，不回显异常正文，不自动重试 |
| A68 | 20 过度抽象 | 部分 | [新旧事件接口并存](../../../packages/provider-core/src/session/session-runtime.ts#L28) | [P1.3](migration.md) C34 | 查外部消费者和关闭行为；未证明调用清零前保留旧字段 |

## 待测：有实测再决定（9）

| 编号 | 主类 | 原稿 | 观察与源码 | 主责与验收 | 处理或停止条件 |
|---|---|---|---|---|---|
| A10 | 16 性能放大 | 部分 | [列表匹配及复制成本](../../../apps/desktop/src/features/thread/thread-index.ts#L84) | [P2.1](acceptance.md#九个待测判断怎样决定是否改) C11/C40 | 关联 A65 同场测，按桌面实际提交决定是否缩小订阅 |
| A33 | 14 持久性 | 部分 | [改名与断电持久性不同](../../../apps/server/src/settings/settings-service.ts#L96) | [P0](acceptance.md#九个待测判断怎样决定是否改) C05 | 先核掉电承诺，比较保存中断前后；不从正常读回推断已持久 |
| A50 | 10 幂等与重试 | 部分 | [查询默认重试一次](../../../apps/desktop/src/api/query-client.ts#L5) | [P2.1](acceptance.md#九个待测判断怎样决定是否改) C18/C30 | 按接口核真实请求数，排除已关闭重试及 unavailable；不混同写命令 |
| A54 | 12 并发与时序 | 未覆盖 | [同步刷盘可能影响事件循环](../../../.agents/servers/decision-router/server.py#L25) | [工程工具](acceptance.md#九个待测判断怎样决定是否改) 路由延迟 | 比较慢盘下健康检查和打分延迟，不与 A23 启动问题合并 |
| A58 | 14 持久性 | 部分 | [早期旧库副本持久性待核](../../../apps/server/src/persistence/host-state-db.ts#L34) | [P0](acceptance.md#九个待测判断怎样决定是否改) C02 | 只对受支持的 v0/v1 样本核复制、删除之间的中断 |
| A61 | 16 性能放大 | 未覆盖 | [目录统计与缓存时效](../../../apps/server/src/settings/storage.ts#L12) | [P0](acceptance.md#九个待测判断怎样决定是否改) C05 | 核在途复用、根目录时间与 30 秒缓存；未测不建清理服务 |
| A63 | 16 性能放大 | 部分 | [截止查询与时间线投影成本](../../../apps/server/src/persistence/runtime/conversation-store.ts#L11) | [P3.2b](acceptance.md#九个待测判断怎样决定是否改) C13/C24 | 带与不带截止对照；没有查询计划与耗时不推断超线性 |
| A64 | 16 性能放大 | 部分 | [认领校验与 Pi 编码峰值](../../../apps/server/src/providers/pi/session.ts#L57) | [P3.2b](acceptance.md#九个待测判断怎样决定是否改) C12/C17 | 在合法上限测并发峰值；不以去掉校验换性能 |
| A65 | 16 性能放大 | 部分 | [索引按批去重后仍有扇出](../../../apps/server/src/runtime/thread-event-bus.ts#L12) | [P2.1](acceptance.md#九个待测判断怎样决定是否改) C11/C40 | 记录实际批次、订阅者和提交数；不按每个片段计算整壳重绘 |

## 保留：作为回归保护（18）

| 编号 | 主类 | 原稿 | 观察与源码 | 主责与验收 | 处理或停止条件 |
|---|---|---|---|---|---|
| A06 | 03 权限分散 | 完整 | [会话与对象分次核权](../../../apps/server/src/mcp/orchestration-handlers.ts#L155) | [P1.1](contracts.md) C32/C42 | 读前、续页、交付前分别检查；列表可见性不能代替授权 |
| A07 | 12 并发与时序 | 完整 | [认领前队首会变](../../../apps/server/src/persistence/runtime/queue-store.ts#L121) | [P3.1b](migration.md) C19/C20 | 锁内重读；撤掉 A 后 B 不继承旧许可 |
| A08 | 10 幂等与重试 | 完整 | [普通派发已有意图](../../../apps/server/src/runtime/run-dispatch.ts#L155) | [P3.1b](migration.md) C18/C20 | 沿用可能送达与未发送之分，不另建派发队列 |
| A11 | 05 配置分散 | 部分 | [损坏设置已有禁写](../../../apps/server/src/settings/server-settings.ts#L41) | [P0](baseline.md) C05 | 保留修复后重载与显式重置，正常保存不抹未知键 |
| A12 | 06 生命周期分散 | 完整 | [退出、终态、写者释放不同](../../../apps/desktop/electron/host.mts#L28) | [P3.1b](migration.md) C01/C43 | 未确认退出仍锁相冲突的检出，不能阻断无关队列 |
| A13 | 13 数据语义 | 完整 | [成果状态各有含义](../../../apps/server/src/persistence/runtime/execution-store.ts#L54) | [P3.1b](migration.md) C45/C46 | 只读查看不消费；父成功和有效读取凭证同验，采用不等于合并 |
| A17 | 18 版本演进 | 完整 | [版本身份有多层](../../../scripts/version.mts#L18) | [P0](baseline.md) C01/C02 | 包、提交、Host 构建与数据格式分别确认；根 CI 不能代替安装验证 |
| A25 | 18 版本演进 | 完整 | [CLI 入口依发行物不同](../../../apps/server/scripts/run-details.mts#L4) | [P0](contracts.md) C31 | 保留开发回环、含客户端包的私有通道；不要求 stable 新增客户端 |
| A31 | 18 版本演进 | 完整 | [版本号不能代表迁移完成](../../../apps/server/src/persistence/host-state-db.ts#L13) | [P0](baseline.md) C02 | 核迁移日志、外键及旧入口读回，不凭 SQL 缺赋值判漏迁移 |
| A38 | 03 权限分散 | 完整 | [文件与委派守卫对象不同](../../../apps/server/src/runtime/workspace-file-guard.ts#L16) | [P3.1b](migration.md) C10/C39 | 保留打开时的身份复核及模式上限；合法路径不自动获得写权 |
| A43 | 05 配置分散 | 完整 | [凭据接口明确失败](../../../apps/server/src/providers/provider-host.ts#L17) | [P1.3](migration.md) C34 | 不视作真实存储；核驱动登录、探测和旧调用方后再议接口 |
| A49 | 10 幂等与重试 | 完整 | [重放检查指纹和当前权限](../../../apps/server/src/runtime/send-message.ts#L57) | [P3.1b](migration.md) C15/C18 | 保留同键同稿与冲突差异；回执不等于原生完成 |
| A51 | 10 幂等与重试 | 完整 | [标题生成归首次受理者](../../../apps/server/src/runtime/thread-title.ts#L25) | [P3.1b](migration.md) C16 | 重放不生成，手改后迟到标题不得覆盖 |
| A53 | 12 并发与时序 | 部分 | [补全失败要求重同步](../../../apps/server/src/runtime/thread-event-bus.ts#L41) | [P2.1](user-journeys.md) C24 | 重取一致快照，旧代或撤权时拒收；不当作静默丢历史 |
| A56 | 13 数据语义 | 完整 | [详情不可用有独立判定](../../../apps/desktop/src/features/thread/api.ts#L65) | [P2.1](user-journeys.md) C30 | 单项 404 只清局部，另核上级撤权 |
| A57 | 13 数据语义 | 完整 | [弱 ID 冲突与版本保护](../../../apps/server/src/persistence/runtime/import-store.ts#L72) | [P3.2b](state-and-recovery.md) C28 | 保留批次检查；后续修订不随旧批次回退，迟到结果不复活 |
| A60 | 15 故障隔离 | 完整 | [已有单实例探测保护](../../../apps/server/src/providers/provider-registry.ts#L19) | [P1.3](migration.md) C34 | 超时保持不可用，恢复后重探；列表总延迟另看 |
| A67 | 18 版本演进 | 完整 | [旧上下文及历史绑定仍有效](../../../apps/server/src/shared/host-context-blocks.ts#L13) | [P1.3](migration.md) C02/C28 | 按原范围解释旧记录，不恢复退役授权 |

## 边界：约束方案范围（7）

| 编号 | 主类 | 原稿 | 观察与源码 | 主责与验收 | 处理或停止条件 |
|---|---|---|---|---|---|
| A15 | 15 故障隔离 | 不适用 | [可信装配共用进程](../../../apps/server/src/host-program.ts#L79) | [P4](decisions.md) C01/C34 | 当前不承诺隔离崩溃；若引入不可信扩展另审独立进程 |
| A18 | 20 过度抽象 | 不适用 | [平台收益缺第二个实例](../../../apps/server/src/host-program.ts#L79) | [P4](decisions.md) 选型 | 先显式登记，未出现重复的跨端装配需求不立平台项目 |
| A24 | 19 故障诊断 | 不适用 | [根检查未含工具独立套件](../../../.github/workflows/ci.yml#L18) | [工程工具](#工程工具另评) 验证范围 | 按自研工具消费者另验，不增设产品门禁 |
| A42 | 05 配置分散 | 不适用 | [托盘依赖系统工具](../../../apps/desktop/electron/menus.mts#L45) | [P0](contracts.md) C01/C03 | 保留无托盘降级；不扩成全局用户配置 |
| A47 | 08 变更扩散 | 不适用 | [文件体量不证明扩散](../../../apps/server/src/runtime/runtime-host.ts) | [P0](baseline.md) 度量 | 同任务回放触达并集，不按行数拆分运行或委派事务 |
| A59 | 14 持久性 | 不适用 | [WAL 与 NORMAL 是现行选择](../../../apps/server/src/persistence/sqlite.ts#L70) | [P0](baseline.md) C02/C27 | 先约定故障模型；不据配置推断已丢数据或全局改库 |
| A69 | 20 过度抽象 | 不适用 | [重载与策略层有独立语义](../../../apps/server/src/runtime/delegation-kernel.ts#L39) | [P3.1b](migration.md) C35/C39 | 保留可选能力类型及错误转换，只收敛 A22 的共用判定 |

## 工程工具另评

这四条不要求产品增加插件或新增全仓门禁。先由原工具维护者核消费者、复现条件和恢复成本，另行决定范围和授权。

- **决策路由维护者（A23、A54）**：用隔离的损坏缓存、不可用模型和慢盘分别判断能否启动、能否识别原因及是否影响健康检查。缓存可重建不代表模型可用，启动失败与运行延迟不共用结论。不自动清除用户文件。
- **项目管理维护者（A48）**：三段编号同时覆盖单选与混选，分别查同步结果、路线图、候选选择及提交说明；不凭分支匹配写法推断镜像漏项。
- **验证工具维护者（A24）**：只在相应工具变化时核它自己的入口和消费者。根检查未运行专用套件不等于仓内技能都没有检查。
