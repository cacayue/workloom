# ADR 0019：知识纠偏标记、内容哈希验证凭据与 Host 本地 MCP 知识边界

> 2026-12-19：[ADR 0033](0033-project-memory-and-dream.md) 替代专用纠偏标记，修订工具、验证、留痕与 Dream 的首版范围。以下保留原决定。

日期：2026-12-03。
状态：已接受的目标架构（尚未实现，随 M1 衔接与 M2.1–M2.4 分阶段落地）。

本决定增补（amends）[ADR 0007](0007-knowledge-and-native-session-ownership.md)、[ADR 0008](0008-host-dual-sqlite-and-layer-boundaries.md) 与 [ADR 0010](0010-provider-policy-live-stream-and-host-instructions.md)，不推翻唯一 Markdown + Git 正文事实源、双 SQLite 物理分库、原生会话所有权与单 Host 权限裁决，在其既有边界之上收口多 Provider 协同消费知识时的四项核心契约：**双入口 `KnowledgeFlag`、内容哈希验证凭据、Host 本地 MCP 知识工具边界、以及稳定指令冻结与 `attempt` 诚实留痕**。

## 背景

[07 面向人和 Agent 的项目知识库与记忆](../architecture/07-knowledge-memory.md) 已确立知识正文、派生索引与可控离线整理边界，但对照多 Provider 实践与知识工厂闭环，仍存在三处结构性缺口：

1. **纠偏原因易在终态筛选前丢失**：离线整理跳过失败重试过程噪音，若某次任务在第 N 次尝试被人工纠正了错误前提并在终态成功，终态证据只能证明“后来做成了”，未必留住“之前为何错”；原生会话清理后更难补救。
2. **高影响规则改写后旧验证未自动失效**：同一条规则被修改（含外部编辑）后，若旧的人工/机器验证未绑定内容基线，可能出现漏改关键限定词却仍被当作“当前已验证”自动复用的错误规模化风险。
3. **跨 Provider 无法强行统一底层请求与缓存承诺**：Host 位于 Codex CLI、Pi、未来 ACP 等外部执行器之上，不拥有其最终发往模型的请求体，不能跨 Provider 承诺 Prompt Cache 命中或完整内部读取审计；必须将 Host 可控边界与 Adapter 可选能力清晰切分。

## 决定与范围

### 1. 双入口 `KnowledgeFlag` 与“标记 / 提炼”分离

- 在 `host-state.db` 主库新增 `knowledge_flags`（不可靠扫盘恢复的运行事实，绝不存入可重建的 `knowledge-index.db`，也不依赖可裁剪的 `thread_events`），记录 `flag_id`、`project_id`、`checkout_id`、`attempt_id`、`source`（`human_ui | agent_tool`）、`expected`、`actual`、`rationale`、`evidence_ref?`、`status`（`open | resolved | dismissed`）。
- **双入口采集**：
  - **人工 UI 打标**：桌面端支持用户在任意消息或工具结果旁点击「标记纠偏」，记录预期、实际偏差与纠正依据；
  - **Agent 主动上报**：通过 Host 知识工具 `flag_knowledge` 允许 Agent 在运行期低成本上报口径冲突、文档缺失或过时规则。
- **标记与提炼分离**：允许在失败回合或人工纠偏瞬间立即打标（`evidence_ref` 可暂缺）；打标本身**不授权修改正文**；后台策展仅消费已具备终态依据的 Flag。追溯历史原话时必须按该 Flag 绑定的 `attempt_id` 解析，不得从 Thread 当前绑定反推；原生记录不可读时如实保留缺口，不抄聊天正文补洞。

### 2. 高影响规则的内容哈希验证凭据（`rule_verifications`）

- 仅对**会被自动消费的高影响规则文件**建立验证凭据，普通项目文档与工作笔记不强制补齐 frontmatter 或校验字段。
- 验证凭据存入 `host-state.db` 的 `rule_verifications` 表（`rule_path`、`scope`、`verified_sha256`、`verified_by`、`evidence_ref`、`valid_from?`、`valid_until?`、`status`），**严禁将摘要回写被校验的 Markdown 文件**（避免哈希自指循环与外部编辑干扰，并保证清空重建 `knowledge-index.db` 不丢失验证历史）。
- **消费前实时核验与自动降级**：高影响规则在进入自动消费前须重读当前文件内容并比对 SHA-256；内容发生任意变更导致摘要不匹配时，旧凭据自动失效并降级为待复核（原文仍可读，但不得以“当前已验证”状态自动注入）。验证约束的是“能否宣称当前版本已核实”，不阻碍文件保存（与 [ADR 0007](0007-knowledge-and-native-session-ownership.md) 保持一致）。
- **时效与退出边界**：仅明确存在业务有效期的规则可选标注 `valid_from` / `valid_until`；长期低命中规则仅进入 0 Token Lint 待复核清单，**绝不按低命中自动移动、归档文件或停用强制约束**（避免误伤罕见但关键的灾备/安全规则或破坏既有链接）。

### 3. 统一 Host 内置本地 MCP Server 知识工具边界

