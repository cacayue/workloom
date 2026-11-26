---
id: refactor-quality-metrics
domain: engineering
baseline: Workloom / Node 24 / TypeScript 6 / ub-tools
triggers: refactor 重构 crapper dryer mutator 复杂度 重复代码 变异测试
enforced_by: metrics:crap metrics:dry metrics:mutate review
---

# 重构量化质量门禁

核心原则：快工具（`crapper` / `dryer`）放重构前与重构中，慢工具（`mutator`）放收尾；只扫本次改动文件，不扫全仓。

## 三阶段用法

| 阶段 | 命令 | 过关标准 |
| --- | --- | --- |
| 1. 重构前（摸底定靶） | `pnpm metrics:crap <files>` 与 `pnpm metrics:dry <files>` | 列出 `CRAP >= 10`（或高 `CC`）热点函数，以及 `dryer --threshold 0.8` 报出的重复候选 |
| 2. 重构中（小步复查） | `pnpm test` + `pnpm metrics:crap <files>` / `pnpm metrics:dry <files>` | 受影响测试全绿；热点函数 `CC` / `CRAP` 下降、目标重复消除 |
| 3. 重构后（收尾防假绿） | `pnpm metrics:mutate <file> -- <vitest命令>` 与 `pnpm check` | 核对 `sites / killed / survived / uncovered`，消灭关键分支存活变异与死代码，最后通过 `pnpm check` |

示例：

```sh
pnpm metrics:crap apps/server/src/runtime/run-executor.ts
pnpm metrics:dry apps/server/src/runtime/run-executor.ts apps/server/src/runtime/session-manager.ts
pnpm metrics:mutate apps/server/src/runtime/run-executor.ts -- pnpm exec vitest run apps/server/src/runtime/__tests__/run-executor.test.ts
```

## LCOV 覆盖率与默认参数

- 封装脚本位于 [check-refactor-metrics.mjs](../../../../../scripts/check-refactor-metrics.mjs)，自动定位 `.local/ub-tools/.venv/bin/`（兼容 `.worktrees/` 主仓路径），并将 `.metrics/` 与 `mutator` 隔离副本重定向至临时目录，结束后自动清理。
- 默认阈值：`metrics:crap` 默认 `--threshold 10`，`metrics:dry` 默认 `--threshold 0.8`。
- 若仓库存在 `coverage/lcov.info`，脚本自动传 `--use-existing-coverage` 计算真实 CRAP 并按覆盖行筛变异点；未生成覆盖率时自动退回 `--no-coverage`（此时 `crapper` 仅评 `CC`）。
- 需生成 LCOV 覆盖率时（前提已安装 `@vitest/coverage-v8`），运行 `pnpm exec vitest run --coverage --coverage.reporter=lcov <test-file>` 或传 `--coverage-command "<cmd>"`。

## N/A 与 BLOCKED 判定边界

- **标 `N/A`（不运行）**：纯文档、配置、`.d.ts` 类型声明、图片/样式调整、简单重命名；重构开始前或代码未稳定前不运行 `metrics:mutate`。
- **标 `BLOCKED`（严禁口头宣称通过）**：本机未安装 `.local/ub-tools/.venv/bin/` 工具或目标语法不支持时，保留报错并如实标注原因。

## 交付证据模板

重构类 Issue 验收清单固定包含：

```markdown
- [ ] 重构前后指标证据（crapper / dryer / mutator 或 N/A 说明）
```

规范入口见 [工程与写作规范](../../../../../docs/handbook/standards/engineering-and-writing.md)。
