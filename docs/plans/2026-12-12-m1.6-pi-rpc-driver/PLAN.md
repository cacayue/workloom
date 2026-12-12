# M1.6 F3 · Pi（RPC）独立驱动接入

[工作项与验收证据](../../work/m1.6-pi-rpc-driver.md) · [M1.6 F3](../../milestones/M1.6.md) · [执行与恢复契约](../../architecture/02-runtime-and-providers.md#执行与恢复契约)

## 目标边界与授权

用户从现有设置添加 Pi，在指定 checkout 的独立线程中选模型、使用 Skill、审批和取消操作，重启后能确认是否仍在原会话，并查看这次执行的实际用量。沿用 [F1 输入](../../work/m1.6-unified-composer-inputs.md) 和 [F2 实例、能力与用量](../../work/m1.6-provider-capability-and-model-picker.md)。开发与实机验证已获授权，结果见工作项。

Host 以子进程运行 `pi --mode rpc`，由 Pi 管理模型凭据、工具、压缩和会话。Workloom 负责授权、进程、事件转换和执行记录。选用专用扩展补足 RPC 缺少的工具前置审批；不嵌入 SDK、不改上游、不代理模型流量，不做 F4 ACP、同线程换驱动、通用通信框架或任意第三方扩展兼容。

## 开发前检查与技术依据

基线：Workloom `milestone/m1.6@9bf6aede`；本机 Pi 1.10.0；Reference 上游 `e3cbc23cd`。以下为源码结论，不代表实测通过。上游路径相对 `Reference/agent-runtimes/pi/packages/coding-agent/src/`。

| 源码 | 决定 |
| --- | --- |
| `core/model-runtime.ts:512,556`、`modes/rpc/rpc-mode.ts:506,528,710` | 模型快照不证明认证；按当前模型查询推理档位；Skill 用原生命令名与来源。 |
| `core/agent-session.ts:746,2858`、`core/extensions/runner.ts:1262` | 无处理器时不会拦截，扩展可返回 block；档位可能被调整，需读回。 |
| `cli/args.ts:369–378`、`modes/rpc/rpc-mode.ts:147,409,579` | 可关闭自动扩展并显式加载；确认请求可回传，独立 bash 不经过同一工具入口。 |
| `modes/rpc/rpc-client.ts:196,469`、`core/session-manager.ts:1049`、`core/agent-session.ts:4424` | 请求受理不等于结束；指定空文件或缺失路径可能新建；统计包含压缩、摘要和工具用量。 |

复用 [ProviderDriver](../../../packages/provider-core/src/driver/provider-driver.ts)、[运行时响应接口](../../../packages/provider-core/src/session/session-runtime.ts) 和 [审批契约](../../../packages/contracts/src/runtime/runtime-request.ts)。新增逻辑放在 `apps/server/src/providers/pi/`，按配置与实例、RPC 传输、会话事件、策略扩展分工；[Host 入口](../../../apps/server/src/host-program.ts) 只注册默认驱动，保留注入入口。既有大型模块只接线，不把 Pi 分支写入 Codex 或 Desktop 通用组件。无旧 Pi 实现待迁移；禁用实例时释放进程并保留历史，不回退到 Codex。

## 实施顺序与停止条件

### F3.0 先证明权限边界

仅用一个隔离配置、两个临时 checkout 和 Pi 1.10.0，覆盖下列场景即停止探索。使用授权的模型与测试数据；没有可用凭据时记录缺口，不拿本地握手替代认证。记录版本、脱敏事件顺序和文件前后状态，不保存密钥、会话正文或私有路径。

- 启动参数采用 `--no-extensions -e <随包扩展绝对路径>`，核对开发和打包路径、原生 Skill 及模型目录。用扩展启动握手绑定进程和策略版本，在完成确认前禁止发 prompt。验证加载失败、重载后失效、超时、断线、取消时均不能放行；不能证明持续拦截时停用该模式，禁止自动提权。
- 按 [策略上限](../../../packages/contracts/src/provider/provider-policy.ts) 求交集，标明 client-boundary。只读仅开放 read、grep、find、ls，检查路径边界和越界访问；白名单不等于系统沙箱。审批模式对受控操作逐笔确认，覆盖嵌套调用。禁止独立 RPC bash 和可绕过策略的命令。full-access 仅在明确允许时开放；不映射 auto、auto-accept-edits。无交集时阻止发送，说明原因。
- 分别允许和拒绝一次临时文件写入，再模拟扩展缺失和审批中重启。对照实际文件、请求 ID 和执行次数；任何越权均阻断交付。若必须引入系统沙箱或修改上游，停止扩展范围，提交反例和方案供决定。

### F3.1 实例、探活与认证

通过现有驱动目录配置 CLI 与实例环境。探活不启动计费回合；区分命令不存在、版本或协议不兼容、超时、凭据缺失和模型服务故障。以 1.10.0 为首个验证版本，其他版本按必需能力探测，未知协议拒绝受影响操作。只报告脱敏错误与重试入口。

Pi 内执行 /login 后在设置重新检测。按实例与原生 provider 区分认证结果：明确缺凭据或认证拒绝才判未认证，未证实用 unknown，网络失败不等于注销。允许未验证但可选的模型由用户主动发起首轮验证；单个后端成功不代表整个实例全部已认证。失败保留列表并标记过期，不沿用旧成功状态冒充本次结果。

### F3.2 模型、档位与输入

以实例、原生 provider、modelId 区分同名模型。get_available_models → set_model → get_available_thinking_levels → set_thinking_level → get_state，展示实际生效值；过期响应不得覆盖新选择。get_commands 中 source 为 skill 的条目映射到 $ 选择器，保留 skill:name 原生调用语义，不扫描目录补造能力。用真实 Skill 验证调用；切换目标后重验文件、线程引用、图片和 Skill，不兼容时保留草稿并指出需调整项。

### F3.3 执行和审批

每个活跃线程独占以 checkout 为 cwd 的子进程，同一会话串行执行。按请求 ID 匹配响应，区分 stdout 逐行协议与 stderr 诊断。prompt 预检失败可重试，handled 不等待回合；已排队不算完成。流式事件进入既有时间线，agent_end 后可能自动重试，待 agent_settled 再结合执行结果收尾。取消发送 abort，等实际停止；进程异常退出时结束未决请求并标明中断，终态只写一次。

扩展在 tool_call 获取工具、目标和参数，已授权动作直接执行，禁止动作直接 block。需确认时用结构化、可校验的确认载荷经 extension_ui_request 映射到现有 RuntimeRequest；绑定进程、会话、Attempt、工具调用和请求 ID，展示真实动作。仅当前单次 accept 可回传 confirmed=true；拒绝、取消、错配、失联均不放行。普通扩展对话框不是授权请求。重启作废旧请求，不重放批准。取消一侧不影响另一线程。

### F3.4 恢复与用量

保存实例、checkout、原生 sessionId 与受控 sessionFile 的关联。断线先判断原进程是否存活；重启前校验路径归属、非空文件头、ID 与 cwd，再用 --session 指定精确路径，get_state 二次核对。禁止 --continue、前缀猜测和静默新建；缺失、空文件、身份不符时保留历史并提示无法恢复，由用户主动新开。恢复上下文不代表上个中断动作已完成。

同一会话独占执行时在发起前与收尾后读取 get_session_stats，以非负增量核算该 Attempt，核对消息、工具和压缩记录，不把消息值再加一次。基线缺失、身份变化、计数回退或中断无法归因时只保留可证实字段，标 partial/unknown。复用 turn.usage、终态用量与 attempts.usage_json，同一 Attempt 覆盖去重；费用未知不填零。

### F3.5 验收与回退

按 [Provider 运行态](../../../.agents/skills/verify/features/provider-runtime.md) 对照 [J-PR-01～04](../2026-12-12-4a-journey-guidance/catalog.md)，由独立 Verifier 在同一候选执行 Desktop 4A。复用设置、三栏浮层、审批卡片和用量面板；若需新增复杂界面，先完成设计及同构 Story 人工签字。仅运行已有检查，内环 pnpm run check:fast，跨包交付 pnpm run check && pnpm test。已有 Codex 测试不能替代 Pi 实测。

| 用户操作 | 必须同次读回 |
| --- | --- |
| 设置添加、故意检测失败、修正并重试；切换同名模型和 Skill | GET /api/providers、实际档位、原生调用与目标 checkout；回查 Codex 仍可发送。 |
| 两线程并发，单侧取消；允许、拒绝、等待审批时重启 | 时间线、请求终态、目标文件和另一侧结果；失败后主动再发成功。 |
| 重启后继续原对话，再用隔离副本验证缺失、空文件和错配 | 会话身份、历史和失败提示；禁止自动发送或初始化空文件。 |
| 连发两轮，重连后查看用量 | 原生前后统计、attempts.id 与 run_id、GET /api/usage 和界面一致，重复读回不增长。 |

若失败，先禁用受影响实例并停止接收新回合，处理在途操作后释放进程；保留会话与用量记录。修复后重跑原失败路径，在工作项登记候选、环境、脱敏证据与未覆盖条件。
