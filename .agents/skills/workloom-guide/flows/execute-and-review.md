# 流 3：规范执行与 Review

> 本剧本供 [workloom-guide](../SKILL.md) 按需加载。遵循 [Issue 驱动开发](../../../../docs/handbook/workflows/issue-driven-development.md) 与 [根 AGENTS](../../../../AGENTS.md)。
> **默认只做 [4A 已有验证](testing-and-verify.md#4a--只跑已有验证默认)**，不新增、修改或删除测试文件。仅当任务合同或用户本轮明确授权写测试，才走 [4B](testing-and-verify.md#4b--完整测试与独立验收流需明确授权)。

---

## 3.1 规范接入（任何开发写入的硬前置）

非 DIRECT_FIX 先运行 `pnpm delivery start --issue <N> --slug <slug>`，进入返回的独立工作树。

先运行 `pnpm flow`。直修走导引的快轨；独立切片按下列步骤接入。子工作区不改共享投影或计划索引，不启动占用主仓端口的 `pnpm dev`。

1. **绑定范围与授权** → [github-issue-first-delivery](../../delivery-operations/github-issue-first-delivery/SKILL.md)
   - 回读覆盖本次范围的 Issue、最新评论、相关决定与授权边界；无覆盖 Issue 时先提出建单范围并取得授权。
2. **核对工作区与基线** → [worktree-management](../../delivery-operations/worktree-management/SKILL.md)
   - 核对仓库、分支、HEAD 与未提交差量，严格保全他人或并行任务的改动。

## 3.2 按域编码实现（每轮 1 主 + 0~2 正交规范）

前端新功能先核对流 1 的规格与状态矩阵，以及 [workloom-ui-design](../../workloom/workloom-ui-design/SKILL.md) 交付的同构 TSX、Story 和人工签字记录。缺签字就停在 UI；齐备后，Dev 复用该 TSX 接真实路由、Query / Store 与 Host API。不改变结构、交互或状态的文案、间距微调可直通 Dev。

按改动落点只加载命中的域技能，不批量全读：

| 改动域 | 主规范 Skill | 按需正交叠加 |
| --- | --- | --- |
| **Workloom 前端**（界面、路由、状态、编辑器） | [workloom-frontend](../../workloom/workloom-frontend/SKILL.md) | Web 平台特性叠加 [modern-web-guidance](../../frontend-and-design/modern-web-guidance/SKILL.md)；样式叠加 [tailwindcss](../../frontend-and-design/tailwindcss/SKILL.md)；去 AI 视觉味用 [unslop](../../frontend-and-design/unslop/SKILL.md)；Vue 边界用 [antfu::vue](../../architecture-and-engineering/vue/SKILL.md) |
| **Workloom Host**（服务、协议、存储、执行器、协作） | [workloom-host](../../workloom/workloom-host/SKILL.md) | Node/API 模式参考 [ecc::backend-patterns](../../architecture-and-engineering/backend-patterns/SKILL.md)；数据迁移用 [ecc::database-migrations](../../architecture-and-engineering/database-migrations/SKILL.md) |
| **工程工具链**（跨包导入、TSConfig、依赖、打包） | [workloom-toolchain](../../workloom/workloom-toolchain/SKILL.md) | 包管理用 [antfu::pnpm](../../architecture-and-engineering/pnpm/SKILL.md)；构建配置用 [antfu::vite](../../architecture-and-engineering/vite/SKILL.md) |
| **高风险重构**（需分步可逆检查点） | [architecture::safe-refactoring-executor](../../architecture-and-engineering/safe-refactoring-executor/SKILL.md) | 配合深模块设计 [mattpocock::codebase-design](../../architecture-and-engineering/codebase-design/SKILL.md) |
| **用户手动启用硬仗总控** | [pstack::poteto-mode](../../quality-and-rigor/poteto-mode/SKILL.md) | `disable-model-invocation: true`；仅用户显式调用 `/poteto-mode` 时启用，模型不得自动接管。仍须服从 Workloom 根规则（Issue 绑定、默认不写测试、授权边界）。 |

> 编码途中若发现需求歧义或未决分支，立刻暂停猜测，回环到 [流 1 · 1.2 grill-with-docs](design-and-plan.md#12-初步头脑风暴与边界收敛) 确认后再改。

## 3.3 构建与变更影响自查

日常内环与里程碑直修运行 `pnpm run check:fast`；跨包入口变更、PR 合入与里程碑收口运行 `pnpm run check && pnpm test`。

1. **构建与产物检查** → [workloom-build](../../workloom/workloom-build/SKILL.md)（运行已有 typecheck / lint / build 并报告真实输出）
2. **波及面核查** → [pstack::blast-radius](../../quality-and-rigor/blast-radius/SKILL.md)（查找 diff 之外可能受影响的调用方并用运行证据验证）
3. **安全核查**（涉及鉴权、外部输入、凭据、敏感接口时）→ [ecc::security-review](../../quality-and-rigor/security-review/SKILL.md)

## 3.4 双轴 Review 与目标进度核验

先确认审查对象是**已提交范围、暂存区，还是当前工作树 WIP**，并核对基线和目标路径。审 WIP 时，分别盘点范围内的已暂存、未暂存和未跟踪改动，直接读取新增文件。两轴都以这份盘点为输入：`code-review` 默认的 `git diff <base>...HEAD` 不包含未提交和未跟踪改动。不要为评审要求先提交。

1. **双轴审查（Standards + Spec）** → [mattpocock::code-review](../../quality-and-rigor/code-review/SKILL.md)。仅在获派发授权时使用独立子 Agent；否则由当前会话分别给出 Standards 与 Spec 结论，标明是同一会话核验。
2. **真实进度与证据核对** → [review-goal-progress](../../quality-and-rigor/review-goal-progress/SKILL.md)（以代码与运行证据为准，缺项保持未完成）
3. **高风险改动对抗挑战**（可选；需派发授权）→ [pstack::interrogate](../../quality-and-rigor/interrogate/SKILL.md)

## 3.5 提交、回写与收尾（逐项遵守授权）

按各步授权执行 `pnpm delivery push` → `pnpm delivery pr create|status|merge` → `pnpm delivery sync [--cleanup]`。

**进度状态与投影同步**：获授权开工时标 `state:in-progress`。合并后按 `close_policy` 处理：`auto-on-merge` 工程、Bug、重构或文档单可按授权随合并关单；`human-verify` 产品体验单转 `state:pending-verify`，附最小人工验收清单。同步短命 `PLAN.md` 的代码与验收状态；合入或实机验收完成后移入 `docs/dev-plan/archive/`。若当前 Issue 关联了 `docs/rfcs/` 提案或 `docs/work-items/issue-N/proposal.md`，阶段合入或移交完成时同步更新其 `status`、移交索引、提交引用及 [docs/rfcs/README.md](../../../../docs/rfcs/README.md) 分区。范围外小债记入 [TODOS.md](../../../../TODOS.md)，仅在主仓 `milestone/<id>` 集成或收口时运行 `pnpm progress:sync` 刷新根目录 [PROGRESS.md](../../../../PROGRESS.md)。

- **生成 Commit / PR 文案** → [git-commit-pr-writer](../../delivery-operations/git-commit-pr-writer/SKILL.md)（仅在获提交授权后才暂存本次改动；提交后缀按轨道选 `(#N)`、`(M1.x)` 或 `(#N | M1.x)`；禁用 `--no-verify`）
- **回写 Issue 进度** → [github-issue-first-delivery](../../delivery-operations/github-issue-first-delivery/SKILL.md)（仅在提 PR 待验、真实阻塞交接、验收通过关单时简短回写；成功后不再回读）
- **部署核验**（仅明确授权环境部署时）→ [workloom-deploy](../../workloom/workloom-deploy/SKILL.md)
- **分支与 worktree 清理**（合并后且获授权）→ [clean-branches-and-worktrees](../../delivery-operations/clean-branches-and-worktrees/SKILL.md)
- **跨会话交接** → [development-handoff](../../delivery-operations/development-handoff/SKILL.md)
