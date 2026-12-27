# 架构决策记录

重要且长期有效的取舍使用稳定文件名，例如 0001-task-coordination.md。记录结论、范围、约束、真实备选、理由、代价、重议条件和 Issue 批准来源。

## 现行决策速查

修订 ADR 时同步更新受影响的一行；实现进度见各 ADR。

| 领域 | 生效条款 |
| --- | --- |
| 存储 | Host 主库已落地（[SQLite 主库基线](../../apps/server/src/persistence/host-state-db.ts)，含预设/Crew、底稿修订与结构化列），知识索引按目标架构独立分库（[ADR 0008](0008-host-dual-sqlite-and-layer-boundaries.md)）；线程首发才落库，收尾用独立的 `settled_at`（[ADR 0014](0014-lazy-thread-launch-draft-reuse-and-settle.md)）；输入信箱 `thread_inputs` 与单车道 `runs` 解耦，因果锚点统一写入 `thread_events`（[ADR 0018](0018-inbox-continuation-and-causal-timeline-kernel.md)）。 |
| 协议 | 跨进程请求和响应以 contracts 的 oRPC/Zod 契约为准（[ADR 0009](0009-orpc-zod-protocol-contracts-and-boundaries.md)），创建线程使用原子 `threads.launch`（[ADR 0014](0014-lazy-thread-launch-draft-reuse-and-settle.md)），幂等回执锚定 `input_id`（[ADR 0018](0018-inbox-continuation-and-causal-timeline-kernel.md)）。 |
| 运行时与流 | Host 按槽位上限和 Provider 能力裁决执行策略，SSE 传实时增量（[ADR 0010](0010-provider-policy-live-stream-and-host-instructions.md)），正文独立入主库，时间线只持久化低频结构（[ADR 0011](0011-conversation-timeline-hot-switch-and-attachments.md)），以单一线程单调 `seq` 账本承接 7 类因果事件与队列流控（[ADR 0018](0018-inbox-continuation-and-causal-timeline-kernel.md)）。 |
| 协作与编排 | Host 提供单层异步星型委派原语、按驱动能力收窄父权限与真实禁写结算（[ADR 0024](0024-general-subagent-delegation.md)、[ADR 0027](0027-delegation-readonly-enforcement.md)、[ADR 0028](0028-delegation-runtime-mode.md)）；用户管理执行预设与 Crew、父子 Agent 按权限维护共享 Board、按原线程与子线程延续工作（[ADR 0025](0025-agent-presets-and-plan-dispatch.md)、[ADR 0031](0031-thread-work-context-and-continuity.md) 第 1–3 条、[ADR 0032](0032-agent-led-orchestration.md)，M1.8 主体已交付，长路径终审承接 A2）。 |
| 恢复与进程 | 已确认业务历史归 Host，原生历史限执行恢复、授权迁移和显式补缺（[ADR 0036](0036-conversation-records.md)，待实施），Host 在启动屏障内清理旧进程并结算中断执行，不设人工解锁（[ADR 0013](0013-t3-restart-recovery-and-process-cleanup.md)）；可选重启自动续跑与人工一键续跑统一归口 `thread_inputs` 续跑原语并保留 5 分钟 3 次熔断（[ADR 0017](0017-optional-restart-continuation.md)、[ADR 0018](0018-inbox-continuation-and-causal-timeline-kernel.md)）。 |
| UI 与验证 | desktop 按 4A 检验真实页面（[ADR 0012](0012-desktop-verification-without-test-suite.md)），使用同构 Story 和设计令牌（[ADR 0015](0015-ui-engineering-contract-and-isomorphic-storybook.md)，已合入，开发与验收侧现行基线），在构建时校验双语词典（[ADR 0016](0016-desktop-bilingual-i18n-architecture.md)）。UI 设计画布按目标架构与工程开发解耦，见下方 ADR 0022。 |
| 治理与 PM | 开发流程可选，阶段动作留在同一 Thread（[ADR 0002](0002-optional-flow-and-document-source.md)、[ADR 0006](0006-thread-stage-actions.md)）；知识保存后可读，未决业务取舍由人决定（[ADR 0007](0007-knowledge-and-native-session-ownership.md)）；本仓 Arch-PM 以本地 Markdown 为唯一真源、JSONL 校验引用/状态/证据、GitHub 可选单向镜像（[ADR 0021](0021-arch-driven-local-pm.md)、[ADR 0030](0030-retire-pm-timestamp-drift.md)）。[ADR 0037](0037-feature-boundaries.md) 按独立验收结果划分 Feature，不限数量。 |

