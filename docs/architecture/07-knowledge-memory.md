# 07 面向人和 Agent 的项目知识库与记忆

**目标架构（Later Knowledge · 尚未实现）。** 当前 M1.1–M1.7 对话/委派与 M1.8 历史回查、执行预设、工作底稿均**不依赖**本章的知识索引或离线整理。
依据：[ADR 0003](../decisions/0003-agent-knowledge-without-approval.md) · [ADR 0007](../decisions/0007-knowledge-and-native-session-ownership.md) · [ADR 0008](../decisions/0008-host-dual-sqlite-and-layer-boundaries.md) · [ADR 0010](../decisions/0010-provider-policy-live-stream-and-host-instructions.md) · [ADR 0019](../decisions/0019-knowledge-flags-hash-verifications-and-host-mcp.md)。
[返回总览](README.md) · [Later Knowledge 里程碑](../milestones/Later-Knowledge.md)。

## 五类上下文与知识边界：原话、底稿、正式知识、派生索引、失效退役

知识系统最易出错的根源是把不同性质的载体混为一谈。Workloom 严格切分以下五类对象，职责互不替代：

| 类别 | 唯一载体与归属 | 回答什么问题 | 绝不能混淆为 |
| --- | --- | --- | --- |
| **1. 原话（对话与输入记录）** | Provider 原生会话 + `host-state.db` 中的 `thread_inputs` 与按 `attempt` 的轻引用（[ADR 0007](../decisions/0007-knowledge-and-native-session-ownership.md)） | “当时某轮具体说过什么、指令是否送达” | 现行项目规则；Host 不另建第二套聊天全文归档库，界面缓存不冒充原话 |
| **2. 工作底稿（Working Board）** | M1.8 规划的默认随主线程保留、由父子 Agent 按权限维护、用户只读的讨论记录，唯一规则维护于 [09 协作与成果 · 共享工作底稿](09-collaboration.md#共享工作底稿) | “这次持续讨论里现在知道什么、否决了什么、还缺什么” | 项目正式知识库、跨任务长期记忆或 Plan/Issue 进度表 |
| **3. 正式知识（唯一可写正文）** | 项目 Git 仓库内的唯一现行领域正文、术语表、冻结 ADR 与轻量工作笔记（既有落点或缺省 `.agents/notes/working.md`）（[INV-03](README.md#全局架构公理architectural-invariants)） | “当前分支应该按什么规则执行，以及为何如此权衡” | 自动审批流产物；保存即立即可读，但可见性不自动等于业务效力或验证通过 |
| **4. 派生索引与导航视图** | 物理独立的 `knowledge-index.db`（按 `repo + checkout` 隔离的 FTS5/CJK、显式别名锚点、出链/反链）与单次会话 T0 只读目录导航快照（[ADR 0008](../decisions/0008-host-dual-sqlite-and-layer-boundaries.md)） | “如何以 0 模型 Token 快速定位相关段落与断链信号” | 权威正文或不可丢弃状态；可随时清空重建，故障仅降级搜索而不阻断 Host 与直读 |
| **5. 失效与退役内容** | 摘除的工作笔记、标明替代去向的冻结历史件、经基线核验并人工确认删除的旧文件（历史留 Git） | “哪些旧结论已退出默认召回、变更如何安全回滚” | 按低命中自动清理的对象；严禁借删除历史制造表面一致，严禁自动停用低频强制规范 |

![上下文与知识五类关系图：原话、工作底稿、正式知识、派生索引与失效退役的读写边界](diagrams/context-and-knowledge.png)

[放大 SVG](diagrams/context-and-knowledge.svg) · [Mermaid 源](diagrams/context-and-knowledge.mmd) · [核心图示总览](diagrams/index.html)

## 核心原则与正交裁决

1. **无审批维护与决策分界（[INV-04](README.md#全局架构公理architectural-invariants)）**：已有明确结论与授权内的增改、提炼与索引刷新直接执行；未决业务取舍回到对话或[结构化决策卡片](02-runtime-and-providers.md#结构化决策卡片)由人决定；仅物理文件删除须经写前内容基线核对与人类一次明确确认。
2. **正交三维分离**：可见性（保存即可读）不赋予业务效力，须严格分开：
   - **写入权限**：由 Host `PolicyResolver` 与项目边界单一裁决，文档、笔记、Flag 或 Diff 均不可扩权；
   - **观测事实**：源码、未提交变更、检查证据与按 `attempt` 追溯的原话仅证明现状或历史言论；
   - **预期效力与适用范围**：由当前 checkout 现行正式正文与 `host-state.db` 已确认人类业务决定按范围界定；代码现状或工作笔记与规范冲突时并列呈报由人裁决，不自动覆盖正式规范。
3. **验证凭据绑定内容哈希（[ADR 0019](../decisions/0019-knowledge-flags-hash-verifications-and-host-mcp.md)）**：高影响规则的验证凭据存入 `host-state.db` 的 `rule_verifications` 并绑定文件 SHA-256（绝不回写 Markdown frontmatter）；正文改写后实时重算不匹配即撤销旧验证的自动消费资格。

## 系统组成与三方所有权边界

知识加载按**常驻成本由低到高、读取时机由推到拉**分为四层（`L1–L4` 仅指加载/存储分层，不代表业务效力等级）：
- **L1 塔尖冻结宿主指令**：经 [ADR 0010](../decisions/0010-provider-policy-live-stream-and-host-instructions.md) 下发极简稳定宿主摘要与本地 MCP 知识工具入口，单次原生会话内冻结。
- **L2 派生导航与 0-Token 路由层**：受双预算约束的 T0 只读目录导航快照（明确标为不可信数据块，防动态标题/Flag 混入可信指令）、`knowledge-index.db` 与 0-Token 确定性 Lint 引擎。
- **L3 权威正文与结构化协调事实层**：项目 Git 仓库（唯一可写知识正文与工作笔记）、`host-state.db`（人类决定及按目标文件同步记录、批注、`knowledge_flags`、`rule_verifications`、`attempt_knowledge_ledger`、Dream 检查点）与本机私有全局经验库。
- **L4 原话追溯与可控离线整理层**：平时零占用在线上下文的 Provider 原生会话轻引用，以及显式开启的 Controlled Dream。

```mermaid
flowchart TB
    U["人：业务裁决、纠偏打标、Diff 复核与删除确认"]
    subgraph HOST["Workloom Host（单协调中心 · INV-01）"]
        M["本地 MCP（search / read / flag）与权限前置过滤"]
        X["L2 · 0-Token 索引刷新与确定性 Lint"]
        DR["L4 · Controlled Dream 编排与预算熔断"]
        P[("L3 · host-state.db（不可丢弃）<br/>决定与同步记录、Flag、SHA-256 凭据、消费账本、Dream 游标")]
        I[("L2 · knowledge-index.db（可重建）<br/>按 repo+checkout 隔离的 FTS5/CJK、别名、反链")]
        M --> I
        M --> P
        X --> I
        DR --> P
        DR --> X
    end
    subgraph REPO["L3 · 项目 Git 仓库（唯一可写正文 · INV-03）"]
        D["正式领域正文、术语表、冻结 ADR"]
        W["轻量工作笔记（既有落点或缺省 .agents/notes/working.md）"]
    end
    N[("L4 · Provider 原生会话<br/>按 attempt 轻引用只读直读")]
    U --> M
    M <--> REPO
    REPO -.->|"文件变更监听"| X
    M -.->|"争议时按需只读追溯"| N
```

### 三方所有权与 SQLite 存储边界

| 所有者 / 存储 | 持有内容 | 不可破坏的边界 |
| --- | --- | --- |
| **Provider 原生会话** | 完整聊天消息、工具记录与原生续接上下文 | Host 不建第二套聊天归档库；追溯原话必须从对应 `attempt` 解析，不以 Thread 当前绑定反推历史 |
| **项目 Git 仓库** | 现行正式正文、术语表、冻结历史件与工作笔记 | 脱离 Workloom 仍独立可读可编辑；按 `repo + checkout` 隔离视图 |
| **主库 `host-state.db`** | 人类业务决定（含按目标文件同步记录）、批注、`knowledge_flags`、`rule_verifications`、`attempt_knowledge_ledger`、Dream 检查点及运行账本 | 不可丢弃；迁移失败阻断启动；重建派生索引绝不触碰主库 |
| **派生库 `knowledge-index.db`** | FTS5/CJK 全文切片、标题/可选属性、显式别名锚点、出链与反链 | 纯派生缓存，随时清空重建；故障降级搜索并后台单次自愈 |

### 两层知识与存储作用域

- **项目知识**：留在项目 Git 仓库内，按 `repo + checkout` 隔离派生视图并随分支流转，不因同 remote 混为一份规则。
- **全局经验库**：存本机个人资产目录，默认私有，优先级始终低于项目规则，不越权授权命令或安装 Skill；沉淀须脱敏。

### 可复用经验服务项目接入

配合 [Bootstrap](03-workbench-and-tools.md#项目分析与一键启动bootstrap) 复用个人或明确共享的经验页与检查清单。Debug 定位根因后，机械约束优先落入类型/Lint/回归测试；经验只记已证实原因、反例与适用条件。

## 查（Retrieve）：四级成本漏斗

### 索引、双链与按需检索

- **轻量属性与双向链接**：按需使用可选 frontmatter（`domain`/`type`/`aliases`/`tags`/`scope`），不强制全库补齐、不增设审批字段或复制 Issue 状态；超长正式规范（如 `> 8 KB`）建议顶部附简短摘要。标准 Markdown 相对链接由 Host 自动派生出链与反链，不手写 related 列表。
- **0-Token 确定性 Lint**：扫描断链、失效锚点、孤岛页、超体积工作笔记、显式别名冲突（`shared_aliases`）与异常拆分别名，仅对显式声明的替代关系计修订跳数、仅对明确期限报超期、对显式源码关联报可选 `code_stale`。所有告警仅作复核信号，不自动删改。
- **FTS5/CJK 与入库凭据筛查**：沿用[零新增原生编译依赖方案](01-technology-stack.md#中文全文索引不新增原生编译依赖)；入库前排除 `.env*` 等凭据来源并拦截高置信密钥格式，敏感明文不进索引库。

### 先筛选上下文，再调用 Agent

权限过滤严格先于标题、片段、反链、分页与计数（关系两端均须落在当前读者可读集合内，旧缓存不得绕过授权），按 **T0 → T1 → T2 → T3** 推进：

1. **T0 · 冻结宿主指令与受限目录快照**：`HostInstructionBlock` 附极简稳定入口；会话启动时以 0 模型调用组装受行数与字节双预算硬上限（如 `<= 80` 行且 `<= 4 KB`）的只读目录快照，明确标记为**不可信数据块**并在单次原生会话内冻结。
2. **T1 · Host 本地 MCP 知识工具（[ADR 0019](../decisions/0019-knowledge-flags-hash-verifications-and-host-mcp.md)）**：跨驱动统一暴露 `search_knowledge`（0 模型调用窄筛最小载荷）、`read_knowledge`（支持按行/段渐进试读，并核验 `verified_sha256` 与未同步决定提示）与 `flag_knowledge`（低摩擦上报冲突/缺口至 `knowledge_flags`）。
3. **T2 · 覆盖优先精读、三态留痕与禁全局不存在断言**：展开片段不截断条件、否定词与例外。`attempt_knowledge_ledger` 按 `attempt` 区分 `offered` / `read` / `invoked`（未过 Host 工具的私有读取标 `unknown / provider-native`）；同会话同 SHA-256 的跨轮冷却去重仅降自动推荐噪音，绝不拦截显式重读或跨 `attempt` 伪造 `read`。局部检索未见某概念时只能说明“已读范围未提及”，**严禁下“项目未定义/不存在 X”的全局断言**。
4. **T3 · 按 `attempt` 原话追溯与撤权三通道诚实边界**：争议时按 `attempt` 轻引用（`provider`、`session_id`/`turn_id`、可空 `transcript_path_or_uri`、`project_binding`）直读原生记录，不可读则如实标缺口。发生权限撤销时，以三通道诚实提示替代虚假探针：① Host 已拒绝后续 MCP 与受控读写；② Provider 原生文件通道依对应 Adapter 实际约束判定，无法证明阻断记未知；③ 撤权前已进当前会话的上下文不可由 Host 撤回（须新开会话隔离）。

#### 按情境取证与协作交接分工

- **单人取证**：T0 导航 → T1 `search_knowledge` + 代码轨定位 → T2 `read_knowledge` 试读/精读现行正文与冻结决定。
- **跨成员与跨驱动交接边界**：多 Agent 委派、成员追问、审批与结果消费的完整流程由 [09 编排底座](09-orchestrator.md) 与 [09 委派](09-delegation.md) / [09 协作](09-collaboration.md) 唯一维护，本章不重复定义协作流程。知识层仅约定：**跨成员交接以纯文本、候选路径与 `path#anchor`/`EvidenceRef` 指针为介质，按接收者当前权限重验可读性，不互读其他驱动私有原生会话**；M1.7/M1.8 委派与底稿均不前置依赖本章索引。

## 写（Write）：闭合四桶准入与在线决定恢复

- **存量脏工作区零侵入**：项目绑定、画像与首搜不对工作区新增文件、不覆盖未提交修改。
- **准入硬禁令与闭合四桶**：凡能从当前源码、配置或 `git log` 实时推导出的事实严禁写入记忆层。通过准入的内容分流四桶：`user`（个人偏好，入本机全局库不进 Git）、`feedback`（纠偏与反例，先落 `knowledge_flags` 终态核实后收敛入正文）、`project`（人类决定入 `host-state.db`，稳定规则与 ADR 入 Git 正式正文，带复核条件的临时跨回合事实入工作笔记，严禁将 `AGENTS.md` 当工作笔记）、`reference`（只存 URI/路径锚点，不抄录长文）。
- **在线决定“已落库、正文未同步”的崩溃恢复契约**：SQLite 与工作区文件不设伪原子事务。主库按每个目标文件记录 `checkout`、相对路径、写前文件基线与预期改动；恢复时：① 先核对预期改动是否已落盘（若已落盘仅补记已同步，防误报冲突或重复写）；② 未落盘再比对写前基线（未变且有权则补写，基线已变则停写并展差异）。同步完成前，不得内存拼装冒充现行正文，读取冲突旧正文时须明示存在未同步人类决定。

## 改（Update & Reconcile）：纠偏打标、坍缩与影响分析

1. **双入口 `KnowledgeFlag`（打标与 Steer/改正文分离）**：桌面人工点击或 Agent 调用 `flag_knowledge` 写入 `knowledge_flags`（绑定 `attempt_id`、`expected`、`actual`、`rationale`）。打标本身不授权改正文，也不等同于向运行中回合发 `Steer`。
2. **写前重读、Why/What 联动与 `> 2` 跳坍缩**：写入前重读文件基线，外部混改即停写。同一主题有效修订超 2 跳时将现行条款坍缩回写至唯一正文（保留条件、否定词与例外），并保留历史决定链接。
3. **高影响规则验证凭据自动降级**：正文修改后 `verified_sha256` 失配即撤销旧验证的自动消费资格。

### 决策漂移与来源联动

两条规则冲突、读者质疑出处或代码图谱/Lint 给出 `code_stale` 信号时启动按需对账：按「现行正文与 Git Diff → 代码与检查证据 → 按需按 `attempt` 查原话」核验；未决取舍交人裁决，不按文件时间、代码现状或模型评分自动拍板。

### 规则变化的影响范围

保存正文刷新检索，不等于所有引用任务都要返工：
1. 在读者权限内按决定、锚点与[Run 采用记录](02-runtime-and-providers.md#本次任务采用记录)定位引用旧规则的工作项、交接包与检查条件，区分“提供过材料”与“实际据此执行”；
2. 冲突成果列明新旧要求并重判证据适用性，无关范围照常推进；
3. 责任线程在下次依赖该规则前重读来源，不批量重开已完成 Issue 或改写历史验收。

## 删（Retire & Delete）：三级退役与规则 Diff 回滚

严守三条红线：① 禁用通配批量删除；② 严禁按低命中或时间衰减自动归档/停用强制规范（仅进 Lint 待复核清单）；③ 禁止靠删历史制造表面一致。

1. **一级 · 工作笔记摘除**：复核条件已满足或绕过解除的笔记条目，在授权内直接摘除或收敛入正文。
2. **二级 · 冻结历史件逻辑退役**：历史 ADR、冻结计划保留原件，标明替代去向后退出默认活跃检索。
3. **三级 · 受控改名与物理删除**：物理删档前由 Host 校验写前文件 SHA-256 基线防混改、0-Token 扫描剩余反链并展示恢复方式，经人类一次明确确认后执行（[INV-04](README.md#全局架构公理architectural-invariants)）。

### 业务规则变更 Diff 随任务验收

- 普通对话在变更视图、研发流程在[待我验收](05-project-management.md#待我决策与待我验收)折叠附带基于 Git diff 的规则变更 Diff；存在外部混改时诚实标注“工作区变化/归属未确认”，不冒充本任务归因。
- **敏感 hunk 整块省略与 Git 原生回滚**：共享 Diff 命中未授权或疑似敏感内容时**整块省略该 hunk 并标明“部分内容未展示”**，不做正则脱敏替换，省略文本绝不用于补丁应用、回滚或完整验收。回滚复用工作区 Git 原生能力，不自建未提交片段逆向补丁引擎。

## 可控离线整理（Controlled Dream）

*（Later Knowledge 后置可选试点 · 显式按项目开启，不默认全局运行）*

由 Host 管检查点、预算熔断与权限边界，Agent 管按需阅读与受限提炼，人管裁决与晨报复核：

```mermaid
flowchart LR
    C["1. Host 按原 checkout 冻结终态 Run/批注/Flag<br/>0-Token 预检（断链越界硬拦截）+ 确定性成本预估"]
    S["2. 只读信号收集<br/>现行正文 + Git Diff 优先；上游彻底失败即熔断下游不推游标"]
    M["3. 受限整合与写前重读<br/>产出只读 Diff 并于写前重读基线（变化即停）；新规范/改 Skill 仅提案"]
    R["4. 晨报呈报与安全回滚<br/>按读者权限裁剪（敏感 hunk 整块省略）+ Git 原生回滚"]
    C --> S --> M --> R
```

- **默认原 checkout、隔离例外与未提交事实（[ADR 0019](../decisions/0019-knowledge-flags-hash-verifications-and-host-mcp.md#5-后台提炼的隔离边界与按变更性质划线)）**：后台策展**默认直接针对实际原 checkout** 运行，**独立 Git worktree 仅留给确需隔离的后台批次，不作为默认前提**——原因是独立 worktree 看不到原 checkout 中尚未提交或未跟踪的真实事实，容易基于过期基线提炼错版本。
- **0-Token 确定性预检（硬拦截 vs 普通 Lint）与写前重读**：进入模型提炼前，Host 先执行 0-Token 确定性扫描，**严格区分“断链、路径越界”硬拦截（直接阻断）与“别名冲突、超长”等普通 Lint（仅提示待复核）**；提炼先产出只读 Diff，所有落盘动作均须**写前重读文件基线，发现外部变化即停写**。
- **幂等检查点与双重熔断**：游标存 `host-state.db`（重建索引不损游标）；启动前做确定性规模预估，超硬预算即缩批或熔断；上游批次彻底失败立刻熔断下游且不推检查点；中断重试先比对正文防重复追加，恢复时将继承的已完成宣称默认视为未验证并先与当前 worktree/HEAD 核验。
- **变更性质划线与有据时间绝对化**：仅在具备真实消息时间戳/时区或关联 `commit/Issue/Attempt` 时将相对时间绝对化，无依据原样保留不硬推。已有明确决定且授权内的机械同步经写前重读基线后可原位直写，**新推导规范与修改默认 Skill 仅产带基线的只读 Diff 提案，严禁未确认直写 Git**；权限扩大必须走 Host 单一裁决，绝不靠接受 Markdown Diff 授权。无新材料时零产出属合理结果；评估看有用修订留存率与成本，不看产量。
- **可选 ADR 回填**：若项目采用 ADR 且终态 Run 同时具备落地证据、明确决定与高逆转成本三条件，按 `Create/Amend/Supersede/Skip` 起草；无 ADR 制度跳过。整理完成不自动验收、提交或推送（INV-05）。

## 交付顺序与验收

本章能力统一归属 [Later Knowledge](../milestones/Later-Knowledge.md)，待进入该主题前再细化分期与工作项：
- **基础检索底座**：零侵入绑定、正式正文 + 工作笔记两级落点、T0 冻结双预算导航快照、`knowledge-index.db`（FTS5/CJK + 凭据筛查 + 反链 + 自愈）与 Host 本地 MCP 知识工具；跑通 20–30 题真实语料整次回答成本与质量基线（对比“短片段+出处”与“只给路径按需读”，区分载荷估算、Provider 实报与原生未知）。
- **维护与对账**：在线人类决定落库与按文件崩溃恢复、`rule_verifications`（SHA-256）、闭合四桶、`>2` 跳坍缩、0-Token Lint、`attempt_knowledge_ledger` 三态留痕、撤权三通道边界与安全 Git 回滚。
- **图谱与离线整理试点**：接入 CodeGraph 偏差并列视图，再独立试点显式开启的 Controlled Dream（验证断点幂等、成本/上游熔断、关闭 Dream 与 PM 插件仍直读最新正文等反面验收）。

**非首版远期边界**：不建跨会话聊天归档 ETL 与二次全文检索；不做跨仓自动推送全局经验库；不引入多租户侧信道防护或无人值守全库裁判；仅在 FTS5 基线实证明显漏检后再评估本地轻量向量检索。

> 历史图 04–06（`diagrams/knowledge.*`）已退出默认入口并保留于 [图示目录](diagrams/README.md#历史图存档保留证据退出默认入口)。
