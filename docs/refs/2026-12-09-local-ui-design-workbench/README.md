---
title: 本地化自然语言 UI/UX 设计与多轮精修工作台预研专题（2026-12-09）
status: graduated
non_normative: true
source: Gemini Chat Combined Export (2026-12-09 / exported 2026-12-10)
domains: [ui-design, workbench, storybook, verification, tooling]
open_questions: []
adopted_by:
  - docs/decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md
  - docs/architecture/10-ui-design-canvas.md
---

# 本地化自然语言 UI/UX 设计与多轮精修工作台预研专题

> **已毕业声明（`graduated`）**：本专题核心结论已于 2026-12-10 正式沉淀并收敛至 [ADR 0022](../../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md) 与 [10 UI 设计画布与设计交接管道](../../architecture/10-ui-design-canvas.md)（关联工作台回嵌边界见 [03 工作台、插件与工具呈现](../../architecture/03-workbench-and-tools.md#设计编辑器边界)）。正式方案按 Unix 单一职责取消了早期讨论中的“画布直连 Storybook 双向闭环、`data-source-loc` 源码定位探针与 `tldraw` 候选”，收敛为“纯 UI 设计画布 `design-studio`（HTML/CSS 沙盒 + 静态 PNG 对比）→ 单次冻结 `design-handoff/<feature>/` 交接包 → 开发侧按栈中间件与参考层”，同时完整保留本仓已合入的 [ADR 0015](../../decisions/0015-ui-engineering-contract-and-isomorphic-storybook.md) 与 [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md)（`apps/desktop` 固定走 4A，不设自动化断言套件）。本目录此后仅作历史预研溯源，冲突时无条件以正式正文与源码为准。  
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

---

## 三、原未决问题收敛与正式沉淀去向（2026-12-10）

| 原预研未决项 / 早期草案分歧 | 正式拍板结论 | 正式规范落点 |
| --- | --- | --- |
| 视觉稿/功能稿与本仓 `ui-design/`、Storybook 契约如何衔接（含 `ui-spec.md` 字段统一） | 画布签字导出单次冻结的 `design-handoff/<feature>/`（正式统一命名为 `spec.md` + `tokens.json` + `screens/*.html` + `previews/*.png`）；Workloom 开发侧将 `tokens.json` 确定性转入 `ui-design/DESIGN.md` 的 `yaml design-tokens` 块并经 `pnpm tokens:sync` / `tokens:check` 校验，沿用 [ADR 0015](../../decisions/0015-ui-engineering-contract-and-isomorphic-storybook.md) 离线同构 Storybook | [ADR 0022 D3–D4](../../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md#d3交接包契约) · [10 交接包契约](../../architecture/10-ui-design-canvas.md#管道design-handoff-交接包契约) |
| 审阅工作区载体选型（是否直连 Storybook 视口、画板容器选型及 `data-source-loc` 源码定位） | 放弃画布直连 Storybook/生产运行时、`tldraw`（商业水印许可）及构建期源码探针（`code-inspector-plugin` / `bippy` / SourceMap）；独立 `tools/design-studio/` 采用 `@xyflow/react` v12（MIT）承载 HTML/CSS 隔离沙盒与静态 PNG 对比两种原语，经 `StudioHostAdapter` 单缝回嵌 Workloom `[对话 \| 画布]` | [ADR 0022 D1–D2、D5–D6](../../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md#d1三段式-unix-解耦) · [10 模块边界](../../architecture/10-ui-design-canvas.md#工具-1design-studio-模块边界) · [03 设计编辑器边界](../../architecture/03-workbench-and-tools.md#设计编辑器边界) |
| Playwright 截图与视觉回归如何对齐 [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md) | `playwright-core` 仅用于锁定视口/主题生成 `previews/*.png` 基准图及 PNG 对比画板的 `review-diff.md` 红框裁剪，属人工设计审阅材料而非自动化断言套件；`apps/desktop` 继续固定走 4A 实页验收 | [ADR 0022 关系表](../../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md#与既有决定的关系) · [10 最后 10% 比对](../../architecture/10-ui-design-canvas.md#最后-10png-并排比对与-review-diffmd) |
| 受限旧系统（老 Vue / WPF / Avalonia）转译适配器是否纳入范围 | 纳入「工具 2：开发侧转换中间件与参考层」（Phase 3）：以非 AI 确定性脚本将 `tokens.json` 转为 CSS/SCSS 变量或 XAML `ResourceDictionary`，配合按栈 Skill、控件白名单与真机截图回贴 PNG 对比画板收敛还原偏差 | [ADR 0022 D4](../../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md#d4开发侧按栈插拔workloom-基线不变) · [10 工具 2](../../architecture/10-ui-design-canvas.md#工具-2开发侧转换中间件与参考层) |
