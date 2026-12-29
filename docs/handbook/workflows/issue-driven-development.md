# Issue 驱动开发

## 接入任务

按 [ADR 0021](../../decisions/0021-arch-driven-local-pm.md) 从本地工作项接手，GitHub 仅镜像。pnpm pm:status 查重，pnpm flow 判轨。只讨论、建单或跑已有检查就停在所求结果，缺项不自动授权补建。

| 轨道 | 范围 | 提交后缀 |
|---|---|---|
| DIRECT_FIX | 主仓单应用小修，无共享契约、迁移、依赖、拓扑变更，可免单 | (M1.x) 或 `(#N \| M1.x)` |
| Track B | 跨包、中大型、并行或上述风险，含治理脚本、.agents 和手册，独立切片 PR 回里程碑 | 以分支对应的 `(#N)` 结尾 |

Track B 含计划、文档和配置。先复用匹配合同；无则获授权建单，注明目标、范围、非目标、可观察验收、状态与下一步，按需记负责人和依赖。合同不可读或归属不明暂停相关写入，保留现场。已有本地合同可离线推进，断网只阻断取号、同步与远端交付。L1 为根快检，L2 使用 `pnpm run verify`（全检与测试）。

## 恢复任务

按工作项固定路径回读目标、验收标准、证据及所引计划、设计与决定。接入 GitHub 时按 `ref:` 查评审与相关评论，不用远端开关状态推断本地验收。比对记录与当前分支、HEAD、已暂存和未暂存差量（含未跟踪文件）；归属不明时暂停受影响的写入。

## 选择 worktree

主仓留 milestone/<id>。核工作项、仓库、基线、分支、HEAD、归属与差量，复用已分配树。宿主管理禁另建未绑定 checkout。仓内路径须已忽略，不改忽略规则。

GitHub 交付从 ref 取号，未绑定获权后 pnpm pm:gh sync <slug>，再 pnpm delivery start --issue <N> --slug <slug> --json；类型不明传 --type，多匹配先解冲突。T3 用绑定树或原生 handoff 与 PR；Claude 用 EnterWorktree；CLI 复用 existingWorktree，新建 start --exec，无原生 PR 用 pr --exec。Workloom Host 能绑定才消费 branch/base/head，否则 CLI。

并行只派文件零交集且 blockedBy: None 的独立项，优先宿主 worktree，纯 CLI 用主仓 .worktrees/，从当前里程碑起，治理热修按合同。子树不套建、不占主仓 dev 端口。

## 按复杂度实施

讨论默认留在对话。围绕一个里程碑目标，按[可独立验收的结果](../../decisions/0037-feature-boundaries.md)划分 Feature，不设数量上下限。每项引用架构章节并写明验收口径。共享实现不要求合并验收，纯接入步骤不单列 Feature。

开工时才按可独立审查合入的范围拆 Issue。一个 PR 能交付的小 Feature 不硬拆。在 `docs/work/<slug>.md` 用二级标题「验收标准」「执行步骤（Tasks）」「验收证据」；不按状态移动文件。会话内的临时步骤可留在 Thread。

复杂任务获授权后可附设计、备选与分析；已有工作包沿用原路径。计划说明输入版本、调用方、配置、验证和恢复条件，不重复维护工作项状态。