**目标架构（未上线 / 部分待实施）**：

- [ADR 0036](0036-conversation-records.md)：已确认业务历史与本地重连。
- [ADR 0033](0033-project-memory-and-dream.md)：本机项目经验与 Git 正式知识分开。[ADR 0034](0034-memory-scope-and-dream-recovery.md) 明确按运行模式写入、按批次取证与按来源版本恢复；首版含手动和空闲 Dream，以另一任务复用及反例修订验收（[M1.11 草案](../milestones/M1.11.md)）。 后续修订见 [ADR 0035](0035-knowledge-workbench.md)。
- [ADR 0022](0022-unix-ui-design-canvas-and-handoff-boundary.md)：UI 设计与工程开发按 Unix 单一职责解耦——纯设计画布 `design-studio`（只识别 HTML + CSS 沙盒与 PNG 对比两种原语）→ `design-handoff/<feature>/` 交接包 → 开发侧按栈插拔的 Token 转换与 Skill；取代 ADR 0005 的三源画布、生产 Inspector 与 AST 直写，保留 ADR 0015 / ADR 0012 作为开发与验收侧基线（Later Canvas-Collab）。
**实施差异**：[ADR 0031](0031-thread-work-context-and-continuity.md) 第 4 条的切换与恢复已接线；末句登记移责与 [#480](../work/collaboration-cleanup.md) 后的[任务归属](../architecture/09-orchestrator.md#交付责任接管)冲突，待单独修订。旧接管不再开放。[A2](../milestones/A2.md) 复验和人工终审仍独立。

## 当前记录

- [ADR 0037：按独立验收结果划分 Feature](0037-feature-boundaries.md)：修订 ADR 0021 的数量条款，保留每期一个价值目标。
- [ADR 0035：知识与记忆工作台](0035-knowledge-workbench.md)：修订 0033、0034，明确经验提醒、跨服务商授权、全局 Dream 和独立效果评价。
- [ADR 0034：项目经验按运行模式写入，Dream 按来源版本续查](0034-memory-scope-and-dream-recovery.md)：修订 ADR 0033；沿用已有权限，重启不自动补写正式文件。
- [ADR 0033：项目共享经验，Dream 以最佳实践的后续复用为终点](0033-project-memory-and-dream.md)：修订 ADR 0007、0008、0019；不要求专用标记，后台按项目开启。
- [ADR 0032](0032-agent-led-orchestration.md)：用户管理预设和 Crew，父子 Agent 维护共享 Board，父 Agent 自主组织交付（M1.8 主体已交付，长路径终审承接 A2）。
- [ADR 0031](0031-thread-work-context-and-continuity.md)：以线程和原始依据延续工作。第 1–3 条随 M1.8 主体已交付（底稿规则由 ADR 0032 修订）；第 4 条见上方实施差异。
- [ADR 0030](0030-retire-pm-timestamp-drift.md)：修订 ADR 0021。PM 校验引用、状态和验收记录，不再用提交先后判定架构漂移（已落地）。
- [ADR 0029](0029-codex-auto-review.md)：Codex 自动编辑由用户审批额外权限，自动模式由 Codex 原生审查（已落地）。
- [ADR 0028](0028-delegation-runtime-mode.md)：托管委派复用运行模式，按适配器能力收窄父权限（M1.7 已交付）。
- [ADR 0027](0027-delegation-readonly-enforcement.md)：修订 ADR 0020、0023 的只读结算依据，只读委派由驱动真实禁写（M1.7 已交付）。
- [ADR 0026](0026-project-review-policy.md)：项目规则和 Skill 决定审查方式。M1.9 后核对编排器完成条件，进入 A2 人工终审（现行治理基线，A2 终审待编排器完成后执行）。
- [ADR 0025](0025-agent-presets-and-plan-dispatch.md)：可选 Agent 预设、Crew 与 Plan 派发；验收分期由 ADR 0026 修订，配置与派发见 ADR 0032（M1.8 主体已交付，旧接管见上方实施差异）。
- [ADR 0024](0024-general-subagent-delegation.md)：M1.7 通用子代理与多模型开发（M1.7 已交付）；后续分期见 ADR 0025、0026、0031。
- [ADR 0023：独立执行与只读委派分期，结果回传不依赖成员信箱](0023-minimal-readonly-delegation.md)：修订 ADR 0020，定义首次开放 `@Agent` 的交付边界及协作收益复盘条件。
- [ADR 0022：UI 设计画布与工程开发按 Unix 单一职责解耦，以设计交接包为唯一管道](0022-unix-ui-design-canvas-and-handoff-boundary.md)：部分取代（supersedes）并修订（amends）ADR 0005 的设计编辑器形态，保留并对齐 ADR 0015 / ADR 0012；确立三段式解耦、HTML 沙盒与 PNG 对比两种中立原语、`design-handoff` 交接包契约、按栈确定性 Token 转换、全量 MIT / Apache-2.0 画布栈与排除清单、沙盒消息桥护栏及 `StudioHostAdapter` 单缝回嵌（目标架构，尚未实现）。
- [ADR 0021：架构文档驱动的本地项目管理](0021-arch-driven-local-pm.md)：细化 ADR 0002 的 D6，确定四层规划、滚动校准、战略快照与实时进度的分工。
- [ADR 0020：Unix 机制/策略分离的多 Agent 协作微内核](0020-workbench-step-orchestrator-and-interaction-boundaries.md)：增补 ADR 0004 / 0008 / 0010 / 0018，确定单账本、进程原语、信箱与写租约、权限隔离及确定性信号；通用委派见 [ADR 0024](0024-general-subagent-delegation.md)，运行隔离边界见 [ADR 0026](0026-project-review-policy.md)。
- [ADR 0019：知识纠偏标记、内容哈希验证凭据与 Host 本地 MCP 知识边界](0019-knowledge-flags-hash-verifications-and-host-mcp.md)：首版范围已由 [ADR 0033](0033-project-memory-and-dream.md) 修订。保留高影响规则自动消费前的验证与失效要求。
- [ADR 0018：输入信箱解耦、统一续跑原语与单一因果时间线账本](0018-inbox-continuation-and-causal-timeline-kernel.md)：修订 ADR 0011 / ADR 0013 / ADR 0017，确立 M1.4 Baseline Schema 重建、`thread_inputs` 与单车道 `runs` 解耦（退役 `outbox_dispatches`）、线程级 `queue_state` 流控、输入驱动统一续跑原语（`restart_auto` / `manual_resume`）及 7 类低频因果事件单一单调 `seq` 账本。
- [ADR 0017：可选的 Host 重启后自动续跑与连环崩溃熔断](0017-optional-restart-continuation.md)：响应 ADR 0013 重议条件，确立默认关闭的 `continueThreadsAfterRestart` 全局开关、由 [ADR 0018](0018-inbox-continuation-and-causal-timeline-kernel.md) 统一归入 `thread_inputs` 的续跑来源、仅对已绑定 `running` Run 的统一启动恢复守卫、5 分钟 3 次连环崩溃熔断与桌面端系统提示条呈现。
- [ADR 0016：桌面工作台静态双语 i18n 架构与构建期词典校验](0016-desktop-bilingual-i18n-architecture.md)：确立 `apps/desktop` 简中/英语静态包内词典、Host 持久化偏好、本地缓存启动与 i18next 生效语言分离、`Intl.Locale` 精确脚本协商、渲染层错误码映射与 `vite buildStart` 词典校验门禁。
- [ADR 0015：可执行设计契约、离线同构 Storybook 与极简离屏视觉闭环](0015-ui-engineering-contract-and-isomorphic-storybook.md)：修订细化 ADR 0005，确立单一 `ui-design/DESIGN.md` 令牌编译管线与 C15–C18 静态护栏、退役单体 `workloom.html` 迁入离线同构 Storybook，并以 `ui:inspect` 承接无断言离屏观测。
- [ADR 0014：线程延迟持久化、草稿复用、收尾时间戳与通用对话目录隔离](0014-lazy-thread-launch-draft-reuse-and-settle.md)：修订 ADR 0008 / 0009，以正交可空时间戳 `settled_at` 替代 `threads.status`，移除空线程建单改为原子 `threads.launch` 与本地草稿原位晋升，并将通用对话隔离至独立非 Git `<stateDir>/scratch`。
- [ADR 0013：对标 T3 重启恢复、进程清场并废除 needsReconciliation 与人工解除](0013-t3-restart-recovery-and-process-cleanup.md)：修订 ADR 0009 / 0010 / 0011，确立 Provider 进程登记与启动屏障清场、优雅停机结算与运行期断连主动杀进程收口，全链路废除 `needsReconciliation` 硬锁与人工解除接口/UI。
- [ADR 0012：Desktop 不设自动化断言套件与后端精简确定性核心测试边界](0012-desktop-verification-without-test-suite.md)：修订 `01-technology-stack.md`，确立 `apps/desktop` 永久归入 4A（以静态护栏、同构 Story、`ui:inspect` 离屏观测与实页验收替代自动化断言套件），后端与核心包保留精简确定性 Vitest 套件，并约定 A1 前置加固与 A2 原子切换边界。
- [ADR 0011：时间线轻量元数据投影、Turn 级配置热切与附件两阶段上传通道](0011-conversation-timeline-hot-switch-and-attachments.md)：修订增补 ADR 0007 / 0009 / 0010，明确 `host-state.db` 仅记录低频时间线结构元数据（严禁落正文与逐 token 写库）、同策略 Turn 级 `apply-in-place` 热切与显式默认归一化、以及 M1.4 附件两阶段上传通道与运行中默认 Steer 三边界规则。
- [ADR 0010：统一 Provider 权限裁决、SSE 实时对话流、标准化活动模型与宿主指令注入边界](0010-provider-policy-live-stream-and-host-instructions.md)：不推翻 ADR 0007–0009，明确 5 档权限契约与 Provider 真实能力交集裁决、全局记忆默认 `auto` 与只读工作树槽位强制上限、人机审批卡片强绑定、单向 SSE 内存热流（不逐 token 写 SQLite）、标准化活动项（思考链路 / 语义化工具调用 / 系统通知）及 `<runtime_info>` 可信指令通道。
- [ADR 0009：采用 oRPC 与 Zod 作为跨进程协议单一事实源及传输边界](0009-orpc-zod-protocol-contracts-and-boundaries.md)：不推翻 ADR 0008，修订 `packages/contracts` 零第三方运行时依赖约定以允许浏览器安全的 `zod` + `@orpc/contract` 表达真实线协议；明确服务端 `OpenAPIHandler` + `node:http`、桌面端 `OpenAPILink` + `TanStack Query`、Effect 取消作用域与异构通道分流边界。
- [ADR 0008：Host 采用物理双 SQLite 库与 Effect Layer 组合根边界](0008-host-dual-sqlite-and-layer-boundaries.md)：细化 ADR 0007 的 SQLite 存储边界，明确 `host-state.db` / `knowledge-index.db` 物理双库、Layer 装配、无跨模块 UOW 与 `thread_events` 同步分界。
- [ADR 0007：分离知识可见性与业务效力，采用原生会话历史](0007-knowledge-and-native-session-ownership.md)：修订 ADR 0003 的无审批边界，细化 ADR 0002 的 D3 恢复来源。
- [ADR 0006：在同一 Thread 内选择阶段动作](0006-thread-stage-actions.md)：修订 ADR 0002 的 D2；可选流程和执行授权保持不变。
- [ADR 0005：Design 工作台采用代码即画布、Storybook 与 DesignLinter](0005-code-as-canvas.md)：以项目契约贯通探索、工程设计与交付；工程落地形态经 [ADR 0015](0015-ui-engineering-contract-and-isomorphic-storybook.md) 修订，设计编辑器形态由 [ADR 0022](0022-unix-ui-design-canvas-and-handoff-boundary.md) 部分取代。
- [ADR 0004：可选插件在 Host 启动时装配](0004-optional-plugin-composition.md)：细化工作台选择与运行边界，限定 GitHub 来源的适用范围。

- [ADR 0003：面向 Agent 的项目知识库，不引入审批流程](0003-agent-knowledge-without-approval.md)：修订 ADR 0002 的 D7。
- [ADR 0002：可选研发流程与项目文档维护源](0002-optional-flow-and-document-source.md)：运行边界；D7 先由 [ADR 0003](0003-agent-knowledge-without-approval.md) 修订，再由 [ADR 0007](0007-knowledge-and-native-session-ownership.md) 区分知识可见性与业务效力；现行范围见 [ADR 0033](0033-project-memory-and-dream.md) 与 [ADR 0034](0034-memory-scope-and-dream-recovery.md)（目标架构，未上线）。
- [ADR 0001：原生研发工作台的系统边界](0001-native-workbench-boundaries.md)：D1、D4、D5 继续有效；其余条款见 ADR 0002。

## 维护边界

保留决定身份及历史。理由或选择变化时新增修订，精确标注 amends/supersedes。接受决定、实现交付和运行验收分别引用证据；普通修复留原任务。

遵循 [父级指令](../AGENTS.md)、[局部指令](AGENTS.md) 和 [文档生命周期](../handbook/standards/document-lifecycle.md)。具体主题、功能或服务随真实内容建立。
