---
name: workloom-guide
description: Workloom 技能自动导引总入口。按任务阶段与当前授权选择方案设计、拆票与可视化、UI 设计与人工签字、实现与审查、验证、排障或交接。desktop 固定走 4A，核心写测试须明确授权；用 wait-what 暂停并重讲。Use for multi-step Workloom tasks or skill routing. Skip for trivial edits, simple Q&A, explicit skill invocations, or narrow delegated tasks.
---

# Workloom Guide · 技能自动导引总入口

你不需要记住 60+ 个 Skill 名称。本入口负责按当前任务阶段自动选路、加载目标 `SKILL.md` 并在阶段收尾提示下一步。

## 1. 直通逃生阀（何时直接跳过）

以下情况直接处理，**不触发**本导引，避免多余仪式感：
- 主仓 `pnpm flow` 判为 `DIRECT_FIX`：修改 → `pnpm run check:fast` → 按授权提交，不拆票、不做双轴审查、不逐项评论；
- 纯概念问答、单行/单点小修改；仅改文案、间距等且不改变布局结构、交互或状态矩阵的 UI 微调，可直通 Dev 和 4A；
- 用户已显式指定具体 Skill 名称；
- 被派发执行单一窄任务的子 Agent。

## 2. 全局中断纠偏（内置 `wait-what`）

无论当前处于哪条流，只要用户发出“等等 / 没听懂 / 太抽象 / 重讲一下 / 跳太快 / `wait-what`”等信号：
1. **立即暂停原流程推进**，不继续往下改代码或抛更多结论；
2. 补齐用户缺失的上下文，用直白短句 + [产品术语表](../../../docs/product/glossary.md) 重新讲清当前所处位置、问题与选项；
3. 涉及结构、状态或调用关系时，顺手调用 [visual-answer](../thinking-and-planning/visual-answer/SKILL.md) 补一张直观图；
4. 待用户确认理解后，只恢复原已授权的动作。

## 3. 两条红线门禁（高于一切下游 Skill）

