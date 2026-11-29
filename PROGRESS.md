---
type: dashboard
milestone: M1.3
updated_at: 2026-11-29
---

# Workloom 进度

派生只读视图，正式合同以 GitHub Issue 为准。

## 手动聚焦

M1.2 已合入 `dev` 并收口里程碑；当前在 `milestone/m1.3` 推进 M1.3（已上线 [全局路线图](ROADMAP.md) 领域×阶段二维对账，完成 `#62`/`#63`/`#73` 会话与草稿底座，正推进 `#76`–`#82` 权限审批、SSE 实时流与工具时间线切片；Pi 驱动与底部终端入口待拆票）。

<!-- auto:start -->

## 本地现场

主工作区：MyAgent (milestone/m1.3) · dev：82ae37a3

计划：活动 1 · 归档 12

- [#92](docs/dev-plan/active/2026-11-29-issue-92-conversation-baseline-and-m1-4/PLAN.md) · planned / pending

## M1.3: Pi 驱动与基础工具

总进度：9 / 16 已关闭
架构能力槽：5 / 9 已验落地（待拆票 2 项）

### Step 1 · 基础代码架构（track:foundation）

4 / 6 已关闭；未关闭：[#94](https://github.com/cacayue/workloom/issues/94) [Feature][Runtime] 时间线轻量元数据投影、真实穿插顺序与统一中文耗时工作组 (P0-2)、[#92](https://github.com/cacayue/workloom/issues/92) [Feature][Conversation] P0 对话底债清零与 M1.4 演进契约底座

### Step 2 · 核心体验链路（track:flow）

5 / 10 已关闭；未关闭：[#95](https://github.com/cacayue/workloom/issues/95) [Feature][Conversation] 结构化问答（user_input）契约升级与内联选择卡片 (P0-3)、[#93](https://github.com/cacayue/workloom/issues/93) [Feature][Conversation] 思考强度 Turn 级热切、默认归一化、Per-Model 记忆与切换分割线 (P0-1)、[#89](https://github.com/cacayue/workloom/issues/89) [Feature][Desktop] 侧边栏线程钉选（Pin）与顶部置顶工作集、[#88](https://github.com/cacayue/workloom/issues/88) [Feature][Desktop] 侧边栏状态系统、项目活跃圆点、悬停新建与微动效对齐 T3、[#87](https://github.com/cacayue/workloom/issues/87) [Refactor][Desktop] 顶栏去多标签改 T3 式上下文面包屑并将历史导航移入侧栏顶行

### 待拆票能力槽（docs/roadmap.json）

- `m1.3-pi-driver`（D1 · track:foundation）：Pi 原生 Provider Driver 接入与真实回合闭环 · [架构参考](docs/architecture/02-runtime-and-providers.md#agent-接入采用-t3-code-的多驱动路线)
- `m1.3-workbench-tools`（D2 · track:flow）：工作台底部终端与基础文件读写结果入口 · [架构参考](docs/architecture/03-workbench-and-tools.md#工具结果契约)


### 待我验收（state:pending-verify）

暂无。

### 进行中（state:in-progress）

- [#87](https://github.com/cacayue/workloom/issues/87) [Refactor][Desktop] 顶栏去多标签改 T3 式上下文面包屑并将历史导航移入侧栏顶行
- [#88](https://github.com/cacayue/workloom/issues/88) [Feature][Desktop] 侧边栏状态系统、项目活跃圆点、悬停新建与微动效对齐 T3
- [#89](https://github.com/cacayue/workloom/issues/89) [Feature][Desktop] 侧边栏线程钉选（Pin）与顶部置顶工作集
- [#90](https://github.com/cacayue/workloom/issues/90) [Task][Governance] Workloom 反 AI Slop 专项体检与工程治理收敛
- [#91](https://github.com/cacayue/workloom/issues/91) [Task][Desktop] 桌面端无障碍（a11y）合规修复与四层门禁规范落地

### 前沿可开工（state:ready）

- [#92](https://github.com/cacayue/workloom/issues/92) [Feature][Conversation] P0 对话底债清零与 M1.4 演进契约底座
- [#93](https://github.com/cacayue/workloom/issues/93) [Feature][Conversation] 思考强度 Turn 级热切、默认归一化、Per-Model 记忆与切换分割线 (P0-1)
- [#94](https://github.com/cacayue/workloom/issues/94) [Feature][Runtime] 时间线轻量元数据投影、真实穿插顺序与统一中文耗时工作组 (P0-2)
- [#95](https://github.com/cacayue/workloom/issues/95) [Feature][Conversation] 结构化问答（user_input）契约升级与内联选择卡片 (P0-3)
- [#24](https://github.com/cacayue/workloom/issues/24) 更新根 AGENTS.md 的沟通、推进与代码准则

## 漂移检查

> [!warning]
> - [#89](https://github.com/cacayue/workloom/issues/89) 未绑定 docs/roadmap.json 能力槽，请核对范围归属或移入 TODOS.md。
> - [#88](https://github.com/cacayue/workloom/issues/88) 未绑定 docs/roadmap.json 能力槽，请核对范围归属或移入 TODOS.md。
> - [#87](https://github.com/cacayue/workloom/issues/87) 未绑定 docs/roadmap.json 能力槽，请核对范围归属或移入 TODOS.md。

## 体验路线

```mermaid
flowchart LR
  F["基础代码架构 4/6"] --> S_M1_3
  E["核心体验链路 5/10"] --> S_M1_3
  S_M1_1["M1.1 · 已达成"] --> S_M1_2["M1.2 · 已达成"] --> S_M1_3["M1.3 · 9/16 · 槽位 5/9"] --> S_M2_1["M2.1"] --> S_M2_2["M2.2"] --> S_M3_1["M3.1"] --> S_M4_1["M4.1"]
```

开放事项：Governance 4 · state:parked 3

<!-- auto:end -->

[全局路线图](ROADMAP.md) · [架构路线](docs/architecture/README.md) · [计划](docs/dev-plan/README.md) · [Obsidian 视图](docs/progress.base) · [延迟事项](TODOS.md)
