---
title: 03. 无流程引擎的极薄多 Agent 协作架构蓝图（Unix + Runner Crew + Freehand 融合提案）
status: graduated
non_normative: true
source: Architecture Proposal Refinement (2026-12-09 ~ 2026-12-10)
domains: [orchestration, runtime, verification, workflow]
open_questions: []
adopted_by:
  - docs/architecture/09-orchestrator.md
  - docs/decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md
---

# 03. 无流程引擎的极薄多 Agent 协作架构蓝图

> **提案定位声明**：本文在 [01-canon-and-axioms.md](01-canon-and-axioms.md) 与 [02-workloom-diagnosis.md](02-workloom-diagnosis.md) 的基础上，结合对 **Runner**（`Crew` + 追加游标唤醒）与 **Microsoft Freehand**（*From Crutch to Cage*，去硬预设 + `Meter`）的复盘，**主动放弃了早期带有静态连线图的 `Playbook` 流程引擎方案**（避免滑向 Coze / Dify 式的静态上锁），收敛出一套**零流程引擎、极薄底座、供全部工作台灵活复用**的非规范架构参考提案。

---

## 一、核心演进判断：为什么砍掉“流程引擎”？

| 维面 | 被放弃的思路（Coze / Dify / 写死 `Playbook`） | 本提案最终方向（Unix 窄腰 + Runner `Crew` + Freehand 去预设） |
| --- | --- | --- |
| **谁决定下一步做什么** | 人类提前在静态图/状态机里写死 `A → B → 重试 2 次` | **前沿模型自己按任务现场决定**，人随时可玻璃盒 `Steer` 轻纠偏 |
| **系统把精力花在哪** | 维护复杂节点图、硬编码超时/轮次看门狗、额外权限拦截 | 只建模型替不了的**硬基建**：单账本通信原语、权限透传、Worktree 写隔离、本地端口/浏览器沙盒与 `Meter` |
| **QA / Review 定位** | 写死在流程图里的强制必经关卡 | **随时待命的只读队友或沙盒工具**：改注释不喊它，动 UI/核心逻辑按需召唤并带回原件证据 |
| **工作台如何扩展** | 每个工作台注册一套重型状态机 | 每个工作台只提供 **UI 界面壳 + 专属工具包 + 默认 `Crew`（搭档与几句自然语言群规）**，零内核改动 |

---

## 二、极薄三层架构总览

```mermaid
flowchart TB
    subgraph L2["L2 · 工作台与 Crew 软约定层（无流程引擎 · 按 ADR 0004 启动装配）"]
        W0["💬 普通对话（核心自带）<br/>单兵直跑；按需召唤只读队友会诊"]
        W1["🛠️ 研发工作台<br/>Diff/终端壳 + 沙盒浏览器工具 + 默认 Crew（@coder / @reviewer / @qa + 群规）"]
        W2["🎨 UI/UX 工作台<br/>画布/预览/选区壳 + 离屏截屏工具 + 设计评审 Crew & 签字约定"]
        W3["📋 项目管理工作台<br/>目标/待我处理壳 + 台账工具 + 假设澄清/拆票 Crew"]
    end

    subgraph L1["L1 · 极薄协作微内核（M1.6 新建 · 工作台无关 · 零 Coze/Dify 状态机）"]
        K1["4 个极薄本地 MCP/CLI 动词<br/>summon · msg_send · msg_read · dismiss"]
        K2["SQLite 单账本消息与游标唤醒（落 host-state.db）<br/>只追加消息表 + 已读游标 + 短指针投递至 thread_inputs（免轮询、免 PTY 撞车）"]
        K3["统一 4 格证据信封（ArtifactEnvelope）<br/>WorkspaceRef · Summary/Feedback · EvidenceRef[] · Outcome 轻状态"]
        K4["物理基建与透明控制<br/>权限主对话透传（只读岗收窄） · 同目录单写锁 / 多任务 Worktree · 端口/数据/浏览器沙盒 · Meter 仪表盘 · Glass-Box Steer & 安全级联取消"]
    end

    subgraph L0["L0 · 单线程运行与异构驱动底座（已落地 · ADR 0018 + ProviderCore）"]
        R0["RuntimeHost · RunExecutor · thread_inputs（delivery_mode + source_kind）· 单线程取消 · thread_events.seq · SSE · ProviderAdapter（Codex / Claude / Pi / Gemini）"]
    end

    L2 -->|"统一调用面（UI oRPC / 主 Agent 本地 MCP / 工作台内部 Port）"| L1
    L1 -->|"单向复用 Runtime Port，不建第二套运行内核"| L0
```

