---
milestone: M1.5
feature: foundation
arch:
  - docs/architecture/01-technology-stack.md#项目检查协议与实现归属
  - docs/architecture/02-runtime-and-providers.md#skill-发现与多级目录对齐
status: done
ref: https://github.com/cacayue/workloom/issues/277
---

# [Refactor][Governance] 清理重构 scripts 与 .agents/skills：反例修复、离线参考归位、单进程增量治理与历史 Bug 属性测试

## 验收标准

- [x] 既有 CLI 与离线行为保持兼容，CE-1 至 CE-9 修复；P1–P15 属性测试和增量／全量一致性检查通过。
- [x] 技能目录较 210,349 行基线缩减至少 80%（实测 -81.47%）；脚本生产代码按已拍板的「健康可维护瘦身」口径完成 DRY 克隆归零（4,730 → 4,665 行），单进程精确缓存热跑显著提速（3,445 ms → 冷跑 1,505 ms → 热跑中位数 127.64 ms，27.0×）且 5 次热跑与 `--no-cache` 逐字节一致。

## 执行步骤（Tasks）

- [x] 按反例修复门禁；与 Arch-PM 对齐进度与故事板的唯一状态来源。
- [x] 归位离线参考与技能运行时，合并重复规则和增量检查入口。
- [x] 运行治理脚本属性测试、技能检查、全仓检查与测试。

## 验收证据

- [PR #278](https://github.com/cacayue/workloom/pull/278) 已以 Merge Commit 合入 `milestone/m1.5`（head `329f295538764a669965fea2d6b0ad4f55f37f03`，7 个提交，整仓净减 7,848 行），仓库所有者已在 [Issue #277 验收评论](https://github.com/cacayue/workloom/issues/277#issuecomment-7580279690) 确认按「健康可维护瘦身」新口径收口，并于 2026-12-10 授权将新口径回写本工作项并标为 `done`。
- Wave 1–4 实测数据：CE-1 至 CE-9 全修复（路由基准 30/30，路线图状态机变异 25/25）；`.agents/skills/` 从 835 文件 / 210,349 行降至 376 文件 / 38,980 行（-81.47%），398 份离线参考归位 `.agents/references/`，运行时归位 `.agents/servers/`；单进程增量治理 3,445 ms → 1,505 ms → 热跑中位数 127.64 ms（5 次热跑与 `--no-cache` 逐字节一致），脚本 DRY 克隆归零（4,665 行）；`scripts/__tests__/` 引入 `fast-check` 落地 P1–P15 属性测试，严守 ADR 0012（`apps/desktop` 零测试污染）。
- 全仓门禁通过：GitHub Actions `check` 与本地 `pnpm run check && pnpm test`（29 文件 / 245 测试）全绿。
