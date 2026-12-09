# Issue 驱动开发

## 接入任务

先按用户本轮要求的交付物选择动作。

| 用户要求 | Agent 的完成条件 |
| --- | --- |
| 讨论术语、调查现状、建议如何拆分任务 | 在对话中给出结论、备选或待决问题。用户要求落盘时按开发写入接入。 |
| 运行已有构建或测试 | 在指定工作树运行已有入口，报告结果。缺少入口或检查失败时，说明缺项或失败位置。修复、补建脚本和建单各按对应授权执行。 |
| 创建 Issue 或子 Issue | 查重，说明独立交付物和可观察的验收条件。按授权创建并返回 API/CLI 给出的链接。仅要求建单时，到此结束。 |
| 实施功能、修复问题、修改规范文档 | 除下表直修外，回读覆盖本次范围的 Issue、相关决定和当前授权，再开始写入。缺少覆盖范围的 Issue 时，提出建单范围，取得建单授权后创建。 |

主工作区常驻 `milestone/<id>`。启动里程碑 → 判轨 → 直修或切片开发 → 集成验收 → 收口到 `dev`；`main` 只接发布。

| `pnpm flow` 判轨 | Track A · `DIRECT_FIX` | Track B · `PR_REQUIRED` |
| --- | --- | --- |
| 范围 | 主仓单应用包，无共享契约、迁移、依赖或拓扑变更 | 跨包、上述高影响变更、中大型功能或并行切片 |
| 交付 | 可免建 Issue，在当前里程碑按授权直修 | 绑定 Issue，从当前里程碑切独立分支，PR 合回该里程碑 |
| 验证 | L1：`pnpm run check:fast` | 内环 L1；跨包入口、PR 合入与里程碑收口用 L2：`pnpm run check && pnpm test` |
| 提交后缀 | `(M1.x)` 或 `(#N \| M1.x)` | `(#N)` 或 `(#N \| M1.x)` |

Track B 按以下步骤接入。

1. 搜索本仓已有 Issue，优先复用范围匹配的任务。
2. 新建时先确认建单授权。正文填写目标、范围、不包含项、可观察的验收条件、当前状态和下一步。
3. 记录适用的负责人、父子关系和执行依赖；只有可独立验收的工作才拆子 Issue。
4. 读取相关评论、决定、准确版本和授权。
5. 核对当前仓库、分支、HEAD 和差量。

Track B 的所有写入均适用，包括文档、设计、配置和 Skill。纯讨论或只读调查可直接进行。Issue 无法读取或写入时，保留已完成工件和错误，停止依赖任务合同的写入；恢复后回读再继续。

## 恢复任务

Issue 正文维护当前任务合同和进度。Issue 评论保留决定及审计。

1. 回读 Issue 正文。
2. 读取最新相关评论。
3. 核对任务关联的 commit。
4. 读取对应计划。
5. 核对适用的决定和设计。
6. **工作树漂移比对（Drift Check）**：用 `git status --short --branch`、`git rev-parse HEAD`、`git diff` 和 `git diff --cached` 逐项核对记录的分支、基线 HEAD 和预期未提交差量（含未跟踪文件）。不一致时先暂停写入，确认差异归属后再继续。

## 选择 worktree

活跃未合入的并行 Worktree 上限为 3 个；达到上限先收口已有切片，合入后立即运行 `pnpm delivery sync --cleanup`。

Track B 即使只有一个线程，流 1 的 ADR、计划落盘和流 3 的编码也必须在独立工作树中。先绑定 Issue，再运行 `pnpm delivery start --issue <N> --slug <slug> --json`。分支统一为 `<type>/issue-<N>-<slug>`：type 限 feat、fix、docs、refactor、chore、test；单号为正整数；slug 用小写英文或数字组成，用单连字符分词，长 2–48。标签不能唯一确定类型时传 `--type`。同单复用既有分支，多条时先解决冲突。

| 宿主 | 如何接手 start 结果 |
| --- | --- |
| T3 Code | 使用已绑定工作树或原生 worktree handoff；PR 用原生创建、监听和合并。 |
| Claude Code | 用 EnterWorktree 接入目标分支；已有路径直接复用。 |
| Codex CLI / 终端 | 复用 existingWorktree；新建才用 start --exec。无原生 PR 操作用 pr --exec。 |
| Workloom Host | 有绑定能力时消费 branch/base/head，否则使用 CLI；不假定宿主已实现绑定。 |

1. 优先复用任务已分配的 worktree。核对路径、分支、HEAD、归属和未提交差量。
2. Track B 写入（含流 1 文档落盘与流 3 编码）须先经 `pnpm delivery start` 绑定或迁入独立 worktree，禁止在主工作区原地切切片分支。创建前回读 Issue。
3. 从任务合同确认目标仓库、起点和目录。缺少必要信息时暂停创建。
4. 宿主管理工作区时，使用宿主入口。不要另建未绑定到宿主的 checkout。
5. 使用仓库内目录时，先确认目标路径已被忽略。不要为创建 worktree 顺手修改忽略规则。

