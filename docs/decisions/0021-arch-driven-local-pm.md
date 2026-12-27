# ADR 0021：架构文档驱动的本地项目管理

日期：2026-12-10。状态：已接受；本次确定契约，数据、工具和消费者按切片迁移。
批准来源：[Issue #276](https://github.com/cacayue/workloom/issues/276) 的[五项拍板记录](../plans/archive/2026-12-10-issue-276-arch-driven-local-pm/options.md#已拍板决策全量确认)。

本决定 amends [ADR 0002](0002-optional-flow-and-document-source.md) 的 D6，明确项目管理文档的写入归属。普通对话不要求使用项目管理插件。

## 一个项目事实只写一处

**决策 1：本地优先，继续用 GitHub 协作。** `docs/architecture/` 描述系统意图，章节供 Feature 引用，不记交付状态。`docs/milestones/` 定义交付目标，`docs/work/` 保存可验收的变更。Git 记录变更历史；工作项引用验收证据。视图、计划附件和 Host 不再各维护一份项目状态。

| 层级 | 唯一维护位置 | 完成条件 |
| --- | --- | --- |
| Milestone | `docs/milestones/<code>.md`：一个端到端价值目标 | 实机验收后从 `active` 转为 `shipped`，记录交付标记并冻结 |
| Feature | 里程碑正文：能力、架构章节锚点和验收口径，不另建文件 | 所属 Issue 全部完成，且能力端到端验收通过 |
| Issue | `docs/work/<slug>.md`：可独立审查合入的垂直切片；文件名即 ID | `open → verifying → done`，验收退回则 `verifying → open` |
| Task | Issue 正文 Checklist 或 Thread 内的执行步骤 | 勾选只表示该步完成，不触发 Issue 验收 |

工作项路径终生不随状态变化，不设 `active/`、`archive/`。Issue 继承 Feature 的架构锚点，必要时细化；底座工作和故障使用 `foundation`、`bugfix`。**决策 3A**：仅用标准二级标题 `## 验收标准`、`## 执行步骤（Tasks）`、`## 验收证据` 区分三段，不用隐藏标记解析本地正文。验收标准满足、证据齐备并按合同确认后才能标为 `done`；合入代码不能代替业务验收。

里程碑遵循**验收复盘 → 头脑风暴校准 → 锁定下个里程碑**。最多一个 `active`：锁定一个闭环，按独立验收结果划分 Feature，不设数量限制（[ADR 0037](0037-feature-boundaries.md) 修订），开工时才拆 Issue。下一个 `draft` 只记愿景，更远的主题只保留方向和架构链接，不计算完成率。上期交付冻结后，再据实际反馈决定下一期范围。

## 管道与视图

> 2026-12-15 由 [ADR 0030](0030-retire-pm-timestamp-drift.md) 修订：取消下文按提交时间报告架构漂移的规则。引用、状态与验收记录校验继续生效。

工具归 `scripts/pm/`：`types.mts` 定义四类记录（架构锚点、里程碑、Feature、工作项）；`scan.mts` 按稳定顺序向标准输出写 JSONL。`check.mts` 和 `view.mts` 分别从标准输入消费同一记录流：前者检查引用、状态、验收证据并报告架构漂移，后者渲染视图。`new.mts` 从 Feature 建工作项，`gh.mts` 单独适配 GitHub。JSONL 是工具间唯一接口；本地检查与视图不依赖网络或 GitHub 登录。Host PM 插件订阅 `pm-scan --watch`，不另建任务主库。

**决策 1b（模式 B）**：Git 仅保留确定性战略快照 `ROADMAP.md`，展示 Now / Next / Later / Shipped。同一输入产生相同字节，不含生成日期或手写区；切片不改，合入后刷新，离线可用 `pnpm pm:roadmap`。战术进度由 `pnpm pm:status` 现算，Obsidian 用 `docs/progress.base` 直接筛选工作项。`PROGRESS.md` 的历史治理索引先迁至 `docs/milestones/Governance.md`，再退出 Git。

**决策 2A**：彻底退役 `docs/roadmap.json`。先将 Storyboard 构建与治理等消费者切换到 JSONL，以里程碑、Feature 或架构锚点定位能力。全部消费者迁移验证并取得定向删除确认后，再移除旧源，不保留双写期。

## GitHub 的写入边界

- `pm-gh sync` 只从本地向 GitHub 镜像 Issue 与 Milestone。首次同步按隐藏的 `arch-pm-id` 查重，创建或找回对应 Issue 后仅回填一次 `ref:` URL；以后只更新远端托管正文和映射状态，保留非托管正文与评论。远端状态有分歧时报告并跳过，不能据此修改本地验收结论。
- `pm-gh import <N>` 是把网页提单一次性纳入本地管理的入口；`pm-gh enrich` 只在视图记录流上叠加远端信息。PR、评审与 CI 归 GitHub，不回写本地文件，不做双向同步。
- `open`、`verifying` 均映射为未关闭；后者标记待验收。需实机验收的 PR 用 `Refs #N`。只有合同约定的检查即为完整验收、证据齐备且获关闭授权时才用 `Closes #N`。本地 `done` 对应远端已完成，`shipped` 对应关闭远端里程碑。
- 合入 `milestone/*` 或 `dev` 后，`.github/workflows/pm-sync.yml` 对里程碑或工作项变更执行单向同步，只在战略快照字节改变时更新它。Host 的 Thread、Run、Worktree 租约与流式日志均不写入 Git 台账。

## 切换、代价与重议条件

**决策 4A**：从已清理的 `milestone/m1.5` 基线（`56557412`）直接切换，不等下一轮收口。Slice 2 封存已关闭的 #265 滞留包，为 #242、#261、#276、#277、#142 建立带 `ref:` 的本地映射；既有历史计划原地只读保留。各切片的实现边界见[实施计划](../plans/archive/2026-12-10-issue-276-arch-driven-local-pm/PLAN.md)。

继续修补旧账本仍需在 GitHub、计划和进度表之间裁定冲突；只以 GitHub 为准又会失去离线工作和仓内架构引用校验。选择本地真源的代价是一次存量迁移，以及联网协作时处理镜像漂移。若实际项目无法通过稳定文件路径、架构锚点及证据引用表达交付合同，再重议数据模型；仅展示 PR 或 CI 不构成引入第二套账本的理由。
