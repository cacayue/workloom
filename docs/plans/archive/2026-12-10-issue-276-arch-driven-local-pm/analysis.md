# 分析范围：现行项目管理、路线图与计划治理体系根因解剖

## 分析范围与基线

- **问题域**：Workloom 本仓进度投影失真、历史里程碑状态回退、切片并行频繁触发 `PROGRESS.md` / `docs/plans/README.md` 写冲突、里程碑验收后频繁大改导致路线图失效，以及 GitHub 强耦合无法沉淀为“架构文档驱动的本地项目管理”能力。
- **基线坐标**：`milestone/m1.5` @ `56557412`（2026-12-10，已同步 `#252/#255/#256/#262/#266` 归档与关单提交）。
- **盘点范围**：`scripts/` 下 9 个相关脚本及测试（共 1,812 行）、`docs/roadmap.json`（43KB）、`docs/plans/`（1 份滞留活动 + 50 份归档）、`PROGRESS.md`、`ROADMAP.md`、`docs/progress.base`、`docs/handbook/`、`.agents/skills/`。

## 核心结论

### 事实（源码与仓内文件直接观察）

1. **同一状态被分散存储在 4 个互相独立的位置**：
   - GitHub Milestone / Issue 状态与标签（`state:in-progress`、`state:pending-verify`、`state:parked`、`CLOSED`）；
   - `docs/roadmap.json` 手工维护的 `capabilities[].issues` 数组与 `maturity`；
   - `PLAN.md` frontmatter 中的 4 个状态字段（`status`、`code_status`、`verify_status`、`related_issues`）；
   - 文件在 `docs/plans/active/` 与 `docs/plans/archive/` 之间的物理目录位置。
2. **线上视图已经出现明显自相矛盾**：
   - `ROADMAP.md` 中 M1.3 已标记 `Shipped`，但 `m1.3-restart-recovery` 与 `m1.3-workbench-i18n` 仍被投影为 `🔵 待验收`（`8 / 10`）；
   - `PROGRESS.md` 顶部列出 6 份活动 `PLAN.md`（`#252/#255/#256/#262/#265/#266`），下方「待我验收」与「进行中」却均显示 `暂无`，且已关闭的 `#265` 仍滞留 `active/`、已在做的 `#255` 仍被报为 `m1.5-settings-page-refactor 待拆票`。
3. **远期路线图被瀑布式提前锁死**：
   - `docs/roadmap.json` 当前包含 15 个里程碑、54 个能力槽、10 个治理项；M1.6–M1.8 尚未进入周期，就已写死具体工具名、数据库字段与错误码（如 `ack_cursor`、`409`、`max_depth = 1`），M4.1 都在统计 `0 / 2` 能力槽。
4. **存在 7 类真实下游消费者强依赖旧结构**：不只是 `sync-progress.mts`，`storyboard-build.mts`、`storyboard-governance.mts`、`flow-context.mts`、`docs-and-plans.mts`、`check-fast.mts`、`docs/progress.base` 及 6+ 份技能/手册均耦合旧格式。

### 推断

- 仅靠修补 `sync-progress.mts`（例如“让线上只认 GitHub”或“放宽 `plan-frontmatter` 必填项”）只能暂时掩盖 M1.3 告警，**无法消除**远期瀑布锁死、层级错位、目录搬迁热区与 GitHub 强耦合，几个月内必然再次腐化。

### 未知 / 待确认

- 与并行推进中的 `#277`（`scripts/` 与 `.agents/skills/` 重构）存在目录邻近，Slice 3–5 实施前须核对双方修改文件交集，避免脚本或技能索引冲突。

## 源码调用链与证据锚点

### 1. 四重状态打架的精确代码路径

