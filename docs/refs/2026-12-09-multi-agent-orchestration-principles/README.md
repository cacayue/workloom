---
title: 多 Agent 编排文献蒸馏、现行设计核查与窄腰三层架构预研（2026-12-09）
status: graduated
non_normative: true
source: Official Articles Archival, Freehand Paper Analysis, Reference Runtime Audit & Git Verification (2026-12-09 ~ 2026-12-10)
domains: [orchestration, runtime, verification, workflow]
open_questions: []
adopted_by:
  - docs/architecture/09-orchestrator.md
  - docs/decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md
---

# 多 Agent 编排文献蒸馏、现行设计核查与窄腰三层架构预研

> **已毕业声明（`graduated`）**：本专题核心架构结论已于 2026-12-10 正式沉淀并重构至 [09 多 Agent 协作编排底座](../../architecture/09-orchestrator.md) 与 [ADR 0020](../../decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md)。本目录此后仅作历史调研溯源，冲突时无条件以正式正文与源码为准。

---

## 一、专题背景与一手底稿

本专题围绕 2026-12-09 的多 Agent 架构调研整理，所有外部文章原文与社区分享底稿均已抓取/留档至本专题 `raw/` 目录（**只读溯源、不作为日常上下文默认加载，禁止正式文档直接引用 `raw/`**），用于确保每条观点可核验、不虚构：

### 原始只读归档（`raw/`）
- `raw/anthropic-building-effective-agents.md` — Anthropic Engineering，2024-12-19（[官方原文](https://www.anthropic.com/research/building-effective-agents)）
- `raw/openai-practical-guide-to-building-agents.md` — OpenAI 官方 PDF，2025（[官方原文](https://cdn.openai.com/business-guides-and-resources/a-practical-guide-to-building-agents.pdf)）
- `raw/cognition-dont-build-multi-agents.md` — Cognition（Walden Yan），2025-06-12（[官方原文](https://cognition.com/blog/dont-build-multi-agents)）
- `raw/anthropic-multi-agent-research-system.md` — Anthropic Engineering，2025-06-13（[官方原文](https://www.anthropic.com/research/multi-agent-research-system)）
- `raw/anthropic-effective-context-engineering.md` — Anthropic Engineering，2025-09-29（[官方原文](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents)）
- `raw/openai-harness-engineering.md` — OpenAI Engineering（Ryan Lopopolo），2026-02-11（[官方原文](https://openai.com/index/harness-engineering/)）
- `raw/claude-when-to-fold-subagents.md` — Claude by Anthropic（Diane Sarkis），2026-10-22（[官方原文](https://claude.com/resources/articles/building-agents-when-to-fold-subagents-into-your-main-agent-loop)）
- `raw/microsoft-freehand-bitter-lesson-harnesses.md` — Microsoft Research Asia 等（Zezi Zeng 等），2026-12（[官方项目页](https://microsoft.github.io/FreeHand/) · [arXiv:2612.02442](https://arxiv.org/abs/2612.02442)）
- `raw/runner-local-im-p2p-essay.md` — 社区分享原文《聊一聊我的 Agent 管理哲学：用本地 IM 替代硬编排，让协作自然涌现》（作者 `yicheng47`，对话提供底稿）

---

## 二、专题导航（MECE 分篇）

| 分篇文档 | 核心关注点 | 覆盖内容 |
| --- | --- | --- |
| [01-canon-and-axioms.md](01-canon-and-axioms.md) | 外部文献蒸馏与 5 条建议设计原则 | 6 篇主文 + 2 篇补充研究/指南的原旨核验（含 MSRA Freehand 论文，严格区分原作者观点与本专题推论）、本专题建议的 5 条设计原则、Claude Code / Codex / DSH / Runner 四路线对比 |
| [02-workloom-diagnosis.md](02-workloom-diagnosis.md) | 本仓编排蓝图与研发流核查 | ADR 0020 构建溯源、已有能力与真实差额的精确边界、基于 Git 提交的客观观察与证据边界说明、多 Agent 三梯队优先验证评估 |
| [03-narrow-waist-architecture.md](03-narrow-waist-architecture.md) | 极薄无流程引擎参考蓝图 | 砍掉易滑向 Coze/Dify 的写死流程引擎；融合 Unix 窄腰 + Runner `Crew`/游标唤醒 + Freehand 去预设/`Meter`；收敛为“权限主对话透传 + SQLite 单账本 4 动词 + Worktree/端口浏览器沙盒 + 各工作台软约定接入” |

---

## 三、本专题建议的 5 条设计原则与现行 ADR 0020 对照

| 建议原则 | 本专题提炼要点 | 与现行 [ADR 0020](../../decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md) / [09-orchestrator.md](../../architecture/09-orchestrator.md) 的关系 |
| --- | --- | --- |
| **1. 拆分边界原则** | 单循环 + 按需 Skills 为基线；仅在上下文退化/隔离、并行新鲜上下文、工具/指令冲突、权限边界或独立视角校验等可衡量场景下派生子代理 | 基本一致（保留单车道优先与工具权限收窄），但现行两层路由未把独立审查/QA 设为显式角色 |
| **2. 写冲突隔离原则** | 写操作携带隐性决策；同工作区尽量保持单写者互斥，多写者并行依赖独立 Git Worktree；只读并发免去同文件写冲突，但仍需注意快照一致与共享资源争用 | 一致（坚持同功能串行互斥 + 跨功能独立 Worktree） |
| **3. 经济与压缩原则** | 子代理常作为上下文压缩器但 Token 成本显著上升；按角色分层路由模型，以结构化产物与引用指针交接，避免透传冗长对话 | 部分一致（已有 `target` 路由与 `<=200` 字回执 + `EvidenceRef`），可进一步覆盖审/测等差异化角色 |
| **4. 行为反馈与去预设原则** | 静态检查只守底线，应把独立审查与运行态浏览器 QA 作为**按需召唤的只读队友/工具**（而非写死必经关卡）；同时避免用固定超时、冗长教条或多余审批给前沿模型造牢笼，改以轻量 `Meter` 仪表盘辅助模型自控 | **主要校准点**：09 原设计的固定 60s/25-Turn 看门狗与三类强制红线拦截偏重，建议改为主对话权限直接透传放开、减少硬预设 |
| **5. 零流程引擎与窄腰解耦原则** | 彻底放弃写死连线图的 `Playbook` 流程引擎；底层只保留 `host-state.db` 单账本、4 个极薄协作动词、4 格证据指针与物理沙盒，上层用 `Crew`（搭档+自然语言群规）服务所有工作台，并开放运行中 `Steer` | **主要演进提案**：09 已有抽屉实时观测、热编辑与挂起接管，建议转向无流程引擎的 `Crew` + 游标唤醒 + 运行中直接 `Steer` |

---

## 四、关联参考索引

- 既有编排讨论溯源（已毕业）：[2026-12-03-workloom-orchestration](../2026-12-03-workloom-orchestration/README.md)
- 现行目标架构与决策（尚未实现）：[09 研发工作台可选步骤编排器](../../architecture/09-orchestrator.md) · [ADR 0020](../../decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md)
- 已落地单车道底座：[ADR 0018](../../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md) · [04 局域网、多 Agent、评论与审计](../../architecture/04-collaboration.md)
- 本仓收录的相关上游目录：[Codex](../../../Reference/catalog/agent-runtimes/codex/README.md) · [DeepSeek Harness (DSH)](../../../Reference/catalog/agent-runtimes/deepseek-harness/README.md) · [dsh-superagent-fleet](../../../Reference/catalog/agent-runtimes/dsh-superagent-fleet/README.md)