- Host 内置一个轻量本地 MCP Server，跨 Codex、Pi 与未来 ACP 统一暴露最小知识工具集：
  1. `search_knowledge`：由 Host 以 0 Token 执行权限过滤、FTS5 与显式别名检索，返回受限最小命中载荷；
  2. `read_knowledge`：按路径读取正文，对高影响规则实时执行 `verified_sha256` 核验并记录已读版本；
  3. `flag_knowledge`：低摩擦上报知识缺口或口径冲突，持久化至 `knowledge_flags`。
- **控制权收口**：渐进式披露、实时权限裁决（权限撤销在下次工具调用即刻生效，绝不随稳定指令前缀冻结）与精确读取审计全部收口在 Host MCP 工具边界，避免为每个 Provider 重复实现原生工具注入。

### 4. Host 稳定指令冻结边界与 `attempt` 诚实消费账本

- **单次原生会话内冻结 Host 稳定指令**：Host 通过 [ADR 0010](0010-provider-policy-live-stream-and-host-instructions.md) 的 `HostInstructionBlock` 下发极简稳定摘要（核心规则导航与 Host MCP 知识工具入口）并**在同一次原生会话内保持冻结**，后台索引刷新不中途改写该块；切换执行器或重开原生会话时重新装配。
- **`attempt` 诚实消费留痕**：在 `host-state.db` 新增 `attempt_knowledge_ledger`，按 `attempt` 严格区分三态：
  - `offered`：Host 本次下发的规则/技能摘要清单；
  - `read`：经 Host MCP `read_knowledge` 实际读取的路径、版本与内容 SHA-256；
  - `invoked`：经 Host 可观测执行回执确认的工具调用。
- **跨 Provider 诚实边界**：执行器私下发现的外部 Skill 或未经过 Host 工具边界的内部读取保持 `unknown / provider-native`，不得拿配置快照冒充实际读取事实；Prompt Cache 命中率与原生缓存断点下沉为各 Adapter 的声明式可选加速，不作为上层架构前提。

### 5. 后台提炼的隔离边界与按变更性质划线

- **默认原 checkout 只读 Diff + 写前重读**：后台策展默认针对实际 checkout 先运行 0 Token 确定性扫描（断链、路径越界硬拦截，超长仅提示），再产出只读 Diff 并于写前重读基线（基线变化即停）；独立 Git worktree 仅留给确需隔离的后台批次，不作为默认前提（避免独立 worktree 看不到原 checkout 的未提交/未跟踪材料而提炼错版本）。
- **按变更性质划线**：已有明确决定且在授权内的机械同步可原位直写；模型新推导规范或修改默认 Skill 仅产出带基线的 Diff 提案供确认；**权限扩大必须走 Host 单一裁决，绝不通过接受 Markdown Diff 授权**。

## 真实备选对比

| 维度 | 备选方案 | 选定方案（ADR 0019） |
| --- | --- | --- |
| 跨 Provider 知识工具暴露 | 各 Provider Adapter 各自注入原生工具 | **Host 内置本地 MCP Server**：一套实现通吃 Codex / Pi / 未来 ACP，Host 100% 掌控读取审计、权限撤销与消费前 Hash 核验 |
| 验证哈希存储位置 | 回写至 Markdown frontmatter | **存入 `host-state.db` 凭据表**：消除哈希自指与外部编辑冲突，重建派生索引不丢失验证凭据 |
| 后台策展默认隔离方式 | 每次后台整理强制新建 Git worktree | **默认原 checkout 出只读 Diff + 写前重读**：可见未提交与未跟踪材料，独立 worktree 留给确需隔离的批量任务 |
| 低命中规则退出策略 | 按低命中天数自动移动/归档文件 | **仅入待复核清单，不自动移动文件**：保护罕见但关键的恢复/安全规则，不破坏正文链接 |
| 跨 Provider 缓存与读取审计 | 试图统一承诺跨 Provider Cache 命中与全量审计 | **Host 强承诺区 + Adapter 声明区**：Host 只对自己发的稳定指令与 MCP 工具边界做强承诺，缓存断点下沉为 Adapter 可选能力 |

## 原因、代价与重议条件

- **原因**：在不引入图数据库、向量主库或独立归档服务的前提下，以最小增量补齐“纠偏不丢失、旧验证不冒用、推断不静默升格、跨 Provider 不虚构承诺”四条核心安全带，完整承接 [ADR 0007](0007-knowledge-and-native-session-ownership.md)、[ADR 0008](0008-host-dual-sqlite-and-layer-boundaries.md) 与 [ADR 0010](0010-provider-policy-live-stream-and-host-instructions.md)。
- **代价**：
  - `host-state.db` 新增 3 张轻量协调表（`knowledge_flags`、`rule_verifications`、`attempt_knowledge_ledger`），Host 侧新增内置本地 MCP Server；
  - 对暂不支持 MCP 的极少数执行器，降级为仅记录 `offered` 摘要与人工 UI 打标，不伪造 `read` 留痕。
- **重议条件**：
  - 当单项目高频自动消费规则规模导致人工核对 Diff 成为瓶颈，或已具备脱敏留出评估集需要对照评测 Skill 演化效果时，再另立 ADR 评估批量 worktree 与离线对照评测机制；
  - 当业务出现真实结构化取数口径需求时，通过 [03 工作台与工具扩展点](../architecture/03-workbench-and-tools.md) 以可选项目能力试点，不强行并入通用知识内核。
