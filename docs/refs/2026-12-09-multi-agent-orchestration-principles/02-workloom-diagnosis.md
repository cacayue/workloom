---
title: 02. Workloom 现行编排蓝图与研发流核查（现状边界、Git 观察与优先验证评估）
status: distilled
non_normative: true
source: ADR 0020/0018 Audit & Git History Verification (2026-12-09)
domains: [orchestration, workflow, verification]
open_questions:
  - 后续切片需补录“引入版本、首次发现渠道、先前通过的检查回执”，以验证交互缺陷在哪个环节漏出
  - 如何评估中小体验切片在 workloom-guide 中的前期文档投入与实机反馈速度的平衡
adopted_by: []
---

# 02. Workloom 现行编排蓝图与研发流核查

本文严格区分**已实现底座（[ADR 0018](../../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md)）**与**尚未实现的目标架构（[ADR 0020](../../decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md) / [09-orchestrator.md](../../architecture/09-orchestrator.md)）**，核清现行蓝图已经覆盖的能力与真实差距，并基于仓库 `git` 历史给出克制、可复现的研发流观察与多 Agent 分层验证建议。

---

## 一、现行编排蓝图的构建溯源与已有能力边界

Workloom 的 M1.6 目标编排器源于 2026-12-03 的 32 轮问答与 11 题 Grill-with-me 讨论（原始溯源见 [2026-12-03-workloom-orchestration](../2026-12-03-workloom-orchestration/README.md)），并经正式定稿收敛至 [ADR 0020](../../decisions/0020-workbench-step-orchestrator-and-interaction-boundaries.md) 与 [09-orchestrator.md](../../architecture/09-orchestrator.md)（注意：正式定稿相较早期讨论原稿已取消“每步反向回写 `plan.md`”，并按 ADR 0012/0015 裁掉 `ariaSnapshot` 断言门禁）。

为避免稻草人批评，先明确列出**现行目标蓝图已经包含的设计能力**：
1. **单写者隔离与真源收敛**：跨功能用独立 Worktree，同功能 Worktree 内强制 `maxConcurrency = 1` 串行自动接棒；以 `host-state.db` 存调度与交接回执（`<=200` 字摘要 + `git diff --stat` + 原始 `EvidenceRef`），以 Git 工作区为代码真源。
2. **并非纯黑盒的抽屉观测与中途干预**：[09-orchestrator.md](../../architecture/09-orchestrator.md)（“隐藏子线程”“人工接管”“三区 UI 职责分工”与“主路径与四条关键支线”节）已明确设计：
   - 展开右侧抽屉某一步时，按需订阅对应 `childThreadId` 的实时工具时间线与终端日志；
   - 当前步运行时，可在抽屉直接热编辑/增删尚未启动的 `queued` 步骤；
   - 支持父线程随时取消与重规划（保留已 `completed` 产物）；
   - 挂起后支持用户在 IDE 手改代码，并按工作区指纹校验选择“携人工 diff 恢复推理”或“跳过推理直接校验”。
3. **两层外置路由与确定性护栏**：M1.6 目标配置为父代理（强推理）+ 串行实现子代理（主力编码）两层外置路由（经权限/槽位/预算过滤，且 `submit_serial_steps` 已预留单步 `target` 路由字段）；配套步骤约定的确定性 `verifying` 门禁（最多自动回炉 2 次）、三道执行期看门狗与三域正交聚焦卡（`ask / approve / gate`）。
4. **Desktop 4A 验证并行定义**：[09-orchestrator.md](../../architecture/09-orchestrator.md)（“协议、同步、模型路由与验证对齐”节）明确 Desktop UI 走 ADR 0012/0015 的 4A 闭环（静态检查 → 同构 Story → `ui:inspect` 离屏观测 → 实页验收），并未把整体验收等同于仅跑 typecheck/lint。

---

## 二、现行蓝图与研发流的 4 处真实差距（精确边界版）

剥离掉已覆盖的能力后，对照 [01-canon-and-axioms.md](01-canon-and-axioms.md) 的 5 条建议原则与日常 T3 研发体验，真正值得关注的是以下 **4 处具体差额**：

### 1. 缺少“运行态行为 QA + 独立审查”作为步骤级自动反馈节点
- **事实边界**：[09-orchestrator.md](../../architecture/09-orchestrator.md)（“确定性门禁、执行期看门狗与工具裁剪”节）将步骤 `verifying` 定义为“运行步骤约定的确定性检查命令”，而 Desktop 的 4A 实页验收位于切片交付后端。
- **真实缺口**：在 M1.6 目标编排器的角色设计与自动回炉环中，**没有把“独立上下文代码/规格审查”与“连真实运行态服务的自动化交互 QA（如 Playwright/Computer-use 按用户旅程实测）”设为可自动打回编码步的一等公民节点**。因此，确定性脚本覆盖不到的布局遮挡、跳转偏差、跨组件联动与协议边缘情况，仍主要依赖人工在末端实机操作发现。

### 2. 未把已落地的 `Steer` 能力开放为“运行中子步抽屉直连插话”
- **事实边界**：[ADR 0018](../../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md)（“决定与范围”第 2 节）已在底座实现运行中 `Steer`（`delivery_mode = 'steer'` 统一入账 `thread_inputs`）；而 `09-orchestrator.md` 目前的中途介入集中在“改未启动的 `queued` 步”、“取消重规划”或“挂起后通过聚焦卡/IDE 手改接管”。
- **真实缺口**：当用户在抽屉实时看到**正在运行的 `childThreadId`** 出现理解偏差时，蓝图尚未明确提供“直接对该运行中子步发送受控 `Steer` 指令纠偏”的轻量交互，距离 Runner 强调的“随时切进终端敲一句拉回正轨”仍差最后一公里。

