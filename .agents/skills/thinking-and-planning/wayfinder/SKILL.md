---
name: mattpocock::wayfinder
description: Plan a huge chunk of work (more than one agent session can hold) as a shared map of decision tickets on your issue tracker, and resolve them one at a time until the way to the destination is clear.
---

# Wayfinder

在 Workloom 中使用前遵循 [本地适配](../mattpocock-adapter.md#wayfinding-与-prototype-适配)；路由不授予写入、建单或派发权限。

用于**单会话装不下、路径尚在雾中**的大型探索，在 Issue Tracker 上构建一张共享决策地图并逐票消雾，直到路径清晰可交接。

## 核心规则

1. **只规划不代做（Plan, don't do）**：产出是**决策**而非实施交付物；默认每次会话最多解决 1 张票（前沿互不阻塞的 `research` 可并行例外）。**无雾区、单会话可定清的需求不要建图，直接停在意图澄清或改走单切片，不展开未成立的后续交付流程。**
2. **按名称引用（Refer by name）**：人类可读文本一律用 Issue 标题包裹链接，不堆砌裸 `#42, #43`。
3. **地图是索引不是正文存储**（标签 `wayfinder:map`，只包含 5 段；开放子票通过查询获取，不手写进正文）：
   - `Destination`（1–2 句终点，锁定范围）
   - `Notes`（领域、必读技能与常驻偏好）
   - `Decisions so far`（仅列已关票的一行摘要 + 链接，正文留原票）
   - `Not yet specified`（**雾区**：范围内但尚无法写成清晰问题的事项；待前沿推进后升级为票）
   - `Out of scope`（**范围外**：明确排除且永不升级；若已有票被判超范围，直接关票并记入此处而非 `Decisions so far`）
4. **决策票与 4 种类型**（仅用 `wayfinder:<type>` 标签，先 assign 认领再开工，用原生阻塞边标示前沿）：
   - `research`（AFK）：查外部文档/源码补事实；
   - `prototype`（HITL）：做低成本粗糙原型供人反馈；
   - `grilling`（HITL，默认）：与人对话敲定决策，**禁止 Agent 自问自答替人做决定**；
   - `task`（HITL/AFK）：决策前置的必要手工动作（仅限解除决策阻塞，不借此写产品代码）。
5. **两种调用模式**：
   - **Chart the map**：先定 `Destination` → 广度优先扫出前沿（**无雾即停**）→ 建地图 → 建当前可锐化的子票并在第二遍用真实编号连原生阻塞边（避免占位编号误链）→ 获授权后派发 `research` 子票 → **立即收手，不在建图会话中手解决策票**。
   - **Work through the map**：读地图低清视图 → 选并认领 1 张前沿票 → 按 `wayfinder:<type>` 标签按需下钻解决 → 评论记结论、获授权关票并回写 `Decisions so far` → 将新清晰化的雾区升级为票（并从 `Not yet specified` 移除）或将超范围票移入 `Out of scope`。
