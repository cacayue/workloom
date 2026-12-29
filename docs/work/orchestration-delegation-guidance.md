---
milestone: M1.7
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/333
---

# 沉淀编排与只读委派防踩坑导引卡

为 M1.7 只读委派与多 Agent 编排切片（F1–F4）新增可经 `pnpm guidance` 实时检索的工程导引卡 [orchestration-delegation-pitfalls.md](../../.agents/skills/workloom/guidance/engineering/orchestration-delegation-pitfalls.md)，串联 [编排防踩坑自检清单](../lessons/engineering/orchestration-mcp-readonly-and-lifecycle-pitfalls.md)、[ADR 0023](../decisions/0023-minimal-readonly-delegation.md) 与 [09-orchestrator.md](../architecture/09-orchestrator.md)，避免开发阶段重复踩入 MCP 截断/串台、假只读、Prompt Cache 前缀雪崩、父 Stop 连坐子委派与 `steer` 吞结果等同类坑。

## 验收标准

- [x] 新增导引卡符合 `.agents/skills/workloom/guidance/engineering/` 格式规范，所有相对链接可达。
- [x] `pnpm guidance retrieve orchestration-delegation-pitfalls` 可精确检索并输出完整导引卡正文。
- [x] `pnpm pm:check --scan` 与 `pnpm run check:fast`（含 `conventions`、`skills:check`、`guidance`）均零错误通过。

## 执行步骤（Tasks）

- [x] 在 `.agents/skills/workloom/guidance/engineering/` 新增 `orchestration-delegation-pitfalls.md`。
- [x] 校验导引卡相对链接、检索命中与 `pnpm run check:fast` 门禁。

## 验收证据

- 2026-12-13（基线 `milestone/m1.7 @ dfb5120d`）：在独立工作树 `.worktrees/orchestration-delegation-guidance` 执行 `pnpm guidance retrieve orchestration-delegation-pitfalls` 完整命中输出；执行 `pnpm pm:check --scan` 0 错误通过；执行 `pnpm run check:fast`（命中 `conventions, skills:check, guidance`）0 错误通过。
