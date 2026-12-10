---
title: 本地化自然语言 UI/UX 设计与多轮精修工作台预研专题（2026-12-09）
status: distilled
non_normative: true
source: Gemini Chat Combined Export (2026-12-09 / exported 2026-12-10)
domains: [ui-design, workbench, storybook, verification, tooling]
open_questions:
  - 视觉稿向功能稿转译时，是否统一沉淀为项目级 DESIGN.md 与标准 Token Schema，以及如何与本仓现有 ui-design/ 和 Storybook 契约衔接
  - 审阅工作区的最小 MVP 载体是复用现有 Storybook 隔离视口 + 轻量 Pan-Zoom 容器，还是独立多视口审阅面板
  - 原讨论中的 Playwright 无头截图与 axe-core/视觉回归校验在落地到 apps/desktop 时，必须严格对齐本仓 ADR 0012（固定 4A、禁用自动化断言套件）
  - 面向受限旧系统（老 Vue / WPF / Avalonia）的“Web 视觉中间层 → 目标栈转译”适配器是否纳入 Workloom 规划范围
adopted_by: []
---

# 本地化自然语言 UI/UX 设计与多轮精修工作台预研专题

> **非规范声明（`non_normative: true`）**：本专题为外部讨论的去重提炼稿，不构成现行规范、架构真源、实现合同或测试门禁。凡涉及前端验证与自动化测试方案，须优先服从本仓 [AGENTS.md](../../../AGENTS.md) 与 [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md)（`apps/desktop` 固定走 4A，不设自动化断言套件）。  
> **原文件名与目录勘误**：原始暂存目录为 `2026-12-09_UI_design/`，原文件因第 1 轮询问 FigCraft 阶段而被导出插件命名为 `Gemini-Combined_FigCraft_项目阶段-2026-12-10.md`；实际全文共 20 轮问答，主题涵盖开源 UI 设计工具选型避坑、第一性原理需求建模、视觉稿/功能稿双阶段工作流与模块化拼装架构。原稿末尾 `Canvas 内容`（内容块 1–20）为 AI 1–20 回复的纯文本重复副本，本专题已去重并归档原稿至 `raw/`。

---

## 一、专题导航（按“调研 → 需求 → 流程 → 架构”MECE 划分）

| 分篇文档 | 核心关注点 | 覆盖内容 | 溯源轮次 |
| --- | --- | --- | --- |
| [01-landscape-and-tooling-audit.md](01-landscape-and-tooling-audit.md) | 外部工具、生态与社区范式调研 | FigCraft / Penpot / `open-pencil`（含 OOM 与 CJK 内存泄漏排查）/ `ZSeven-W/openpencil`（并发边界）/ Grida / Pencil 评估；Orca vs OpenDesign 范式对比；Figma / Canva / Stitch 性能取向；X / Reddit / 知乎社区实践；自然语言 UI 设计 Skills 生态 | 第 1–3、5–8、10、12–13、20 轮 |
| [02-first-principles-and-requirements.md](02-first-principles-and-requirements.md) | 第一性原理、系统需求与工程红线 | 4 条不可约简公理；现代 UI 开发 6 层结构与组件之外最易遗漏的 5 块工程内容；4 大系统级功能需求；内存、Token 与工程主权 3 条非功能红线及本仓 ADR 0012 对齐提示 | 第 11、14–15 轮 |
| [03-two-stage-design-and-review-workflow.md](03-two-stage-design-and-review-workflow.md) | 双阶段设计模型、审阅验收与历史治理 | 视觉稿（低频项目级）与功能稿（高频 Feature 级）正交分离及四步闭环；设计阶段三大优先级主干；人工审阅 4 项把关动作；交付研发 4 项定稿留痕；L1/L2/L3 三层低内存历史治理 | 第 16–18 轮 |
| [04-modular-architecture-and-adoption.md](04-modular-architecture-and-adoption.md) | 开源组件筛选铁律、乐高拼装蓝图与多栈落地 | 无 OOM 三条替代路径与 CLI 相对重型 MCP 的 Token 经济性；4 条开源筛选硬原则与 4 步核心代码提炼法；5 层乐高拼装蓝图；Storybook 双向共用与受限旧系统（老 Vue / WPF / Avalonia）适配策略；3 步最小可行落地顺序 | 第 4、7、9、11、19–20 轮 |

### 原始只读归档（`raw/`）
> 仅供溯源核查，**禁止正式文档直接引用或默认拖入 Agent 上下文**：
- `raw/gemini-chat-2026-12-10.md`：完整 20 轮问答及末尾纯文本重复 Canvas 块的组合导出原稿（167 KB）。

---

## 二、核心讨论收敛总览

| 序号 | 决策维度 | 讨论收敛结论 | 详述位置 |
| --- | --- | --- | --- |
| 1 | **重型矢量引擎取舍** | 放弃强耦合 Rust/Wasm 单体设计器（FigCraft）与易触发 CJK 字体内存泄漏及 `.fig` 全量 OOM 的重型画布内核（早期 `open-pencil`）；首选**轻量 Pan-Zoom 容器 + 浏览器原生 DOM / Storybook 隔离沙盒** | [01](01-landscape-and-tooling-audit.md) · [04](04-modular-architecture-and-adoption.md) |
| 2 | **执行通道与并发边界** | 多轮局部精修优先用 **CLI 单指令收口**（读局部 → Patch → 校验 → 精简 JSON 摘要），避免挂载 100+ 重型 MCP 工具的固定 Token 浪费；**首轮 0→1 多方向发散可并发，进入人工逐轮局部微调切回单 Agent** | [01](01-landscape-and-tooling-audit.md) · [04](04-modular-architecture-and-adoption.md) |
| 3 | **双阶段设计分离** | 将**视觉稿**（项目级低频，固化为 `DESIGN.md` + Token）与**功能稿**（Feature 级高频，交付可运行原型/Stories + `ui-spec.md`）正交解耦，消除“每次改业务顺带漂移视觉”与 Token 浪费 | [03](03-two-stage-design-and-review-workflow.md) |
| 4 | **设计阶段核心抓手** | 先锁**信息架构与空间骨架**，再补**核心状态与交互流转**（空/加载/错误/确认），最后以 **`DESIGN.md` Token + 现有组件白名单**锁住风格；交付研发保留基线快照、复用清单、空间约束与状态矩阵 | [02](02-first-principles-and-requirements.md) · [03](03-two-stage-design-and-review-workflow.md) |
| 5 | **三层轻量历史治理** | 拒绝内存无限深拷贝撤销栈与多副本文件堆砌；采用 **L1 `N=2` 滑动热对比**（Current vs Previous）+ **L2 `ui-spec.md` 极简决策日志** + **L3 Git 关键里程碑提交** | [03](03-two-stage-design-and-review-workflow.md) |
| 6 | **跨技术栈适配** | 上游契约、批注、CLI Patch 与历史层保持统一，仅在**视口渲染与落盘适配器**分叉：现代 Web 直连 Storybook 双向闭环；受限旧系统（老 Vue / WPF / Avalonia）可先用 Web/CSS 中间层快速定稿，再按目标栈规范与控件白名单转译 | [02](02-first-principles-and-requirements.md) · [04](04-modular-architecture-and-adoption.md) |
| 7 | **Skills 克制融合** | 不全量挂载多个设计 Skill；仅常驻极简 `DESIGN.md` + 反模板底座，按阶段按需引入多方向对比（`oil-ui` 思路）与分阶段评审精修（`impeccable` 思路） | [01](01-landscape-and-tooling-audit.md) |
