---
name: workloom-review
description: 按指定模块或领域执行只读代码审查（无需非空 diff），沿职责、契约与真实消费者排查缺陷、边界漏洞与反模式。
---

# Workloom 模块与领域审查

用于**指定现有模块或领域**的只读深度审查（不要求固定基线或非空 diff）。按基线 PR / WIP diff 审合规与规格走 [code-review](../../quality-and-rigor/code-review/SKILL.md)；核对目标完成度走 [review-goal-progress](../../quality-and-rigor/review-goal-progress/SKILL.md)；纯工程依赖、脚本与 TSConfig 走 [workloom-toolchain](../workloom-toolchain/SKILL.md)。

## 只读与去重边界

- **按具体规则与同候选已有证据去重**（不按工具名粗暴排除）；严守只读，不自动运行会写构建产物的 `pnpm run check`，缺失检查标「未验证」。
- 不自动启动外部脚本试跑或子 Agent 派发；源码审查不替代 Desktop 4A 实页验收。

## 按域路由与追查

只读目标模块的 `DOCUMENTATION.md`（若存在）、适用规则与直接消费者；`docs/` 与 ADR 仅在规定被审行为时追溯。**按契约或真实消费关系触发跨端追查**（哪怕只改 1 个契约文件），不按改动目录数机械触发。

| 审查域 | 覆盖模块 | 必读参考与重点 |
| --- | --- | --- |
| **Shared** | `packages/contracts`、`packages/provider-core` | 读[共享包规则](../../../../packages/AGENTS.md)与[契约边界](../guidance/engineering/protocol-contract-boundaries.md)。区分线协议与内部端口；查 SSOT 漂移（如多处硬编码状态字面量）并追两端消费者。 |
| **Host** | `apps/server/src/`（`transport`、`runtime`、`persistence`、`providers`、`process`、`settings`、`shared`）及 `apps/server/drizzle/` | 读 [workloom-host](../workloom-host/SKILL.md)。核对授权前置、边界解码、错误映射、`withWriteTx` 与 Outbox 提交后派发、状态机合法转换。 |
| **Desktop** | `apps/desktop/src/`（`components/workbench`、`features/*`、`components/ui`、`stories` 及 `api/`、`stores/`、`router.tsx`、`i18n/`） | 读 [workloom-frontend](../workloom-frontend/SKILL.md) 与[应用规则](../../../../apps/AGENTS.md)。核对[状态所有权](../guidance/framework/react-19-state-ownership.md)、UI 是否掩盖 Host 缺陷、同构 Story 覆盖。 |

- **按需叠加**：涉及旧路退役、兜底或持久化删除读[退役分级](../guidance/engineering/retirement-and-fallback-boundaries.md)与 [Data Destruction Guard](../guidance/engineering/data-destruction-guard.md)；涉及热点/复杂度读[重构度量](../guidance/engineering/refactor-quality-metrics.md)；涉及跨层术语或 ADR 读[真值同步](../guidance/engineering/truth-sync-and-adr-hygiene.md)；涉及鉴权、外部输入或凭据转 [security-review](../../quality-and-rigor/security-review/SKILL.md)。

## 归因与输出契约

**按根因归类，每个根因只报一次**，将受影响消费者与证据级别（`file:line`、调用链或已有命令输出）贯穿每条发现，不按矩阵格子硬拆重复条目。输出仅保留三段，不逐格填 `Cleared`：

1. **实质风险**：`file:line`、违反的约束或反模式、失败条件与后果、受影响调用方/消费者、证据级别。
2. **经排除的关键疑点**：已核查并确认安全的关键假设及依据。
3. **未验证项**：缺失的静态检查、运行态或 4A 实页验证边界。
