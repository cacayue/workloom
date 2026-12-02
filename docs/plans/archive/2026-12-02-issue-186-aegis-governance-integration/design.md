# 设计：四层分工、落地口径与两段提交规范

## 目标与不变量

1. **授权归人，不归方法**：方法与指引卡只提供判定形状，不授予写代码、写测试、删数据或切工作树的权限。
2. **单一维护源**：Issue 管任务状态，[根 AGENTS](../../../../AGENTS.md) 与 [工程与写作规范](../../../handbook/standards/engineering-and-writing.md) 管红线正文，4 份 `DOCUMENTATION.md` 与 [ADR 速查表](../../../decisions/README.md) 管模块与决策真值；不新建 `docs/aegis/`。
3. **补形状不补流程**：保持现有 5 条流与 70 技能格局，零新增流程阶段、零新增主 Skill；仅在既有节点嵌入紧凑判定字段并新增 1 张工程指引卡。
4. **机械归机器，语义归人**：不新增服务端硬行数报错（如 `C26`），不诱导拼行或删注释凑数；软阈值仅作 advisory 提示或人工复核触发点。

## 架构与模块边界

本仓防腐手段分为四层，各层只承担本层职责：

| 层 | 职责 | 现有与本单载体 |
| --- | --- | --- |
| M1 物理/机械门禁 | 拦截确定性边界绕过 | Git 三钩子、`C1`–`C25`、`PLAN`、`DOC-LINK`、`oxlint`、`knip`、`tokens:check`、Vite `i18n` |
| M2 报错回指与指引卡 | 按场景召回最小修法 | `fail(..., guide)`、`scripts/workloom-guidance.mts`、`.agents/skills/workloom/guidance/*/*.md` |
| M3 结构化判断形状 | 填补语义/熵增/漂移盲区 | `issue-driven-development.md`、`engineering-and-writing.md`、`PLAN.md` 模板、`workloom-guide` 既有节点 |
| M4 跨域体检与人工拍板 | 裁决产品边界与长期架构债 | `metrics:crap/dry/mutate`、`improve-codebase-architecture`、`why`、`governance-recurrence-matrix.md` |

### 关键落地口径（开工前锁定）

1. **Owner-Fit 并入「开发前四项检查」第 1 项**：保持 `#开发前四项检查` 锚点不变，不拆成“五项”。在第 1 项「归属」补写：改动触及 `>400` 行非测试文件或 `CC ≥ 20` 函数时，先判修改意图（接线 / 抽离 / 不增分支的局部修 / 新增职责），新增职责禁止原地塞入过载文件。
2. **退役三元组并入第 4 项**：内部旧逻辑能同切片删则直接删；确需跨切片暂留或保留默认回退，必填**留存理由 + 观察判据/指标 + 撤旧触发条件与责任人**。
3. **6 处红线重复收口**：正文只保留在 [根 AGENTS](../../../../AGENTS.md) 与 [工程与写作规范](../../../handbook/standards/engineering-and-writing.md)；[workloom-guide/SKILL.md](../../../../.agents/skills/workloom-guide/SKILL.md) 及 `execute-and-review.md`、`testing-and-verify.md`、`side-flows.md` 压缩为 1 句强提醒 + 锚点链接，保留“高于一切下游 Skill / 含糊‘继续’不升权”语义，不删失门禁效果。
4. **技能软体量预算**：写入 [.agents/skills/AGENTS.md](../../../../.agents/skills/AGENTS.md) 与 [.agents/skills/workloom/README.md](../../../../.agents/skills/workloom/README.md)——`workloom/*` 领域入口与指引卡建议 ≤60 行，`workloom-guide/SKILL.md` 与单条 `flows/*.md` 建议 ≤100 行；越线触发复核与抽取，不设自动红灯。并补新增技能/策略存在必要性四问（是否可扩既有入口 / 真实消费者是谁 / 违反现有门禁时谁能拦 / 过期退役条件是什么）。

## 开发前检查

已在同包 [PLAN.md](PLAN.md#开发前检查) 回答，此处不重复。

## 接口契约与状态机

### 1. 新指引卡契约：`retirement-and-fallback-boundaries.md`
路径：`.agents/skills/workloom/guidance/engineering/retirement-and-fallback-boundaries.md`（≤40 行）。

- Frontmatter 5 字段必填：`id: retirement-and-fallback-boundaries`、`domain: engineering`、`baseline: Workloom / Node 24 / TypeScript 6`、`triggers: 退役 旧路径 兼容层 fallback 回退 重复 合并 删除 SQLite 不可逆 删表`、`enforced_by: C25 knip check:conventions review`。
- 正文沿用既有 `❌ 禁止 / ✅ 现代做法 / 例外边界 / A→B→C 验证` 结构：
  - 内部旧路替换优先同切片清零调用方并删旧符号，收尾核对无残留引用且旧路径不再触发；
  - 确需留默认回退或兼容分支（如单驱动期默认回退），就近写清理由、边界与撤旧触发条件；
  - 变化原因不同或同步/异步语义不同（如 `RuntimeError` 与 `RunExecutorError`）不因代码相似强行合并，新增共享抽象须过删除测试；
  - 严格区分“改 Drizzle schema/迁移源码”与“执行删表、删列或清生产数据”，后者须独立范围人工二次确认。

### 2. `scripts/workloom-guidance.mts` 两处轻增强契约
1. **链接校验剥离锚点与查询串**：校验指引卡内相对 Markdown 链接时，对外链（`http://`/`https://`/`mailto:`）跳过，对其余相对路径先剥离 `[?#].*` 再做 `existsSync` 检查（与 [check-repo-conventions.mts](../../../../scripts/check-repo-conventions.mts) 一致），避免 `#章节` 锚点误报缺失。
2. **`scan` 大文件 advisory 软提醒**：
   - 输入范围：仅收集当前工作区已变更与未跟踪的 `apps/server/`、`packages/` 非测试源码（排除 `__tests__/`、`*.test.ts`、`*.testkit.ts`），若传 `[path]` 参数则限制在该路径前缀内；
   - 判定条件：文件存在且行数 `> 400`；
   - 输出行为：打印 1 行 advisory 说明（含命中的文件路径与行数）并输出 `pnpm guidance retrieve refactor-quality-metrics`（复用 `printed` 去重集合）；
   - 失败语义：**绝不设置 `process.exitCode = 1`**，不改变原有 `check:conventions` / `oxlint` / `check:knip` 退出码。

## 长期真值提炼目标

本单合入并归档后，长期真值直接留在以下正式载体中，不依赖本过程工作包：
- 流程与交接约束：[issue-driven-development.md](../../../handbook/workflows/issue-driven-development.md)、[engineering-and-writing.md](../../../handbook/standards/engineering-and-writing.md)、[PLAN 模板](../../_templates/PLAN.md)；
- 领域入口与指引卡：`.agents/skills/workloom/`、`workloom-guide/`、[development-handoff](../../../../.agents/skills/delivery-operations/development-handoff/SKILL.md)、[review-goal-progress](../../../../.agents/skills/quality-and-rigor/review-goal-progress/SKILL.md)；
- 资产防膨胀纪律：[.agents/skills/AGENTS.md](../../../../.agents/skills/AGENTS.md)；
- 检索与软提醒实现：[scripts/workloom-guidance.mts](../../../../scripts/workloom-guidance.mts)。