### 3. 控制面防御机制与具体“串行步骤状态机”耦合偏紧
- **事实边界**：`ADR 0020` 将“单写锁、权限收窄、高危 `approve` 拦截”等通用安全边界，与“同功能有序步骤队列、固定 2 次回炉计数、3 道具体阈值看门狗、父子串行接棒状态机”一并写入同一套编排控制面规格。
- **演进风险**：前者是跨模式不变的安全护栏，后者是面向特定多步交付流程的策略参数。耦合过紧会提高 M1.6 首版落地成本，且未来需要切换或新增其他协作模式（如只读多模型方案碰撞、或编码⇔QA/Review 轻量双人闭环）时，容易牵动核心状态机修改。

### 4. 当前 T3 人工研发流的“单切片微瀑布 + 里程碑级敏捷”特征与客观 Git 观察
当前在 T3 中按 [workloom-guide](../../../.agents/skills/workloom-guide/SKILL.md) 推进的实操流程（头脑风暴 → 计划文档与 UI Story 审查 → 派新 Agent 在 Worktree 开发 → 新 Agent 审查 → 人工实机验收并按需调整里程碑），本质上是**人工充当总调度器（Human-as-Orchestrator）的多阶段接力**，并非 Agent 间自主实时博弈的 Team Agent。

结合截至 `d9c6c3ca`（2026-12-09）的仓库 `git` 记录，可复现的客观观察与**证据边界**如下：
- **客观提交分布**：对固定端点 `d9c6c3ca` 运行 `git log -150 d9c6c3ca --format=%s`（含 merge commit）按 Conventional Commit 标题前缀统计：`docs` 45、`feat` 38、`merge` 20、`fix` 18、`chore` 18、`refactor` 7（另含 1 条 `build` 及 3 条非标准格式合并提交）；其中 `#261`（`d3abd28a`）变更 24 个文件（+404/-80），包含 `PLAN.md`（68 行）、`analysis.md`（47 行）、`design.md`（71 行）合计 186 行文档。
  - *证据边界*：提交计数与文档行数不能直接换算为人工耗时或等待时长，且 `chore` 包含归档、进度同步、基线合并等多种杂项，不应全部归为“文档开销”。
- **可核实的近期交互/链路修补样本**：
  - `054f0056`（16:43，补齐 `#257` 右侧工作面双语与激活标签自动滚入可视区）：经 `git merge-base --is-ancestor 054f0056 c4f524b4` 核验，属于 PR `#258`（`c4f524b4`，17:18）**合入前**的随 PR 修补，而非合入后返工；
  - `#261`（`d3abd28a`，补齐对话文件链接全协议解析、图片预览与受控下载）：`analysis.md` 记录了真实 Codex 消息中 `sandbox:` 等文件链接不可点击的问题，属于相邻对话文件链接链路的真实缺口（不能仅因时间相邻全部记作 `#257` 引入的返工）；
  - `45d7c896`（将活跃对话底部输入区改为常规 Flex 分栏消除正文遮挡，紧随 `#248` / PR `#249` `461b3986` 合入之后）；
  - `d9c6c3ca`（修复诊断入口未跳转至系统设置分区，紧随 `#255` / PR `#260` `db5cf92d` 合入之后）。
  - *证据边界*：以上 `git` 记录证明了代码具体修了什么以及提交先后顺序，但**不能独自证明**缺陷首次由谁、以何种方式发现，或此前当次 4A/静态检查的完整回执（如确需做漏检归因，后续应补录各切片的当次验收回执）。
- **基础重构与路线图调整的客观事实**：`#256`（Pre-M1.5 foundation refactor）实际涵盖协议解码统一（`19f7709c`）、非空 SQLite 基线回放（`502f72af`）、服务端单向层边界守卫（`dd442066`）、现场验证证据记录（`d863c386`）等架构基础整理；`d4619b8d` 将已前期推进的 `#251`（对话流重构）、`#252`（工作区管理）与 `#255`（设置重构）正式纳入 M1.5 前半段，Pi 多驱动紧随其后。这两项体现了**通过里程碑节点持续重排优先级与还清基础债的迭代机制**，不能简单归因为单一 UI 返工。

---

## 三、多 Agent 在 Workloom 中的三梯队优先验证建议

评估多 Agent 不应以“像不像人类团队”为标准，而应按“是否直接缓解当前人工末端试玩与审查负荷、且避免多写者冲突”分梯队验证：

| 梯队 | 建议形态 | 推荐定位 | 核心考量 |
| --- | --- | --- | --- |
| **建议最先验证（第一梯队）** | **单写者开发 ⇔ 独立运行态 QA + 独立代码/规格 Review 打回闭环** | 优先试跑并实测缺陷拦截效果 | 保持单写者避免隐性写冲突，把“真实运行态点一遍 + 无开发历史污染复核”前移到交付给真人之前；需同步对比“同模型新会话 vs 异构厂商模型”的实际检出收益 |
| **第二梯队（随 M1.6 校准推进）** | **跨功能独立 Worktree 并行 + 解耦版多模型步骤编排 + 运行中 `Steer`** | 作为 M1.6 编排器演进主轴 | 在单切片质量更稳后再放大并行度；复用已落地 [ADR 0018](../../decisions/0018-inbox-continuation-and-causal-timeline-kernel.md) 单车道内核、补齐抽屉内对运行中子步直接 `Steer` |
| **暂缓/限域验证（第三梯队）** | **同工作区多写者自由 P2P Team / Swarm** | 编码写入期暂不作为默认模式 | 写密集场景易触发隐性决策冲突与高 Token 开销；仅建议在**纯只读的前期方案探索/多模型评审**中探索轻量并发碰撞 |
