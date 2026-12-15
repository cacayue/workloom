# 06 代码图谱与影响分析

本专题严格区分**本仓开发期使用的外部 CodeGraph 工具**与**Workloom 尚未落地的产品侧代码图谱能力（Later Knowledge）**。选定方向为本地 Rust AST + SQLite FTS5 的 [CodeGraph](https://github.com/colbymchenry/codegraph)；`groma.md` 仅作 C4 与架构表达的只读阅读参考。
[返回总览](README.md) · [Later Knowledge 里程碑](../milestones/Later-Knowledge.md)。

## 开发期工具 vs 产品侧能力

| 维度 | 本仓开发期 CodeGraph（现行可用 · 研发工具） | 产品侧代码图谱（Later Knowledge · 尚未实现） |
| --- | --- | --- |
| **定位与对象** | 服务 Workloom 自身代码研发的本机只读 MCP 工具，不进入产品打包产物 | Workloom Host 面向任意被接入项目提供的代码符号、影响分析与偏差对账能力 |
| **入口与配置** | 开发者本机安装 `codegraph` CLI，按 [.agents/mcp/codegraph.md](../../.agents/mcp/codegraph.md) 与根 [codegraph.json](../../codegraph.json) 生成本地 `.codegraph/codegraph.db`（已 `.gitignore`），通过 `codegraph serve --mcp --no-telemetry` 供编码 Agent 只读查询 | 由 Host 在授权范围内托管索引、按项目/checkout 隔离、与 [07 知识库](07-knowledge-memory.md) 及 [03 Bootstrap](03-workbench-and-tools.md#1-静态画像扫描host-本地0-模型-token) 联动 |
| **边界与证据** | 索引可能过期或缺失，仅提供结构线索，精确上下文仍读源码，不替代静态检查与测试 | 显式标注图谱提交基线、未提交差异与推导来源（`framework`/`heuristic`），过期或权限不足时拒绝冒充现行事实 |

## 产品侧代码图谱设计（Later Knowledge · 尚未实现）

以下描述 Workloom 未来接入产品侧代码图谱时的目标契约，不代表当前 `apps/server` 或 `apps/desktop` 已有对应实现。

### 先由 Host 筛选，再交给 Agent

Host 先按项目、checkout、当前读者权限与任务范围，用本地 FTS5 定位相关规则段落，再以 CodeGraph 纯本地 Rust AST（tree-sitter）与 SQLite FTS5 筛选符号骨架与影响线索，仅向 Agent 交付少量相关片段、代码引用、基线新鲜度与必要差异，不把整仓图谱作为每轮固定上下文：
- **0 模型 Token 边界**：关闭遥测且不调用外部模型，仅指本地 FTS5 查询与 AST/图关系筛选本身不消耗模型 Token；Agent 阅读片段与业务推理另计用量。缺少语言解析器或关系时如实报告缺口，不静默调模型补齐。
- **权限前置过滤**：来源权限全程贯穿查询与关系展开，不得借代码图谱暴露无权访问的私有文档或目录。
- **只读不写码**：代码图谱只提供定位与影响线索，不写回源码；Markdown 反链继续由文档索引负责（[INV-03](README.md#全局架构公理architectural-invariants)），不依赖 CodeGraph。

### 并列展示预期规则与当前实现

当图谱关系或实现观察提示代码与文档规则冲突时，在代码影响面板与[知识页](07-knowledge-memory.md#决策漂移与来源联动)呈现同一偏差视图：

| 预期规则 | 当前实现 |
| --- | --- |
| 当前 Markdown 条款、`DocumentRef` 与适用范围；尚未实施的目标显式标注 | 代码路径、符号、commit / 未提交差异、图谱推导标记及相关 `EvidenceRef` |

- 图谱过期时先提示重扫或核对当前源码，不据旧图判当前偏差；仅静态推导标为待核实，不把尚未实施的目标自动判作回归。
- 偏差视图通过[项目绑定](03-workbench-and-tools.md#项目绑定配置)关联规则的实施位置、检查入口与适用证据；找到实现位置不等于规则已验证，图谱未覆盖某路径不能豁免必要检查。
- 冲突裁决归人（改实现、改规则或补证）：普通对话直接澄清，研发工作台复用[结构化决策卡片](02-runtime-and-providers.md#结构化决策卡片)；CodeGraph 不自动裁定胜者或改写正文（[INV-05](README.md#全局架构公理architectural-invariants)）。

## 约束与边界（Non-Goals）

- 不安装 `groma.md`，不实现其适配器或运行验收。
- 首版不自建源码解析器或独立图数据库；不默认启用文档/媒体向量语义处理。
- “影响到某文件”仅为调查线索，不等于已证明业务影响或回归。

## 接入验收（产品侧目标）

1. 扫描固定提交并查询已知符号，核对源码路径与位置；修改工作区后确认旧图谱标示过期。
2. 不支持语言或缺失解析结果给出明确缺口反馈；无权限成员查询与展开均不泄漏。
3. 构造规则与实现冲突，确认并列展示预期规则、当前实现与过期提示，人在决定前均不被自动改写。
4. 验证本地 FTS5 + AST 筛选路径零模型调用，且图谱漏覆不能自动删除必要检查。
