---
type: dashboard
milestone: M1.4
updated_at: 2026-12-02
---

# Workloom 进度

派生只读视图，正式合同以 GitHub Issue 为准。

## 手动聚焦

M1.3（对话核心硬化与实时交互闭环）全部 27/27 事项已完成并清理台账漂移，收口合并至 `dev` 后将开启 `milestone/m1.4`，按第一性原理重构完整对话功能与交互底座。

<!-- auto:start -->

## 本地现场

主工作区：MyAgent (milestone/m1.4) · dev：c77e5711

计划：活动 0 · 归档 31

## M1.4: 对话底座重构与完整交互闭环

总进度：6 / 10 已关闭
架构能力槽：0 / 8 已验落地（待拆票 7 项）

### Step 1 · 基础代码架构（track:foundation）

6 / 10 已关闭；未关闭：[#202](https://github.com/cacayue/workloom/issues/202) [Task][Desktop] S3：前端纯函数 Reducer、Zustand LRU 缓存、双 SSE 接入与无闪屏交接、[#201](https://github.com/cacayue/workloom/issues/201) [Task][Runtime] S2：withWriteTx 提交后广播总线与双 SSE 端点（单线程增量 + 侧边栏流）、[#200](https://github.com/cacayue/workloom/issues/200) [Task][Runtime] S1：双 SSE 帧契约扩展与 inputUpdated 完整载荷收口、[#199](https://github.com/cacayue/workloom/issues/199) [Feature][Runtime] M1.4 单通道增量同步与前端归约层（m1.4-single-stream-sync）

### Step 2 · 核心体验链路（track:flow）

0 / 0 已关闭；未关闭：无

### 待拆票能力槽（docs/roadmap.json）

- `m1.4-single-stream-sync`（L1 · track:foundation）：单通道增量同步与前端归约层 · [架构参考](docs/architecture/02-runtime-and-providers.md#执行与恢复契约)
- `m1.4-tiptap-composer`（L2 · track:flow）：文件与指令胶囊 · [架构参考](docs/decisions/0011-conversation-timeline-hot-switch-and-attachments.md)
- `m1.4-attachments-v1`（L1 · track:foundation）：图片与文本附件及消息图片渲染 · [架构参考](docs/decisions/0011-conversation-timeline-hot-switch-and-attachments.md)
- `m1.4-steer-and-queue`（L1 · track:flow）：6 态主按钮、队列流控与一键续跑 · [架构参考](docs/decisions/0011-conversation-timeline-hot-switch-and-attachments.md)
- `m1.4-stream-ergonomics`（L2 · track:flow）：长回复阅读、文件芯片、更改文件卡与进度轨 · [架构参考](docs/architecture/03-workbench-and-tools.md#工具结果契约)
- `m1.4-project-worktree-rename-ui`（L2 · track:flow）：项目常驻展示、侧边栏交互与 Worktree 管理 · [架构参考](docs/architecture/02-runtime-and-providers.md#项目选择与执行绑定)
- `m1.4-workbench-motion`（L2 · track:flow）：全局工作台三层微动效原语层 · [架构参考](ui-design/DESIGN.md)


### 待我验收（state:pending-verify）

暂无。

### 进行中（state:in-progress）

暂无。

### 前沿可开工（state:ready）

暂无。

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
> - [#202](https://github.com/cacayue/workloom/issues/202) [Task][Desktop] S3：前端纯函数 Reducer、Zustand LRU 缓存、双 SSE 接入与无闪屏交接 缺少 state:* 标签。
> - [#201](https://github.com/cacayue/workloom/issues/201) [Task][Runtime] S2：withWriteTx 提交后广播总线与双 SSE 端点（单线程增量 + 侧边栏流） 缺少 state:* 标签。
> - [#200](https://github.com/cacayue/workloom/issues/200) [Task][Runtime] S1：双 SSE 帧契约扩展与 inputUpdated 完整载荷收口 缺少 state:* 标签。
> - [#199](https://github.com/cacayue/workloom/issues/199) [Feature][Runtime] M1.4 单通道增量同步与前端归约层（m1.4-single-stream-sync） 缺少 state:* 标签。
> - [#202](https://github.com/cacayue/workloom/issues/202) 未绑定 docs/roadmap.json 能力槽，请核对范围归属或移入 TODOS.md。
> - [#201](https://github.com/cacayue/workloom/issues/201) 未绑定 docs/roadmap.json 能力槽，请核对范围归属或移入 TODOS.md。
> - [#200](https://github.com/cacayue/workloom/issues/200) 未绑定 docs/roadmap.json 能力槽，请核对范围归属或移入 TODOS.md。
> - [#199](https://github.com/cacayue/workloom/issues/199) 未绑定 docs/roadmap.json 能力槽，请核对范围归属或移入 TODOS.md。
> - [#186](https://github.com/cacayue/workloom/issues/186) 未绑定 docs/roadmap.json 能力槽，请核对范围归属或移入 TODOS.md。
> - 本地附加工作树 4 个，超过盘点阈值 3；请核对活跃与已合入切片。

## 体验路线

```mermaid
flowchart LR
  F["基础代码架构 6/10"] --> S_M1_4
  E["核心体验链路 0/0"] --> S_M1_4
  S_M1_1["M1.1 · 已达成"] --> S_M1_2["M1.2 · 已达成"] --> S_M1_3["M1.3 · 已达成"] --> S_M1_4["M1.4 · 6/10 · 槽位 0/8"] --> S_M1_5["M1.5"] --> S_M2_1["M2.1"] --> S_M2_2["M2.2"] --> S_M2_3["M2.3"] --> S_M2_4["M2.4"] --> S_M3_1["M3.1"] --> S_M4_1["M4.1"] --> S_TBD["TBD"]
```

挂起事项（state:parked）：3

<!-- auto:end -->

[全局路线图](ROADMAP.md) · [架构路线](docs/architecture/README.md) · [计划](docs/plans/README.md) · [Obsidian 视图](docs/progress.base) · [延迟事项](TODOS.md)