1. **开发写入先绑 Issue**：讨论、调研和任务拆分建议只在对话交付；除上述直修外，任何代码、文档、配置或 Skill 写入前，必须先经 [github-issue-first-delivery](../delivery-operations/github-issue-first-delivery/SKILL.md) 绑定覆盖范围的本仓 Issue 并核对授权；Track B 先运行 `pnpm delivery start` 进入独立工作树，再写 ADR、计划或代码，禁止在主仓切分支，见 [根 AGENTS](../../../AGENTS.md)。
2. **默认不写测试**：按[测试编写边界](../../../docs/handbook/standards/engineering-and-writing.md#测试编写边界)，默认走 4A，只运行已有验证并如实汇报。desktop 不设自动化断言套件，前端修复也固定走 4A。仅核心包及治理脚本的确定性边界可在明确授权后进入 4B。运行已有测试不授予新增、修改或删除测试文件的权限。

## 4. 意图判定与 Skill 组合纪律

可用 `pnpm router route "<用户请求摘要>"` 快筛。路由器只加速选路；仍须读取目标 `SKILL.md` 原文并核对人工授权。

### 问路 vs 干活
- **复杂或含混任务**：开头用一句话复述本轮交付什么、做到哪就停。
- **问路/选型**（“我该用哪几个 skill / 怎么走流程？”）→ 只给出推荐路径、先后顺序与首步建议，**不动手改文件**。
- **直接推进任务** → 定位当前流与阶段，打开对应 `flows/*.md`，**必须先读取命中的目标 `SKILL.md` 原文再执行**（本导引与剧本中的简介仅用于选路，不得凭摘要盲跑）。
- **推荐或读取 Skill / 方法不等于启动完整工作流，也不改变当前授权**。只执行当前交付物需要且已经授权的步骤。

### 组合铁律：「1 个流程主 Skill + 0~2 个正交技能 + 跨阶段顺序交接」
- **流程型主 Skill 每轮只能有 1 个**（如 `grill-with-docs`、`architect`、`to-spec`、`to-tickets`、`diagnosing-bugs`、`code-review`、`safe-refactoring-executor`），禁止同轮混用两个抢对话节奏的流程 Skill；
- **正交技能可同轮叠加 0~2 个**：
  - 域规范护栏（如 `github-issue-first-delivery`、`workloom-frontend` + `modern-web-guidance`、`domain-modeling`、`codebase-design`）；
  - 表达/工具挂件（如 `visual-answer`、`humanizer-zh`、`unslop`、`safe-file-write`）。
- **跨阶段任务必须顺序交接**：即使要求“一口气跑完设计→拆票→画图”，也要按阶段依次完成、读取下一阶段 `SKILL.md` 后再推进，不把多阶段规则糊在同一轮里。

## 5. 全流程导航总图（按需读取对应剧本）

前端新功能走 **Plan → UI → Dev**：流 1 明确业务规格与状态矩阵 → [workloom-ui-design](../workloom/workloom-ui-design/SKILL.md) 交付同构 TSX 和页面 Story，停在 UI 人工审查签字闸门 → 签字后由流 3 [workloom-frontend](../workloom/workloom-frontend/SKILL.md) 接入真实业务。显式指定技能或直修轨道不免除新页面、新面板、复杂弹窗及布局重构的签字要求。

| 场景 / 阶段 | 目标与主链路 | 细化剧本（命中再读） |
| --- | --- | --- |
| **流 1 · 方案设计** | 跨会话且未决问题相互依赖时，直接用 `wayfinder` 梳理决策地图；存在 2+ 条独立证据链或需异构视角交叉核验时，先输出并行分析草案，获派发授权后再执行；其余设计任务：摸底 → 头脑风暴与追问（`grill-with-docs` / `grilling` / `domain-modeling`）→ 骨架完善（`architect` + `codebase-design`）→ 细节收敛与挑刺（`to-spec` / `interrogate`） | [design-and-plan.md](flows/design-and-plan.md) |
| **流 2 · 计划拆分与可视化** | 垂直切片拆票（`to-tickets`）→ 依赖/路线图可视化（`visual-answer`）→ 按阶段边界决策树选下一步 | [design-and-plan.md](flows/design-and-plan.md) |
| **流 3 · 规范执行与 Review** | Issue 与 worktree 接入 → 按域实现 → 构建与波及面自查（`blast-radius`）→ 双轴审查（`code-review` + `review-goal-progress`）→ 按授权提交与回写 | [execute-and-review.md](flows/execute-and-review.md) |
| **流 4 · 验证与独立测试** | **4A** 默认只跑已有验证，不改测试文件；**4B** 仅核心边界获明确写测授权后，用 `workloom-test` 与专项技能编写和取证 | [testing-and-verify.md](flows/testing-and-verify.md) |
| **旁路 · 排障 / 摸底 / 交接 / 资产维护** | 复杂排障、源码与设计理由、状态速览、恢复或暂停、按需复盘、资产维护 | [side-flows.md](flows/side-flows.md) |

> 长尾技能与完整登记表不在此重复列举，按需查 [核心白名单索引](../SKILLS_INDEX.md) 与 [全量活动目录](../CATALOG.md)。

## 6. 阶段收尾：下一步罗盘（Next-Step Compass）

可用 `pnpm router next --stage <阶段> "<结论与授权状态>"` 复核收尾动作。建议不能替代人工授权；证据不足时停在当前边界。

仅在主仓 `milestone/<id>` 集成或收口时运行 `pnpm progress:sync` 刷新根目录 [PROGRESS.md](../../../PROGRESS.md)。

子阶段完成时，按[阶段边界决策树](flows/design-and-plan.md#23-阶段边界决策树)选择下一步。需要交接或用户决策时，用 2–3 行说明已完成事项、下一步和待确认项；已授权的下一步可直接推进，不必逐阶段等一句“继续”。

跨入建单、文件写入、写测试、派发、提交、推送或发布等授权边界前，明确要执行的动作并核对相应授权。含糊的“继续”不能升级授权；缺少授权时，在边界处停下并说明需要确认什么。

```markdown
> **流程导引**：已完成 `<流 X · 阶段名>`
> **建议下一步**：`<动作与范围>`
> **待确认**：`<阻塞决定或所需授权；无则省略>`
```