- `scripts/sync-progress.mts`（540 行）：
  - `fetchRemoteData()`（L53–L96）强依赖 `gh api` / `gh issue list` / `gh pr list`，无网络或无 `gh` 授权即降级为“猜状态”；
  - `deriveSlotStatus()`（L134–L148）在全部关联 GitHub Issue 已 `CLOSED` 时，仍要求所有归档 `PLAN.md` 均满足 `hasVerifiedPlanEvidence()`（L107–L109，检查 `verify_status` 匹配 `/^verified/`），否则强行打回 `pending-verify`——这就是 M1.3 已关闭却被标成 `8 / 10` 的直接代码根因；
  - `deriveOpenSlotStatus()`（L124–L132）又把 `slotActive` 的 `code_status === 'merged'` 与 GitHub `state:pending-verify` 混判，造成谁改漏一处就立即漂移。

### 2. 目录搬迁与索引热区的耦合链

- `scripts/lib/plan-frontmatter.mts`（35 行）：
  - L29–L32 强绑定路径与 frontmatter：`status === 'archived'` 必须严格等于 `path.includes('/archive/')`，目录名必须包含 `-issue-<N>-`；
- `scripts/archive-plan.mts`（79 行）：
  - L14–L15 强制要求先手工改完 `code_status: merged` 且 `verify_status !== 'pending'` 才允许归档；
  - L27–L52 全量重扫 `{active,archive}/*/PLAN.md` 重写 `docs/plans/README.md`，并通过 `publishPlanOutputs` 联动改写 `PROGRESS.md` / `ROADMAP.md`；
- `scripts/flow-context.mts`（362 行）：
  - L39–L51 为防止并行 Worktree 冲突，被迫增加切片写保护，拦截提交 `PROGRESS.md`、`docs/plans/README.md` 及未改 `roadmap.json` 时的 `ROADMAP.md`——**这是为目录搬迁与集中索引付出的典型补丁代价**。

### 3. 真实消费者与耦合面全量盘点

| 载体 / 文件 | 行数 | 当前耦合内容 | 迁移后去向 |
| --- | --- | --- | --- |
| `scripts/sync-progress.mts` + 单测 | 540 + 83 | 读 `roadmap.json` + `PLAN.md` + `gh`，写 `ROADMAP.md`/`PROGRESS.md` | **退役删除**，由 `pm-scan \| pm-view` 替代 |
| `scripts/archive-plan.mts` + `lib/plan-outputs.mts` | 79 + ~50 | 搬迁 `active/ → archive/`，重写 `docs/plans/README.md` | **退役删除**（取消目录搬迁） |
| `scripts/lib/plan-frontmatter.mts` | 35 | 校验 10 个旧 `PLAN.md` 字段与目录一致性 | **退役删除**，由 `pm-scan` + `pm-check` 替代 |
| `scripts/conventions/docs-and-plans.mts` | 130 | L8–L11 校验旧 `PLAN.md`；L25–L53 有可复用的 `createAnchorChecker` | 删 L8–L11，改为调用 `pm-check`；复用 `markdown-links.mts` |
| `scripts/storyboard-build.mts` | 144 | L26–L27 读取 `docs/roadmap.json` 收集 `capabilities` ID 校验 storyboard `capabilityIds` | 迁至消费 `pm-scan` 输出的 `feature` / `arch` 锚点（或独立能力表） |
| `scripts/storyboard-governance.mts` | 264 | L168–L245 解析 `docs/roadmap.json`、`ROADMAP.md`、`PROGRESS.md` 漂移检查 | 直接消费 `pm-scan \| pm-check` JSONL 事实流，不再用正则反扒 Markdown |
| `scripts/flow-context.mts` + 单测 | 362 + 175 | L39–L51 切片写保护列表与 `check:fast` 纯收口分支 | 仅保留 `ROADMAP.md` 切片只读保护，移除 `PROGRESS.md` 与 `docs/plans/README.md` 耦合 |
| `docs/progress.base` | 24 | Obsidian Base 过滤 `docs/plans` 与 `code_status`/`verify_status` | 更新为过滤 `docs/work` 与 `milestone`/`feature`/`status`/`arch`/`ref` |
| `PROGRESS.md` | 93 | 高频瞬态派生文件（含本机 worktree 噪音与历史治理索引） | 历史治理索引迁入 `docs/milestones/Governance.md` 后**退出 Git**，由 `pnpm pm:status` 实时计算 |
| `package.json` | — | `plan:archive`、`progress:sync` | 删除 `plan:archive`；新增 `pm:scan`、`pm:check`、`pm:view`、`pm:gh`、`pm:status`、`pm:roadmap` |
| `AGENTS.md`、`docs/handbook/`、`.agents/skills/` | 8+ 文件 | 引用 `plan:archive`、`roadmap.json`、`PLAN.md` 状态字段、GitHub Issue-first | 同步收敛为新四层模型与滚动规划规范 |

