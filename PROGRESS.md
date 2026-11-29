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

计划：活动 0 · 归档 10

## M1.3: Pi 驱动与基础工具

总进度：2 / 9 已关闭
架构能力槽：2 / 8 已验落地（待拆票 2 项）

### Step 1 · 基础代码架构（track:foundation）

0 / 4 已关闭；未关闭：[#80](https://github.com/cacayue/workloom/issues/80) [Feature][Runtime] 单向 SSE 实时对话流基座、工作计时与流式正文 (T4 / P1-B)、[#79](https://github.com/cacayue/workloom/issues/79) [Feature][Provider] 可信宿主指令通道与 runtime_info 注入 (T3 / P1-A)、[#78](https://github.com/cacayue/workloom/issues/78) [Feature][Runtime] 统一权限策略裁决、全局权限记忆与 Composer 权限切换 (T2 / P0-B)、[#76](https://github.com/cacayue/workloom/issues/76) [Feature][Runtime] 统一 Provider 权限裁决、人机审批回路、SSE 实时对话流与宿主指令注入抽象

### Step 2 · 核心体验链路（track:flow）

2 / 5 已关闭；未关闭：[#82](https://github.com/cacayue/workloom/issues/82) [Feature][Thread] 语义化工具调用归一化与时间线展示 (T6 / P1-D)、[#81](https://github.com/cacayue/workloom/issues/81) [Feature][Thread] 思考链路（正在思考）与系统通知（MCP 启动告警） (T5 / P1-C)、[#77](https://github.com/cacayue/workloom/issues/77) [Feature][Runtime] 人机审批与结构化提问端到端闭环 (T1 / P0-A)

### 待拆票能力槽（docs/roadmap.json）

- `m1.3-pi-driver`（D1 · track:foundation）：Pi 原生 Provider Driver 接入与真实回合闭环 · [架构参考](docs/architecture/02-runtime-and-providers.md#agent-接入采用-t3-code-的多驱动路线)
- `m1.3-workbench-tools`（D2 · track:flow）：工作台底部终端与基础文件读写结果入口 · [架构参考](docs/architecture/03-workbench-and-tools.md#工具结果契约)


### 待我验收（state:pending-verify）

暂无。

### 进行中（state:in-progress）

- [#77](https://github.com/cacayue/workloom/issues/77) [Feature][Runtime] 人机审批与结构化提问端到端闭环 (T1 / P0-A)
- [#78](https://github.com/cacayue/workloom/issues/78) [Feature][Runtime] 统一权限策略裁决、全局权限记忆与 Composer 权限切换 (T2 / P0-B)
- [#80](https://github.com/cacayue/workloom/issues/80) [Feature][Runtime] 单向 SSE 实时对话流基座、工作计时与流式正文 (T4 / P1-B)

### 前沿可开工（state:ready）

- [#76](https://github.com/cacayue/workloom/issues/76) [Feature][Runtime] 统一 Provider 权限裁决、人机审批回路、SSE 实时对话流与宿主指令注入抽象
- [#79](https://github.com/cacayue/workloom/issues/79) [Feature][Provider] 可信宿主指令通道与 runtime_info 注入 (T3 / P1-A)
- [#81](https://github.com/cacayue/workloom/issues/81) [Feature][Thread] 思考链路（正在思考）与系统通知（MCP 启动告警） (T5 / P1-C)
- [#82](https://github.com/cacayue/workloom/issues/82) [Feature][Thread] 语义化工具调用归一化与时间线展示 (T6 / P1-D)
- [#24](https://github.com/cacayue/workloom/issues/24) 更新根 AGENTS.md 的沟通、推进与代码准则

## 漂移检查

未发现漂移。

## 体验路线

```mermaid
flowchart LR
  F["基础代码架构 0/4"] --> S_M1_3
  E["核心体验链路 2/5"] --> S_M1_3
  S_M1_1["M1.1 · 已达成"] --> S_M1_2["M1.2 · 已达成"] --> S_M1_3["M1.3 · 2/9 · 槽位 2/8"] --> S_M2_1["M2.1"] --> S_M2_2["M2.2"] --> S_M3_1["M3.1"] --> S_M4_1["M4.1"]
```

开放事项：Governance 2 · state:parked 3

<!-- auto:end -->

[全局路线图](ROADMAP.md) · [架构路线](docs/architecture/README.md) · [计划](docs/dev-plan/README.md) · [Obsidian 视图](docs/progress.base) · [延迟事项](TODOS.md)