Mode B 只并行派发文件零交集且 `blockedBy: None` 的切片。优先使用宿主 `isolation: "worktree"`；禁止在子工作区内另建 checkout。纯 CLI 使用主仓的 `.worktrees/`。默认起点为当前里程碑，治理或热修可按合同另定。子工作区不写 `PROGRESS.md`、`docs/plans/README.md`，不启动占用主仓端口的 `pnpm dev`。

## 按复杂度实施

讨论默认留在对话。普通切片只用 Issue；复杂任务获授权后，在 docs/plans/active/YYYY-MM-DD-issue-N-<topic>/ 以 PLAN.md 为入口，按需拆出 options.md、design.md、analysis.md。外部源码导读归 Reference/catalog/；拍板后提炼正式正文，合入后整包归档。

计划记录输入版本、范围、调用方、配置、实施步骤、验证和恢复条件。Issue 正文维护当前状态，仓内计划不建立另一套任务状态。

重构先确定行为不变量，执行前后同组检查。业务调整先确认规则差异、边界、历史数据与验收，再同步实现、接口、UI、[已授权的测试](../standards/engineering-and-writing.md#测试编写边界)和必要迁移。目标已接受与实现已验证分别记录。

### 开发前四项检查

普通切片在 Issue 中审阅；有计划包时链接计划里的答案，不重复填写。

1. **归属**：跨模块或共享规则写出归属目录、唯一入口和直接调用方。触及超过 400 行的非测试源码文件或圈复杂度（CC）≥ 20 的函数时，先区分接线、抽离、不增分支的局部修复和新增职责。新增职责不得塞回过载文件。
2. **实现选择**：从复用、扩展、外部适配、自建中选一项并说明理由。采用外部工具须说明版本兼容、故障可诊断性和退出成本。
3. **多阶段状态**：只有阶段互斥且存在非法转换风险时，才列判别字段、允许和拒绝的转换。
4. **旧入口退役**：列出已迁和暂留的调用方。内部旧逻辑能在本切片删除就一起删；确需跨切片暂留或保留默认回退，写明三项：为什么要留、用什么指标或判据观察、满足什么条件由谁撤旧。

## 提交与回写

完成可解释、可检查的语义变更即 commit。同一意图的实现、直接依赖和已授权的必要测试一起提交。只暂存本次变更；用 `git diff --cached` 核对实际提交范围。执行适用检查并如实记录结果。提交遵循 Conventional Commit，后缀按轨道选择。禁止 `--no-verify`；按钩子 stderr 修正。仅在提 PR 待验、真实阻塞交接、验收通过关单时按授权写简短评论，说明证据与下一步。API 成功即停；失败保留待回写内容。

授权推送后运行 `pnpm delivery push`；用 `pnpm delivery pr create` 生成参数，检查 `pr status` 后按授权 `pr merge`。切片落后最新里程碑基线需要更新或解冲突时，优先使用 `git rebase origin/milestone/<id>` + `git push --force-with-lease`，避免 `git merge` 将基线 `PROGRESS.md`/`ROADMAP.md` 混入切片暂存区。切片合回活跃里程碑，里程碑合回 dev，均用 merge commit。合入后 `pnpm delivery sync` 快进同步；另获清理授权再加 `--cleanup`。Squash 合入只报告候选：核对 PR 目标、最终 head 和合入提交；远端不可查记为 unknown。已登记工作树不自动删除。

commit、push、PR、合并、发布和关闭分别遵守授权。默认不从 commit 推导 push 或发布权限。

## 验证与交接

对照 Issue 验收，分别报告源码检查、运行验证、浏览器、人工验收。缺失、失败和豁免保留原状态。验收所需证据未齐时保持未完成。

Issue 评论记录实现提交、证据、风险与下一步。关闭前确认验收条件和关闭权限；提交成功不自动关闭。跨机器交接前验证所引用提交和资产已在授权的远端可恢复。

## 里程碑收口

已封账模块冻结 UI：体验微调与批量治理转入专属治理波次，不再挤占当期产品交付。单周期横向治理事项占比目标为 <= 25%。

1. 验收齐备后按授权关闭 Issue 和 Milestone。
2. 在当前 `milestone/*` 主仓运行 `pnpm run plan:archive <issue> [pr]`，归档前须填有效且非 pending 的 verify_status。脚本从 active、archive 中的 PLAN.md 重建两段索引，再同步进度，无须预先登记活动计划。
3. 无计划需归档时，用 `pnpm progress:sync` 单独刷新进度。
4. 运行 L2 全量门禁。
5. 以 Merge Commit 将里程碑 PR 合入 `dev`。
6. 确认已合入且工作区闲置后，按授权清理。
7. 从最新 `origin/dev` 切出下一条 `milestone/<next>`。