重构先确定行为不变量，执行前后同组检查。业务调整先确认规则差异、边界、历史数据与验收，再同步实现、接口、UI、[已授权的测试](../standards/engineering-and-writing.md#测试编写边界)和必要迁移。目标已接受与实现已验证分别记录。

### 开发前四项检查

普通切片在 Issue 中审阅，有计划包时直接链接计划里的答案；零改动核查或纯局部小修免展开以下四项。

1. **归属**：写明跨模块或共享规则的归属目录、唯一入口与直接调用方；触及 > 400 行非测试源码文件或 CC ≥ 20 函数时，先区分接线、抽离、不增分支的局部修复与新增职责——**新增职责不得塞回过载文件**。
2. **实现选择**：在复用 / 扩展 / 外部适配 / 自建中选一项并说明理由；采用外部工具须说明版本兼容、可诊断性与退出成本。
3. **多阶段状态**：仅当存在互斥阶段且有非法转换风险时，列判别字段与允许/拒绝的转换。
4. **旧入口退役**：列已迁与暂留调用方；内部旧逻辑能同切片删就删，确需跨切片暂留或回退须写清三项：为什么要留、用什么指标或判据观察、满足什么条件由谁撤旧。

## 提交与回写

授权内按意图同提交实现、直接依赖和必要已授权测试。只暂存本次文件，查 git diff --cached，跑适用检查。Conventional Commit，按钩子报错修正。

- M1.x 独立 Verifier 完成 L2、4A 实机并归档证据才可 done，PR 用 Closes #N。A1/A2 或指定人工项 verifying，用 Refs #N，退回 open，通过补证后 done。
- pm:gh sync 按 ID 幂等同步里程碑和 Issue，仅首次回填 ref，保留评论。先核远端关闭或标签漂移；import 仅一次性导入，enrich 仅视图。
- 获权后按 pnpm delivery push、pnpm delivery pr create、pnpm delivery pr status、pnpm delivery pr merge 执行。落后时优先 git rebase origin/milestone/<id> 后获权 git push --force-with-lease。切片回里程碑、里程碑回 dev 用 merge commit。避免 merge 混入 ROADMAP 快照。合后 pnpm delivery sync；--cleanup 仅清已合、干净、非当前且无活跃占用的树。未合、脏树或归属不明严禁清理。Squash 核目标、最终 head 与合入提交，远端不可查记 unknown。

### 按 PR 目标选择质量门禁

- 主工作树不在里程碑分支时，切片的 `delivery push` 和 `delivery pr create/status/watch/merge` 必须传 `--base milestone/<id>`。目标须匹配切片 Issue 绑定的本地工作项；比较差量使用 `origin/milestone/<id>`。主工作树已在里程碑分支时，仍锁定该里程碑，不能通过参数改目标。
- 同仓切片回里程碑一律采用本地合并树验证。远端没有检查或旧 Check 已通过时，`pr status` 和 `pr watch` 报 `LOCAL_VERIFY_REQUIRED`，不等待本地验证。草稿、冲突、待审及失败、未知检查仍阻断。旧 Check 失败时先单独处置。
- 获权后运行 `pnpm delivery pr merge --exec`。本地模式要求 Linux、Bubblewrap、Git 2.38+、Node 24 和 pnpm。脚本在临时工作树冻结安装并运行 `pnpm run verify`，不向候选传递宿主凭据。无 `--exec` 或带 `--dry-run` 只读。
- 写入前重读条件和两端提交，锁定来源。合入后读回父提交与树。目标可能在写入期间移动；如读回不符，报告已合入的提交并停止，不重试或回滚。
- 指向 `dev` 或 `main` 的 PR 及这两条分支的推送仍由 GitHub Check 执行同一入口。缺失或失败不能本地替代。恢复旧策略时，同批恢复里程碑 PR 的 Check 触发和交付判定。

## 验证与交接

对照 Issue 验收，分别报告源码检查、运行验证、浏览器、人工验收。缺失、失败和豁免保留原状态。验收所需证据未齐时保持未完成。

在工作项记录验收证据、候选及遗留问题；需要外部协作时，评论只引用该结论。关闭前确认验收证据齐备且符合所属里程碑结项口径（`M1.x` 独立 Verifier 验真转 `done`，或 `A1`/`A2` 人工签字）；未验真不关闭。跨机器交接前验证所引用提交和资产已在授权的远端可恢复。

## 里程碑中途调整

当当前闭环被过宽的范围拖累时，先确认仍能独立实机验收的目标，再获授权调整 [里程碑定义](../../milestones/)。

1. 将尚未开工、可独立验收的 Feature 整体移出当前里程碑，保留其架构锚点和验收口径；若已有未开工工作项，同步更新归属，不移动工作项文件。下一期 `draft` 只记愿景，待锁定范围后再细化 Feature；更远主题只保留方向和架构链接，不预拆工作项或计算完成率。
2. 将实机暴露的打磨项和遗留技术债按域归入现有 Feature；故障用 `bugfix`，底座治理用 `foundation`，不单开杂项里程碑。
3. 同步受影响的故事板 `milestone`、`capabilityIds` 与路线图引用。只有同一切片修改了里程碑定义或 PM 生成器时，才在切片内运行 `pnpm pm:roadmap` 刷新 `ROADMAP.md`；其余情况由合入后的同步刷新，勿手改快照。
4. 运行 `pnpm pm:check --scan`（或经管道 `pnpm pm:scan | pnpm pm:check`），检查里程碑、Feature、工作项和架构引用；再核对受影响的故事板及路线图差量是否反映新归属。

## 产品版本与送验

根 [version.json](../../../version.json) 是唯一产品版本配置，由 [版本脚本](../../../scripts/version.mts) 读取。运行 `pnpm product:version show` 核对版本、阶段、里程碑与提交。以下命令只改配置，按切片流程提交后再构建，不自动发布。

1. 开期：M1.11 对应 `1.11.0`、`dev`、序号 0。里程碑分支与目标不符会拒绝构建。A1/A2 和任务编号不进入版本。日常使用完整历史，开发号由提交计数和短提交号生成；dirty 只供本机试用。
2. 送验：干净工作树执行 `pnpm product:version rc`，递增保留的候选序号（M1.10 从 4 递增到 5）。提交并合入后，从待验提交运行 `git fetch --tags`、`pnpm desktop:package`，核对应用、Host、deb 和 AppImage。按授权登记并推送对应的 v 版本标签后才分发；同名标签禁止改指。保留旧包做升级验证。失败产物单独归档后重试，不覆盖已有候选目录。
3. 退回：`pnpm product:version dev` 保留序号，修复后重新送验。禁止用旧编号分发新代码。既有单包参数 `--deb-candidate=` 只能指定当前预发布版本。
4. 放行：按下节验收并取得发布授权后运行 `pnpm product:version stable`。核对与通过验收的 RC 仅有版本配置差异，重建、复核正式包，按发布权限在对应提交打标签（如 `v1.10.0`）并推送。补丁从正式版本执行 `pnpm product:version patch`，进入下一补丁的开发阶段，重新送验。

## 里程碑收口

已封账模块冻结 UI：体验微调与批量治理转入专属治理波次，不再挤占当期产品交付。单周期横向治理事项占比目标为 <= 25%。

里程碑分为两类，避免在产品尚不可日常 Dogfood 前高频单点打断人工验收：

- **构建型里程碑（`M1.x`）**：切片合入与里程碑收口由**独立 Verifier Agent** 完成 L2 全量门禁与 4A 端到端旅程验真并归档证据，不再逐单强求人工点测；跨切片产品体验的统一人工签字归入下游专门人工验收里程碑。
- **专门人工验收里程碑（`A1`、`A2` 等）**：不新增未规划功能，专责在产品形成可真实 Dogfood 或跨范式跃迁闭环后，由人集中实机验收、统一签字、修复阻断缺陷，并将高频缺陷沉淀为硬门禁或 4A 旅程。

1. 逐项核对 Issue 验收证据；确认每个 Feature 的端到端验收和整个里程碑的实机结果（构建型里程碑以独立 Verifier 证据包放行，人工验收里程碑以人工 Dogfood 签字放行），复盘遗留问题。按授权将里程碑从 `active` 改为 `shipped`，记录交付标记并冻结。
2. 运行 L2 全量门禁，按授权以 merge commit 将里程碑 PR 合入 `dev`。合入且工作区闲置后，按授权清理。
3. 合入 `milestone/*` 或 `dev` 的工作项或里程碑变更由 `.github/workflows/pm-sync.yml` 单向同步，并在内容变化时刷新确定性 `ROADMAP.md`。离线由主仓运行 `pnpm pm:roadmap`。日常从 `pnpm pm:status` 或 `docs/progress.base` 看进度，不更新进度文件。
4. 根据复盘反馈做一次头脑风暴，裁剪下期目标与不做项。只锁定一个新 `active` 里程碑及其[可独立验收的 Feature](#按复杂度实施)，再从最新 `origin/dev` 开下一条 `milestone/<next>`。启动任何新构建里程碑前，必须确认其下游对应的专门人工验收里程碑已在 `docs/milestones/` 与 `ROADMAP.md` 中明确挂载（无则补建）。下期候选只记愿景，更远主题只记方向，均保留 `draft`。