---

## 三、核心组件与关键取舍（每项均经对话拍板对齐）

### 1. 用 `Crew`（搭档组合 + 群规）替代写死的流程引擎
- **`Role`（角色卡）**：极简声明 `{ roleId, access: "read" | "write", defaultModelSlot, skillRefs, toolAllowlist }`；不写死具体项目路径，允许运行时随时覆盖模型（如 `@coder` 用 Claude、`@reviewer` 用 Codex、`@qa` 用低成本多模态/浏览器模型）。
- **`Crew`（可复用搭档小队）**：`{ crewId, workbenchId, members: Role[], conventions: string }`。
  - `conventions` 只是几句自然语言软约定（例如：“`@coder` 完成后召唤 `@reviewer` 复核；涉及页面交互时召唤 `@qa` 在沙盒浏览器走通核心路径并附截图；遇业务分歧直接停下来问用户”），随时可改，不锁死步数与流转路径。
  - 支持在任务运行中随时临时 `+ summon` 拉入一个新角色救火或撤掉（`dismiss`）。

### 2. 4 个极薄协作动词（模型看到的永远是干净 JSON，无需写 SQL）
通过 Host 内置本地 MCP（对齐 [ADR 0019](../../decisions/0019-knowledge-flags-hash-verifications-and-host-mcp.md)）仅向参与协作的 Agent 暴露最小 4 动词（普通单人对话默认不挂载，零上下文污染）：
1. **`summon`**：拉起一个独立上下文的新队友（或按 `Crew` 一键拉起），绑定隐藏 `childThreadId` 复用 L0 底座；
2. **`msg_send`**：向 `@队友` 或频道发送消息，可附轻量 4 格指针（`WorkspaceRef`、精炼意见/缺陷、`EvidenceRef[]` 截图或日志路径）；发完后发送方可安心结束 Turn 休眠；
3. **`msg_read`**：Host 查 `host-state.db` 后按该成员游标**直接返回未读的干净 JSON** 并推进游标；
4. **`dismiss`（附状态查询）**：查看成员状态或撤掉不再需要的队友。

### 3. 吸收 Runner NDJSON 的灵魂，但统一落 `host-state.db` 单账本
- **不另建 `.ndjson` 文件总线**：Workloom 已有带事务与单调 `seq` 的 [host-state.db](../../decisions/0008-host-dual-sqlite-and-layer-boundaries.md)（遵循 `INV-03` 单一真相源），再造文件总线只会引入双写漂移、并发文件锁与崩溃对账。
- **保留全部极简优势**：
  - 在 `host-state.db` 建一张只追加（Append-only）的轻量消息表 + 成员已读游标；
  - 新消息落盘时，Host 同事务向目标队友的 `thread_inputs` 投递一条极短唤醒指针（如“有 N 条新消息，调 `msg_read` 查看”），平时休眠零轮询、零空转 Token；
  - 因为 Workloom 的 `thread_inputs` 天然与前端输入框草稿分离，**直接消灭了 Runner 在原生 PTY 中做输入框（composer）启发式检测防撞车的脆弱性**，同时前端抽屉可通过既有 SSE 实时直播所有消息与工具时间线。
  - 如需外部调试或归档，可按需从 SQLite 导出 `.ndjson` 快照，但运行时真源始终唯一。

### 4. 权限透传放开、去硬预设与 `Meter` 仪表盘（吸收本轮拍板 + Freehand）
- **权限规则 = 主对话直接透传，只缩不扩（对齐现有 [policy-resolver.ts](../../../apps/server/src/runtime/policy-resolver.ts)）**：
  - 写代码等可写岗位**直接透传主对话已授权的 `runtimeMode`**——主对话放开（如 `full-access`）时，遇到改工作区外文件或破坏性 git 命令**不再另设强制红线弹窗把流程卡死**；
  - 只读岗位（如 `@reviewer`、`@qa`）自动收窄为 `read-only`（防审查员误改源码，同时允许多个只读角色安全并行）；
  - 严禁子 Agent 越过主对话天花板向上申请更高权限。
- **去掉“牢笼式”硬预设，改用轻量 `Meter`**：
  - 借鉴 Freehand 的实证教训，不再把固定 `60s` 空闲超时、固定 `25 Turns` 或固定 `2 次` 回炉写死为全局硬闸门（仅保留用户可随时手动停止或极宽松的防失控安全网）；
  - 每轮向模型附带极简 **`Meter` 仪表盘元信息**（当前上下文占用、本任务耗时/费用与轮次），由前沿模型自主做经济性与裁剪决策。