### 4. 存量资产处置盘点（零遗漏，按 `56557412` 基线更新）

#### A. `docs/plans/active/` 与当前开放 Issue 处置

`#252`、`#255`、`#256`、`#262`、`#266` 已在 `56557412` 全部归档至 `docs/plans/archive/` 并关闭 GitHub Issue，当前迁移面极其干净：

| 对象 | GitHub 现状（2026-12-10） | 迁移处置方式 |
| --- | --- | --- |
| `docs/plans/active/2026-12-09-issue-265-...` | **CLOSED**（唯一滞留活动包） | 直接移入只读 `docs/plans/archive/` 封存，不迁入 `docs/work/` |
| `#242`（M1.5 线程协议链接与引用芯片） | OPEN (`state:ready`) | Slice 2 迁入 `docs/work/m1.5-thread-reference-chips.md`（绑定 `ref:`） |
| `#261`（M1.5 对话文件链接全协议解析） | OPEN (`state:ready`) | Slice 2 迁入 `docs/work/m1.5-file-links-preview-download.md`（绑定 `ref:`） |
| `#276` / `#277` / `#142`（治理与工具链单） | OPEN | Slice 2 迁入 `docs/work/`（`feature: foundation`，绑定 `ref:`） |
| `#6` / `#7` / `#8`（M2/M3 远期挂起主题） | OPEN (`state:parked`) | 保持归入对应 `draft` 里程碑方向链接，不提前拆为活跃 `docs/work/` |

#### B. 现存 50 份 `docs/plans/archive/` 历史计划与 `docs/roadmap.json`

- **`docs/plans/archive/`（50 份）**：属 `persistent-state` 历史设计档案。**不改写、不批量迁移、不删除**，保留为只读历史区；新 `pm-scan` 彻底不读取该目录，只读 `docs/milestones/` 与 `docs/work/`。
- **`docs/roadmap.json`（43KB）**：在 Slice 2 提取其中全部有效信息——M1.1–M1.4 压缩为已交付里程碑档案（`status: shipped`），M1.5 提炼为当前活跃里程碑与 Feature 清单，M1.6–M4.1/TBD 降维为 `draft` 方向假说（保留其 `archRef` 链接到正式架构文档，**删掉重复抄写的数百字实现细节与全部 `issues` 数组**）；待 Slice 4 将 `storyboard-build.mts` / `storyboard-governance.mts` 迁至消费 `pm-scan` JSONL 并获 Data Destruction Guard 定向确认后，彻底删除 `docs/roadmap.json`。

## 根因与约束

四大结构性根因互为因果，必须整体根治：

1. **违反单一真源（SSOT）**：状态分散在 GitHub、JSON、frontmatter 与目录位置四处，任何人工同步遗漏都直接制造脏视图。
2. **违反扁平不可变路径**：用目录搬迁（`active/ → archive/`）表达生命周期，必然催生集中索引冲突、外部链接断裂与跨分支路径归一化负担。
3. **违反敏捷滚动规划与层级正交**：把远期愿景当瀑布计划提前锁死，且缺乏 `Milestone → Feature → Issue → Task` 的清晰边界，导致每次验收发现真实痛点时整份路线图被迫大修。
4. **违反本地优先与 Unix 解耦**：把 GitHub 采集、业务校验、多格式渲染焊死在一个 540 行单体脚本里，既无法离线独立运行，也无法复用到 Workloom 自身的项目管理产品内核。
