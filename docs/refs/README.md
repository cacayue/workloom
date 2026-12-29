# 外部讨论与预研参考区（`docs/refs/`）

> **定位声明**：本目录是 Workloom 仓库的**非规范性外部讨论与预研参考暂存区（Non-Normative Staging）**，用于收纳尚未绑定 Issue 的跨工具长讨论、脑暴摘录与架构预研笔记。  
> **红线**：本目录内容**不构成现行规范、架构真源、实现合同或测试门禁**；当与 `docs/product/`、`docs/architecture/`、`docs/decisions/`、`docs/handbook/` 或源码冲突时，**无条件以正式正文与源码为准**。

---

## 一、专题索引

| 专题目录 | 讨论日期 | 涉及域 | 状态 | 沉淀去向 (`adopted_by`) | 说明 |
| --- | --- | --- | --- | --- | --- |
| [外部事故回放](2026-12-28-incident-replay/README.md) | 2026-12-28 | runtime、verification | distilled | — | Alma 症状与候选回归场景 |
| [2026-12-03-workloom-orchestration](2026-12-03-workloom-orchestration/README.md) | 2026-12-03 | `orchestration`, `runtime`, `workspace`, `verification` | `graduated` | [09-orchestrator.md](../architecture/09-orchestrator.md) · [ADR 0020](../decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md) | Workloom 多代理任务编排讨论专题（正式沉淀时已取消 `plan.md` 每步回写，改为 SQLite 单一真源） |
| [2026-12-09-multi-agent-orchestration-principles](2026-12-09-multi-agent-orchestration-principles/README.md) | 2026-12-09 | `orchestration`, `runtime`, `verification`, `workflow` | `graduated` | [09-orchestrator.md](../architecture/09-orchestrator.md) · [ADR 0020](../decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md) | 6 篇主文 + Claude 折叠指南 + MSRA Freehand 论文 + Runner 原文 `raw/` 溯源归档、5 条建议原则、现行蓝图核查，以及无流程引擎的极薄协作蓝图（`Crew` + 4 动词 + SQLite 单账本 + 权限透传 + 端口/浏览器沙盒） |
| [2026-12-09-local-ui-design-workbench](2026-12-09-local-ui-design-workbench/README.md) | 2026-12-09 | `ui-design`, `workbench`, `storybook`, `verification`, `tooling` | `graduated` | [10-ui-design-canvas.md](../architecture/10-ui-design-canvas.md) · [ADR 0022](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md) | 本地化自然语言 UI/UX 设计与多轮精修工作台预研专题：开源设计器选型与 OOM 排查、第一性原理需求、视觉稿/功能稿双阶段与 L1–L3 历史治理、模块化拼装与多栈落地（正式沉淀时已按 Unix 单一职责收敛为纯 UI 设计画布 `design-studio` + 单次冻结 `design-handoff` 交接包 + 开发侧按栈中间件，取消画布直连 Storybook/生产运行时与 AST 源码直写；原稿归档至 `raw/`） |
| [2026-12-11-peer-agent-runtime-testing-forensics](2026-12-11-peer-agent-runtime-testing-forensics/README.md) | 2026-12-11 | `verification`, `runtime`, `persistence`, `workspace`, `providers`, `guardrails` | `partially-adopted` | [#294 PLAN.md](../plans/2026-12-11-issue-294-guardrails-and-test-reshape/PLAN.md) | 本地只读取证 `t3code` / `orca` / `codeg` 三仓 46,000+ 提交的 A–F 六类生产缺陷、六大复杂 Test Harness 与反模式警示，支撑 Workloom 自底向上五层测试体系（L0–L4）与 Host-BDD 重塑 |
| [2026-12-13-peer-orchestrator-architecture-survey](2026-12-13-peer-orchestrator-architecture-survey/README.md) | 2026-12-13 | `orchestration`, `runtime` | `partially-adopted` | [架构 09](../architecture/09-orchestrator.md) · [M1.7](../milestones/M1.7.md) | T3 Code、Orca、CodeG 的委派链路、六类故障与 T3 V2 演进；部分采纳为只读派发、结算与回传目标 |

---

## 二、目录结构与命名规范

1. **一专题一目录**：固定路径为 `docs/refs/YYYY-MM-DD-<topic-slug>/`。
   - `<topic-slug>` 必须反映**真实讨论主题**（kebab-case 英文短名），禁止直接沿用聊天窗口默认标题或工具前缀（如 `Gemini-AI黑话解析`）。
2. **按 MECE 原则拆分主题笔记**：
   - 专题内必含 `README.md`（专题导航、背景摘要、共识总览、演进/冲突标注与沉淀映射表）。
   - 专题包含多个关注点时，按单一顶层主轴（如系统架构分层或问题域）拆分为 `01-xxx.md` ~ `0N-xxx.md`，每篇仅承载一个互斥主题，避免混排宏观流程、类型契约、伪代码与测试用例。
3. **原始导出留档（`raw/`）**：
   - 外部工具导出的原始聊天记录或 Canvas 副本统一放入 `docs/refs/YYYY-MM-DD-<topic-slug>/raw/`（如 `gemini-chat-YYYY-MM-DD.md`、`gemini-canvas-YYYY-MM-DD.md`）。
   - `raw/` 下文件**只读溯源、不作为日常上下文默认加载**，禁止正式文档直接引用 `raw/` 下的大体积对话流水账。

---

## 三、强制 Frontmatter 元信息

专题 `README.md` 与每篇提炼稿（`01-xxx.md` ~ `0N-xxx.md`）顶部必须包含如下 YAML Frontmatter：

```yaml
---
title: 专题或分篇标题
status: distilled          # raw | distilled | partially-adopted | graduated | superseded
non_normative: true        # 固定为 true，声明非现行规范
source: Gemini Chat & Canvas (YYYY-MM-DD)
domains: [orchestration, runtime]
open_questions: []         # 尚未拍板或与现行仓规待对齐的项
adopted_by: []             # 沉淀后回填正式路径，如 ["docs/decisions/00xx-xxx.md"]
---
```

状态定义：
- `raw`：仅存放原始导出，尚未去重提炼。
- `distilled`：已完成去重与 MECE 拆分，可供架构/ADR/计划预研参考。
- `partially-adopted`：部分结论已立项并沉淀到正式正文。
- `graduated`：核心结论已全部沉淀到 `architecture/`、`decisions/`、`product/` 或 `plans/`，本专题转为历史溯源。
- `superseded`：思路已被新方案整体替代。

---

## 四、正式文档引用红线与毕业闭环

1. **仅作背景溯源，正式正文必须自洽**：`docs/architecture/`、`docs/decisions/`、`docs/plans/` 可在“背景 / 动机 / 参考讨论”段落链接到 `docs/refs/<topic>/0X-xxx.md`，但正式规则必须在目标正文写完整，**禁止写“具体实现见 `docs/refs/...`”**。
2. **只引提炼稿或锚点，不引 `raw/`**：确保人类与 Agent 精准按需读取，不将百 KB 原始对话拖入上下文。
3. **采纳即双向回填**：结论被 ADR、架构或计划采纳时，在正式文档注明来源，并同步更新 `docs/refs/<topic>/README.md` 与对应分篇的 `adopted_by` 与 `status`。
4. **Agent 读取约束**：Agent 未获明确指令时，不得把 `docs/refs/` 内的伪代码、契约草案或测试金字塔视为现行约束（例如测试方案须优先服从本仓 [AGENTS.md](../../AGENTS.md) 与 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md)）。