### 5. 模型替不了的物理隔离基建（Worktree + 本地端口/数据/浏览器沙盒）
- **同目录单写多读**：同一 Worktree 内对 `access: "write"` 角色实行单写租约互斥（不搞脆弱的文件路径白名单锁），`access: "read"` 角色免写锁自由并发，并在检查前后校验工作区指纹防止中途改盘导致旧结果错贴新代码（对齐 [04-collaboration.md](../../architecture/04-collaboration.md)）。
- **跨任务独立 Worktree**：并行推进多个独立需求时，各自绑定独立 Git Worktree 物理隔离源码。
- **本地端口 / 临时数据目录 / 独立浏览器沙盒**：
  - 当 `@qa` 或任何角色需要拉起本地服务与浏览器真机巡检时，Host 自动分配**空闲临时端口 + 临时数据目录 + 独立无痕浏览器上下文（Browser Context）**；
  - 巡检结束或任务取消时，Host 只关闭本次自建进程与临时浏览器会话、清理临时目录，**绝不占用或误杀用户正在使用的主仓端口（如 `:3000 / :5173`）与真实 `host-state.db`**；
  - 对齐 [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md)：`@qa` 仅作为运行态探索巡检员，产出带真实截图、复现步骤与控制台/网络错误摘录的 `EvidenceRef`，不向仓库提交脆弱的断言测试套件。

### 6. 玻璃盒人工接管与安全级联取消
保留并简化最顺手的 4 种人工控制动作：
1. **隔窗插话（`Live Steer`）**：在右侧抽屉实时观测任一在跑 `childThreadId`，发现偏离时直接发 `delivery_mode = 'steer'` 插话纠偏；
2. **随时增删成员**：运行中可手动拉入或撤掉某个队友；
3. **清爽两类呼叫铃（`ask / gate`）**：`ask` 处理真实需求歧义，`gate` 处理人工在 IDE 手改代码后的交接（可选“携人工 diff 继续”或“直接让队友复验”）；（仅当主对话本身处于 `approval-required` 等受限模式时，沿原生审批流处理）；
4. **安全级联取消（M1.6 待建编排核心）**：父线程取消时按 `parentThreadLock → childThreadLock` 级联中止在跑子线程、保留已验收成果，并对迟到成功回执强制降级 `disposed`，绝不复活旧任务。

---

## 四、后续各工作台如何灵活调用？（零内核改动）

遵循 [ADR 0004](../../decisions/0004-optional-plugin-composition.md)，各工作台插件在 Host 启动装配时只需注册自己的 **界面壳 + 专属工具包 + 默认 `Crew` 与软约定**，全走同一个调用面（桌面端 oRPC / 主 Agent 本地 MCP / 工作台内部 Port），并用同一套 4 格证据指针实现跨工作台接力：

| 调用方 | 提供的专属资产 | 如何复用这套极薄协作底座 |
| --- | --- | --- |
| **💬 核心普通对话**（无插件） | 基础聊天壳 | 默认单兵不挂协作工具；需要时可按需 `summon` 只读异构队友排查或复核 |
| **🛠️ 研发工作台** | Diff / 终端工作面 + 沙盒浏览器工具 | 预置研发 `Crew`（`@coder` + `@reviewer` + `@qa`）与软约定；单写多读、按需召唤 QA 拍截图、跨任务多 Worktree 并行 |
| **🎨 UI/UX 工作台** | 三源画布 / `@Node` 选区 / 离屏观测工具 | 预置设计 `Crew`（生成同构 Story + 视觉挑刺）；签字后把 Story 路径与截图指针直接交给研发工作台 |
| **📋 项目管理工作台** | 目标清单 / 待我处理面板 + 台账工具 | 预置澄清与拆票 `Crew`（多视角只读挑漏洞）；歧义进 `ask` 决策，确认后的推进项直接派发至 UI/UX 或研发 |

---

## 五、检验架构生命力的“双试金石”

后续基于本提案校准 [ADR 0020](../../decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md) 与 [09-orchestrator.md](../../architecture/09-orchestrator.md) 时，可用两条问题做最终校验：
1. **Unix 试金石**：若半年后出现全新模型或协作形态，只需改几句 `Crew` 群规或换个角色模型，**不需要改 `host-state.db` 核心表或运行内核**；
2. **Freehand 试金石**：检查每一条写进 Host 代码里的规则——它是在提供**模型自己做不了的物理基建**（隔离、沙盒、单账本、实时观测、仪表盘），还是在**替前沿模型提前写死决策流程**？凡属于后者，一律删出内核、退化为可选软约定。
