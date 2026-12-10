---
type: dashboard
milestone: M1.5
updated_at: 2026-12-10
---

# Workloom 进度

派生只读视图，正式合同以 GitHub Issue 为准。

## 手动聚焦

M1.5 已调整为两段推进：前期已完成对话流重构、目录导航与对话分支（#251）及项目/分支/Worktree 管理一期（#252，待实页验收），下一项优先重构设置页面与工作台偏好管理；随后推进 Pi 多驱动往返切换、跨实例上下文交接与工作台终端/文件结果。

<!-- auto:start -->

## 本地现场

主工作区：MyAgent (milestone/m1.5) · dev：0184f01e

计划：活动 6 · 归档 44

- [#252](docs/plans/active/2026-12-09-issue-252-workspace-branch-management/PLAN.md) · in-progress / pending
- [#255](docs/plans/active/2026-12-09-issue-255-settings-page-refactor/PLAN.md) · in-progress / pending
- [#256](docs/plans/active/2026-12-09-issue-256-pre-m15-foundation-refactor/PLAN.md) · in-progress / pending-e2e
- [#262](docs/plans/active/2026-12-09-issue-262-thread-diff-inspector/PLAN.md) · in-progress / pending
- [#265](docs/plans/active/2026-12-09-issue-265-governance-audit-remediation/PLAN.md) · in-progress / pending
- [#266](docs/plans/active/2026-12-09-issue-266-m15-full-audit-remediation/PLAN.md) · in-progress / pending

## M1.5: 对话流与工作区管理、设置重构及 Pi 多驱动内核

架构能力槽：1 / 6 已验落地（待拆票 4 项）

### 待拆票能力槽（docs/roadmap.json）

- `m1.5-settings-page-refactor`（L2 · track:flow）：设置页面重构与工作台偏好管理 · [架构参考](ui-design/DESIGN.md)
- `m1.5-pi-driver`（L1 · track:foundation）：Pi 驱动、同线程往返切换与终态证据 · [架构参考](docs/architecture/02-runtime-and-providers.md#候选检查与证据契约)
- `m1.5-context-handoff`（L1 · track:foundation）：跨实例上下文交接 · [架构参考](docs/architecture/02-runtime-and-providers.md#agent-接入采用-t3-code-的多驱动路线)
- `m1.5-workbench-tools`（L2 · track:flow）：终端与文件结果 · [架构参考](docs/architecture/03-workbench-and-tools.md#工具结果契约)


### 待我验收（state:pending-verify）

暂无。

### 进行中（state:in-progress）

暂无。

### 前沿可开工（state:ready）

- [#256](https://github.com/cacayue/workloom/issues/256) [Refactor][Foundation] Pre-M1.5 根基重构：交付与门禁真源、4A 实页取证闭环、Server 分层与 Desktop 状态收口
- [#266](https://github.com/cacayue/workloom/issues/266) [Refactor][Foundation] M1.5 全仓业务源码、文档对齐、脚本门禁与测试架构审查收敛（D1–D6）

## Engineering Health / 工程治理轨道

Governance 开放事项：3

### 治理主题索引

- 体验里程碑进度投影、一键归档与二维 Roadmap 账本：[#50](https://github.com/cacayue/workloom/issues/50) [#70](https://github.com/cacayue/workloom/issues/70) [#72](https://github.com/cacayue/workloom/issues/72)
- pnpm flow 轨道探针、增量快检、Git Hooks 与四层 Agent 协议：[#64](https://github.com/cacayue/workloom/issues/64) [#65](https://github.com/cacayue/workloom/issues/65)
- 根 AGENTS 推进准则与重构量化质量指标约束：[#24](https://github.com/cacayue/workloom/issues/24) [#41](https://github.com/cacayue/workloom/issues/41)
- 切片交付工具链：[#84](https://github.com/cacayue/workloom/issues/84)
- 路线图周期校准：[#114](https://github.com/cacayue/workloom/issues/114)
- 桌面无障碍（WCAG AA）治理与四层门禁：[#91](https://github.com/cacayue/workloom/issues/91) [#104](https://github.com/cacayue/workloom/issues/104) [#105](https://github.com/cacayue/workloom/issues/105) [#106](https://github.com/cacayue/workloom/issues/106) [#107](https://github.com/cacayue/workloom/issues/107) [#108](https://github.com/cacayue/workloom/issues/108) [#109](https://github.com/cacayue/workloom/issues/109)
- 反 AI Slop 体检、Knip 阻断门禁与运行时稳健性治理：[#90](https://github.com/cacayue/workloom/issues/90) [#102](https://github.com/cacayue/workloom/issues/102) [#117](https://github.com/cacayue/workloom/issues/117) [#118](https://github.com/cacayue/workloom/issues/118) [#119](https://github.com/cacayue/workloom/issues/119) [#120](https://github.com/cacayue/workloom/issues/120) [#121](https://github.com/cacayue/workloom/issues/121)
- 可执行设计契约、离线同构 Storybook、逻辑预审剧本与 ui:inspect：[#126](https://github.com/cacayue/workloom/issues/126) [#143](https://github.com/cacayue/workloom/issues/143) [#144](https://github.com/cacayue/workloom/issues/144) [#145](https://github.com/cacayue/workloom/issues/145) [#146](https://github.com/cacayue/workloom/issues/146) [#147](https://github.com/cacayue/workloom/issues/147) [#148](https://github.com/cacayue/workloom/issues/148)
- 测试与验证架构定型（Desktop 4A 单一观测入口与后端 4B 确定性边界）：[#150](https://github.com/cacayue/workloom/issues/150) [#161](https://github.com/cacayue/workloom/issues/161)
- 研发期本地可插拔 0.8B 决策路由服务与技能路由增强：[#140](https://github.com/cacayue/workloom/issues/140) [#165](https://github.com/cacayue/workloom/issues/165)

## 漂移检查

> [!warning]
> - [#265](docs/plans/active/2026-12-09-issue-265-governance-audit-remediation/PLAN.md) 对应 Issue 已关闭，请运行 pnpm run plan:archive 265 归档。
> - 当前里程碑存在 4 项未拆票能力槽（m1.5-settings-page-refactor、m1.5-pi-driver、m1.5-context-handoff、m1.5-workbench-tools），请对照 ROADMAP.md 拆票后再判定收口。
> - 远端里程碑 M1.3 已关闭，但仍有待验收能力槽（m1.3-restart-recovery、m1.3-workbench-i18n）。
> - 本地附加工作树 6 个，超过盘点阈值 3；请核对活跃与已合入切片。

## 体验路线

```mermaid
flowchart LR
  F["基础代码架构 -"] --> S_M1_5
  E["核心体验链路 -"] --> S_M1_5
  S_M1_1["M1.1 · 已达成"] --> S_M1_2["M1.2 · 已达成"] --> S_M1_3["M1.3 · 已达成"] --> S_M1_4["M1.4 · 已达成"] --> S_M1_5["M1.5 · 0/0 · 槽位 1/6"] --> S_M1_6["M1.6"] --> S_M1_7["M1.7"] --> S_M1_8["M1.8"] --> S_M2_1["M2.1"] --> S_M2_2["M2.2"] --> S_M2_3["M2.3"] --> S_M2_4["M2.4"] --> S_M3_1["M3.1"] --> S_M4_1["M4.1"] --> S_TBD["TBD"]
```

挂起事项（state:parked）：3

<!-- auto:end -->

[全局路线图](ROADMAP.md) · [架构路线](docs/architecture/README.md) · [计划](docs/plans/README.md) · [Obsidian 视图](docs/progress.base) · [延迟事项](TODOS.md)
