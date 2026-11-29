---
type: dev-plan
issue: 65
milestone: Governance
track: foundation
code_status: implemented
verify_status: pending
prs: []
created_at: 2026-11-29
updated_at: 2026-11-29
task_type: 流程与协议治理
status: active
---

# #65 重构四层 Agent 指导协议与后台并行 Worktree 协同规范

所属 [Issue #65](https://github.com/cacayue/workloom/issues/65)（Open）。基线：`t3/refactor-four-layer-agent-protocol`，HEAD `0cd37907335dc238760820824893761826aac7a4`（派生自 `milestone/m1.3`）。对标本地参考：`Reference/agent-runtimes/t3code/AGENTS.md`、`Reference/agent-runtimes/t3code/packages/provider-core/src/server/orchestrationInstructions.ts`、`Reference/agent-runtimes/orca/AGENTS.md` 与 `git-workflow.md`。

## 1. 目标、授权与零交集边界

将长篇人工状态机瘦身为「调工具 + 看退出码」的四层指导协议（L0~L3），确立 `milestone/<id>` 日常集成基线、`DIRECT_FIX` 轻量直修通道及「主仓常驻 `milestone/<id>` + 后台子 Agent 独立 Worktree 并行肝独立切片（Mode B）」规范，清零下游 Skill 旧冲突。

- **计划审查阶段授权（已完成）**：仅在独立 Worktree 落盘本 `PLAN.md` 待人工审查，不修改任何现有文档/Skill/源码/测试，不执行 `commit`/`push`/PR/评论。
- **与 #64 零文件交集**：本单只改下文 11 个既有文档与 Skill 正文；严禁触碰 `scripts/*`、`.githooks/*`、`package.json`、`apps/server/tsconfig.json`、`.github/workflows/ci.yml`、`.agents/skills/workloom/guidance/**`（由 [Issue #64](https://github.com/cacayue/workloom/issues/64) 独立承接），也不在子分支修改 `PROGRESS.md` 与 [计划索引](../../README.md)（合入 `milestone/<id>` 后单点更新）。
- **锚点与索引保活**：保留 `issue-driven-development.md` 的 `#接入任务` / `#恢复任务` / `#选择-worktree` / `#验证与交接` 与 `engineering-and-writing.md` 的 `#工程变更` / `#测试编写边界` / `#技术写作` 标题；不增删 `SKILL.md` 且保持其 frontmatter `name`/`description` 不变，确保 `pnpm skills:check` 零漂移通过。

## 2. L0~L2 四层协议改造设计

### L0 · 引导扇区（[AGENTS.md](../../../../AGENTS.md)）
保持极简高信噪比，不堆长篇状态机；仅在「全仓约束」增补 3 条工具调用硬协议：
1. 写入或提交前若分支轨道不明，先运行 `pnpm flow` 并服从输出的 `track` 与 `verify_cmd`。
2. 日常编码内环与 `milestone/*` 轻量直修统一运行 `pnpm run check:fast`；PR 合入、跨包入口调整与里程碑收口运行 `pnpm run check && pnpm test`。
3. 严禁使用 `--no-verify` 绕过 `.githooks`；触发拦截时按 `stderr` 指引命令纠正。

### L1 · 路由分发器（[workloom-guide](../../../../.agents/skills/workloom-guide/SKILL.md) 及 3 份剧本）
- **`SKILL.md`**：扩展「1. 直通逃生阀」纳入 `DIRECT_FIX` 里程碑快轨（`pnpm flow` 判定单应用包、零共享契约/迁移/依赖/拓扑改动时，跳过重型拆票、双轴 Review 与逐条 Issue 评论，直接 `修改 → pnpm run check:fast → 按授权提交`）；在「3. 两条红线」注明 `DIRECT_FIX` 例外；在「6. 下一步罗盘」限制 `pnpm progress:sync` 仅在主仓 `milestone/<id>` 单点运行。
- **[design-and-plan.md](../../../../.agents/skills/workloom-guide/flows/design-and-plan.md)**：保留 `#23-阶段边界决策树`，新增 `2.4 多后台子 Agent 并行切片（Mode B）规划与派发守则`——① 并行切片须满足**文件零交集**且 `blockedBy: None`，共享文件（`PROGRESS.md`、`docs/dev-plan/README.md`）留待合入单点刷新；② 宿主支持 `delegate_task(..., isolation: "worktree")` 时必须走宿主入口，禁止 shell 手工套娃 `git worktree add`，纯 CLI 兜底用 `.worktrees/`，默认起点均为当前 `milestone/<id>`；③ 计划先在各自 Worktree 落盘未提交 `PLAN.md`，经人工审定后再授权实施。
- **[execute-and-review.md](../../../../.agents/skills/workloom-guide/flows/execute-and-review.md)**：`3.1` 接入前先跑 `pnpm flow` 并写明 Mode B 子 Agent 红线（不改共享投影、严禁子 Worktree 自启抢占主仓端口的常驻 `pnpm dev`）；`3.3` 区分 L1 `check:fast` 与 L2 `check && test`；`3.5` 废除逐 commit 评论，改为 3 节点精简回写并补齐 `(M1.x)` / `(#N | M1.x)` 后缀与禁 `--no-verify`。
- **[testing-and-verify.md](../../../../.agents/skills/workloom-guide/flows/testing-and-verify.md)**：4A 绑定 L1/L2 分级验证，明确子 Worktree 不私启共享 `pnpm dev`；UI 双主题实机核验与 `pnpm progress:sync` 统一在主仓 `milestone/<id>` 集成/收口节点执行。

### L2 · 权威流程与工程契约
- **[issue-driven-development.md](../../../handbook/workflows/issue-driven-development.md)**（保留全部 4 个既有章节锚点）：
  1. **三级分支拓扑与 5 阶段生命周期**：`main`（发布）← `dev`（里程碑收口主干）← `milestone/<id>`（主工作区常驻日常集成与实机验收场）← `feat/* | fix/* | 宿主隔离 worktree`（独立切片开发场，PR 合回 `milestone/<id>`；里程碑验收收尾后经 Merge Commit PR 合入 `dev`）。
  2. **双轨执行对照表（Track A vs Track B）**：

| 维度 | Track A · 里程碑直修（`DIRECT_FIX`） | Track B · 独立切片 PR（`PR_REQUIRED`） |
| --- | --- | --- |
| 准入判定 | `pnpm flow` 输出 `DIRECT_FIX`（主仓 `milestone/*`、单应用包、零契约/迁移/依赖/拓扑改动） | 跨包、契约/迁移/依赖/拓扑变更、中大型功能或并行子 Agent 切片 |
| 分支与起点 | 当前主仓 `milestone/<id>` 直接迭代 | 宿主 `isolation: "worktree"`（优先）或 `.worktrees/`，默认起点当前 `milestone/<id>` |
| 验证门禁 | L1：`pnpm run check:fast` | 内环 L1 `check:fast`；PR 合入与里程碑收口 L2 `pnpm run check && pnpm test` |
| Commit 后缀 | `(M1.x)` 或 `(#N \| M1.x)` | `(#N)` 或 `(#N \| M1.x)`（`.githooks` 校验，禁 `--no-verify`） |
| 共享投影 | 不必每次刷；收口/集成节点单点 `pnpm progress:sync` | **严禁在子 Worktree 修改 `PROGRESS.md` 与 `docs/dev-plan/README.md`** |

  3. **评论与回写大瘦身**：正式废除“每次 commit 追加长段评论并二次回读 SHA”；改为仅在 **「提 PR 待验 / 遇真实阻塞交接 / 验收通过关单」3 个生命周期节点**写简短结论评论，API 返回成功即停，不再二次回读。
  4. **里程碑收尾封账 7 步清单**：关单与关 Milestone → 归档已验 `PLAN.md` 并更新索引 → 在 `milestone/<id>` 单点跑 `pnpm progress:sync` → L2 全量门禁 `pnpm run check && pnpm test` → Merge Commit PR 合入 `dev` → 清理旧分支与 Worktree → 从最新 `origin/dev` 切出下一 `milestone/<next>`。
- **[engineering-and-writing.md](../../../handbook/standards/engineering-and-writing.md)**：
  - **工程变更**：衔接日常 `pnpm run check:fast` 与跨包/入口/合入前 `pnpm run check` 分工；新增 [knip.jsonc](../../../../knip.jsonc) 跨切片分段立账规则（`ignoreIssues` 配单行注释 `// Issue #N / Slice X: <原因与销账时机>`，消费方接线同 PR 销账，严禁入口塞假读取骗过 `knip`）。
  - **测试编写边界**：明确轨道映射——`milestone/*` 直修与纯 UI 微调默认走 4A（不写脆弱 UI 单测，靠类型 + 双主题实机核验）；`contracts` / `provider-core` / `server` 状态与并发逻辑及立单回归 Bug 须在建单合同显式授权后走 4B。

## 3. L3 下游技能清冲突与 `sync-skills.mjs` 兼容性

- **[checks.md](../../../../.agents/skills/workloom/workloom-toolchain/references/checks.md)**：将“首选根 `pnpm run check`”更新为“编码内环与 `milestone/*` 直修首选 `pnpm run check:fast`；PR 合入、跨包入口变更与里程碑收口运行 `pnpm run check && pnpm test`”。
- **[worktree-management/SKILL.md](../../../../.agents/skills/delivery-operations/worktree-management/SKILL.md)**：明确默认起点为当前活跃 `milestone/<id>`（治理/热修按合同指定基线），优先走宿主 `isolation: "worktree"` 入口并禁止 shell 套娃，补齐子 Worktree 零交集/不写 `PROGRESS.md`/不自启主仓 `pnpm dev` 红线。
- **[clean-branches-and-worktrees/SKILL.md](../../../../.agents/skills/delivery-operations/clean-branches-and-worktrees/SKILL.md)**：将 `--merged` 目标基线改为两阶段——切片合入后核验当前 `milestone/<id>`，里程碑收口 PR 合入后再核验 `dev`；在 Safety Rules 与 Refusal Conditions 明确禁止误删运行中的宿主子 Agent worktree。
- **[github-issue-first-delivery/SKILL.md](../../../../.agents/skills/delivery-operations/github-issue-first-delivery/SKILL.md)**：仅修订 `## Workloom route`（L12–L26），补齐 `pnpm flow` 命中 Track A `DIRECT_FIX` 直修免建单例外及 3 节点精简评论/停二次回读规则；下方 `## Separate management-repository route`（L27–L368）**保持原样不动**。
- **`sync-skills.mjs` 兼容核查**：查阅 [scripts/sync-skills.mjs](../../../../scripts/sync-skills.mjs) L12–L22、L34–L42、L100–L122 确认：① `themes` 技能计数与 `rootSkills` 仅校验 `SKILL.md` 文件数量；② `CATALOG.md` 仅由各 `SKILL.md` frontmatter 的 `name` 与 `description` 生成；③ 本单不增删 `SKILL.md`、不改其 frontmatter、不引入遗留词（`legacy` 正则）且对 #64 尚未合入脚本均用反引号代码路径而非相对链接，因此 `pnpm skills:check` 无需改动 `CATALOG.md` 即可直接通过。
- **邻近文件审计**：已核查 [side-flows.md](../../../../.agents/skills/workloom-guide/flows/side-flows.md)，无 `dev` 基线或逐 commit 回读冲突，暂列本单范围外（是否补注子 Worktree 禁跑 `pnpm progress:sync` 见第 6 节待拍板项）。

## 4. 逐文件原冲突位置与拟替换内容对照表

| 层级 | 目标文件 | 原冲突位置 / 行号 | 拟替换 / 增补内容摘要 |
| --- | --- | --- | --- |
| L0 | [AGENTS.md](../../../../AGENTS.md) | `## 全仓约束` L5–L10（缺少探针、分级验证、禁 `--no-verify`） | 保持精简，增补 3 条硬协议：`pnpm flow` 判轨、L1 `check:fast` / L2 `check && test` 分级、禁 `--no-verify` 并服从钩子 `stderr` 指引。 |
| L1 | [workloom-guide/SKILL.md](../../../../.agents/skills/workloom-guide/SKILL.md) | `## 1` L10–L16、`## 3` L27、`## 6` L59（缺 `DIRECT_FIX`、全量绑 Issue、未限制 `progress:sync` 节点） | 保留 frontmatter；直通阀新增 `DIRECT_FIX` 里程碑快轨；红线 1 标注 `DIRECT_FIX` 例外；收尾限定 `progress:sync` 仅在主仓 `milestone/<id>` 单点执行。 |
| L1 | [design-and-plan.md](../../../../.agents/skills/workloom-guide/flows/design-and-plan.md) | L58（任意处 `progress:sync`）、L69–L79（缺 Mode B 并行规则） | 保留 `#23-阶段边界决策树`；L58 注明单点刷新归属；新增 `2.4 Mode B 并行派发守则`（零交集、`blockedBy: None`、宿主 `isolation: "worktree"`、先审未提交 `PLAN.md`）。 |
| L1 | [execute-and-review.md](../../../../.agents/skills/workloom-guide/flows/execute-and-review.md) | `3.1` L10–L13、`3.3` L31、`3.5` L45–L48（无 `pnpm flow`、默认全量检查、逐 commit 长评论、子分支刷投影） | `3.1` 接入 `pnpm flow` 与 Mode B 红线（禁私启 `pnpm dev`/禁改共享投影）；`3.3` 区分 `check:fast` 与 `check && test`；`3.5` 改为 3 节点精简评论、补 `(M1.x)` 后缀与禁 `--no-verify`。 |
| L1 | [testing-and-verify.md](../../../../.agents/skills/workloom-guide/flows/testing-and-verify.md) | L11、L18、L40–L42（默认全量检查、未区分 UI 实机核验落点） | 4A 对接 `check:fast` 内环与合入 L2 全检；明确纯 UI 微调走 4A、双主题实机验收与 `progress:sync` 在主仓 `milestone/<id>` 集成后单次执行。 |
| L2 | [issue-driven-development.md](../../../handbook/workflows/issue-driven-development.md) | L12/L22（无直修轨）、L42（默认从 `dev` 切 `.worktrees/`）、L54–L67（每次 commit 写长评论并二次回读） | 保留 4 个既有锚点；新增三级分支拓扑与 5 阶段流转、Track A/B 对照表、Mode B 协同规则、3 节点精简评论（废除逐 commit 回读）及里程碑收尾 7 步封账清单。 |
| L2 | [engineering-and-writing.md](../../../handbook/standards/engineering-and-writing.md) | `## 工程变更` L6、`## 测试编写边界` L24–L35 | 保留既有锚点；补充 `check:fast` vs `check` 分工与 `knip.jsonc` 跨切片显式立账/销账禁假读取规则；补充 4A/4B 与分支轨道的映射表。 |
| L3 | [checks.md](../../../../.agents/skills/workloom/workloom-toolchain/references/checks.md) | `## 找到检查入口` L7（首选根 `pnpm run check`） | 改为内环与 `milestone/*` 直修首选 `pnpm run check:fast`，PR 合入/跨包入口变更/里程碑收口运行 `pnpm run check && pnpm test`。 |
| L3 | [worktree-management/SKILL.md](../../../../.agents/skills/delivery-operations/worktree-management/SKILL.md) | `## 创建` L19–L23（未写明默认基线与宿主隔离优先边界） | 保留 frontmatter；明确默认基线为当前活跃 `milestone/<id>`，宿主 `isolation: "worktree"` 优先禁 shell 套娃，补并行子 Worktree 禁写共享投影与禁启主仓 `pnpm dev`。 |
| L3 | [clean-branches-and-worktrees/SKILL.md](../../../../.agents/skills/delivery-operations/clean-branches-and-worktrees/SKILL.md) | L15（固定 `dev`/`main`）、L40、L60–L63（硬编码 `dev` 示例）、L176–L184 | 保留 frontmatter；改为切片合入核验 `milestone/<id>`、里程碑收口后核验 `dev`；在 Safety/Refusal 明确禁删宿主运行中的活动子 Agent worktree。 |
| L3 | [github-issue-first-delivery/SKILL.md](../../../../.agents/skills/delivery-operations/github-issue-first-delivery/SKILL.md) | `## Workloom route` L12–L26（无 Track A 例外，保留旧 readback 口径） | 保留 frontmatter 与 L27–L368 原样不动；仅在 `Workloom route` 补齐 Track A `DIRECT_FIX` 路由与 3 节点精简评论/停二次回读规则。 |

## 5. 有序实施步骤、验证与 Test Selection

获得人工实施授权后，按 L2 → L0 → L1 → L3 顺序推进，确保上游权威契约先定稿再对齐下游路由与技能：

| 步骤 | 改动对象 | 验证命令与预期结果 | 回退条件 |
| --- | --- | --- | --- |
| 1 · L2 权威契约 | [issue-driven-development.md](../../../handbook/workflows/issue-driven-development.md)、[engineering-and-writing.md](../../../handbook/standards/engineering-and-writing.md) | `rg -n "^## (接入任务\|恢复任务\|选择 worktree\|验证与交接\|工程变更\|测试编写边界\|技术写作)$" docs/handbook` 命中 7 处锚点；`rg -n "每次 commit\|默认从 \`dev\`" docs/handbook` 返回 0 命中。 | 若既有跨仓锚点丢失或与 #64 接口名（`pnpm flow`/`check:fast`）冲突，暂停下游步骤并回退修订 L2。 |
| 2 · L0 引导扇区 | [AGENTS.md](../../../../AGENTS.md) | 核对行数 ≤ 35 行且无长篇状态机；确认三条硬协议与 L2 术语完全一致。 | 若与既有约束出现重复或歧义，先收口措辞再继续。 |
| 3 · L1 路由与剧本 | [workloom-guide/SKILL.md](../../../../.agents/skills/workloom-guide/SKILL.md) 及 `flows/{design-and-plan,execute-and-review,testing-and-verify}.md` | `git diff -- .agents/skills/workloom-guide/SKILL.md` 确认 frontmatter 未改；`pnpm skills:check` 通过（0 broken links, 0 stale catalog, 0 legacy terms）。 | 若 `skills:check` 报断链或 `CATALOG.md` 过期，立即修复正文链接或恢复 frontmatter。 |
| 4 · L3 下游技能 | `checks.md` 与 `delivery-operations/{worktree-management,clean-branches-and-worktrees,github-issue-first-delivery}/SKILL.md` | 核对 `github-issue-first-delivery/SKILL.md` L27–L368 零 diff；`rg -n "每次 commit\|默认从 \`dev\`\|首选根 \`pnpm run check\`" AGENTS.md docs/handbook .agents/skills` 返回 0 命中。 | 若误改 `Separate management-repository route` 或任一 frontmatter，用 `git checkout -- <file>` 回退重做。 |
| 5 · 全量门禁与合入集成 | 本 Worktree 验证；合入 `milestone/<id>` 后单点更新 [计划索引](../../README.md) 与 [PROGRESS.md](../../../../PROGRESS.md) | 在本 Worktree 依次运行 `pnpm skills:check`、`pnpm guidance validate`、`pnpm run check`，全部退出码 0；合并阶段与 #64 汇合后再跑 `pnpm progress:sync` 与 `pnpm run check && pnpm test`。 | 任一门禁失败保留现场并修复，严禁跳过校验或使用 `--no-verify`。 |

**Test Selection（遵守默认 4A 边界）**：本单仅修改规范文档与既有 Skill 正文，不涉及产品源码，**不新增、修改或删除任何测试文件**；验证以 `pnpm skills:check`、`pnpm guidance validate`、`pnpm run check` 与旧冲突关键词零命中检索为准。若需测试 `pnpm flow` / `.githooks` / `check:fast` 行为，归属 [Issue #64](https://github.com/cacayue/workloom/issues/64) 验证。

## 6. 坐标与待人工审查确认项

- **当前计划坐标**：Worktree `/home/cacayue/.t3/worktrees/MyAgent/t3-27b0f28e-f5d0671247eafbd5` · 分支 `t3/refactor-four-layer-agent-protocol` · HEAD `0cd37907`。
- **审定结果**：保持 11 个既有文件范围，不改 side-flows；保留所有 Skill frontmatter。本轮已授权实施、验证、提交、推送与创建 PR，不合并。
