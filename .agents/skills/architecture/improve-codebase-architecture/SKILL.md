---
name: architecture::improve-codebase-architecture
description: Find deepening opportunities in this repo using the shared architecture language in LANGUAGE.md, the handbook truth graph, and GitNexus. Use this whenever the user asks to improve architecture, refactor module boundaries, remove pass-through abstractions, consolidate tightly-coupled code, improve testability, or make the codebase easier for AI agents to navigate.
origin: Adapted from mattpocock/skills architecture::improve-codebase-architecture and localized for 66Cafe
---

# Improve Codebase Architecture

识别代码库里的架构摩擦，提出把 shallow module（浅模块）收敛为 deep module（深模块）的候选方案。目标不是“多抽象”，而是提升 **Leverage（杠杆）**、**Locality（局部性）**、可测试性与 AI 可导航性。

## 必读输入

开始分析前，按以下顺序取证：

1. `docs2/doc-map.yml`
2. 由 `doc-map.yml` 路由到的 `source_of_truth: true` 文档
3. 最近目录的 `AGENTS.md` 与仓库根 `AGENTS.md`
4. 与目标功能相关的 GitNexus 查询结果：
   - `query`：找执行流与模块候选
   - `context`：看单个符号的上下游关系
   - `impact`：在准备修改函数、类、方法前做 blast radius 分析
5. `.agents/skills/quality-assurance/code-smell-detector/SKILL.md`

## 术语纪律

- 必须使用 `LANGUAGE.md` 中定义的术语：`Module`、`Interface`、`Implementation`、`Depth`、`Seam`、`Adapter`、`Leverage`、`Locality`
- 不要漂移回泛化词：`service`、`API`、`boundary`、`component`
- 需要中文解释时，采用“英文术语 + 中文解释”的形式

完整定义见 [LANGUAGE.md](LANGUAGE.md)。

## 仓库映射

上游 skill 依赖 `CONTEXT.md` 和 `docs/adr/`。在本仓库中，按以下方式映射：

- `CONTEXT.md` => `doc-map.yml` + 被路由到的 `source_of_truth` 文档 + 相关 `AGENTS.md`
- `docs/adr/` => 已存在的 architecture / handbook / standards 真值源；若仓库没有对应 ADR，不要假设存在
- 若缺少足够真值，按 fail-closed 处理：标记 `Unknown/TODO`，并给出补充验证命令，不得编造结论

## 工作流

### 1. Explore

先读文档，再读代码。优先用 GitNexus 理解执行流，而不是只靠 grep。

重点观察这些信号：

- 理解一个概念是否需要在多个小模块之间来回跳转
- 哪些 `Module` 很 shallow，`Interface` 几乎和 `Implementation` 一样复杂
- 哪些“为方便测试而拆出的纯函数”没有带来 `Locality`
- 哪些紧耦合模块在 `Seam` 两侧同时泄漏约束
- 哪些地方难以通过当前 `Interface` 做真实测试

对怀疑是浅模块的对象执行 deletion test（删除测试）：

- 删除它后，复杂度是否直接消失
- 还是会在 N 个调用点重新长出来

后者才说明它可能值得被做深，而不是内联掉。

### 2. Present Candidates

输出编号列表，不要一上来就设计接口。每个候选至少包含：

- `Files`：涉及的文件 / 模块
- `Problem`：当前架构摩擦点
- `Solution`：拟议的深度化方向，用白话描述
- `Benefits`：分别说明 `Leverage`、`Locality`、测试面的改善
- `Evidence`：引用的代码、执行流、文档 `refs`
- `Risk`：迁移成本、兼容风险、是否与现有真值冲突

若候选与现有 ADR 或真值文档冲突，只在摩擦真实且值得重开决策时提出，并明确标记冲突来源。

结尾统一问用户：`你想先展开哪个候选？`

### 3. Grilling Loop

用户选中候选后，进入追问式收敛：

- 这个 `Module` 的真正 `Interface` 是什么
- `Seam` 应该落在哪里
- 哪些 `Adapter` 是真实变化点，哪些只是猜想
- 现有测试应穿过哪条 `Interface`
- 哪些约束应该藏进 `Implementation` 而不是泄漏给调用方
- 迁移是否可以切成小步，并由哪些验证命令守门

默认原则：

- 一个 adapter 只说明“假想 seam”；两个 adapter 才说明“真实 seam”
- 不要为了 mock 而先抽象，再去找用途
- 不要把重构建议写成“增加一层 service”

### 4. Handoff

若用户决定继续实现：

- 涉及结构清理 / 重构：切到 `code-smell-detector` 或 `architecture::safe-refactoring-executor`
- 涉及代码修改：先做 GitNexus `impact`
- 涉及验证：按子域 `AGENTS.md` 执行必跑命令，并保留证据

## 输出要求

默认输出使用以下骨架：

```md
# Architecture Deepening Candidates

## Candidate 1 - <name>
- Files:
- Problem:
- Solution:
- Benefits:
- Evidence:
- Risk:

## Open Questions

## Refs
```

## Guardrails

- 不要把“增加层数”误当成“增加 Depth”
- 不要提出没有真实变化轴的 seam
- 不要在没有证据时断言“这个模块必须拆”
- 未经用户明确要求，不要直接改写 handbook / source_of_truth 文档；默认给出建议与目标落点
