# 目标：架构文档驱动的本地项目管理体系（Arch-PM）完整架构设计

## 目标与不变量

从**第一性原理**出发，软件工程只有 3 个不可再约简的原子事实：**意图（架构文档）**、**变更（工作项文本）**、**现实（Git 历史与验收证据）**。一切路线图、进度面板、架构覆盖率与 GitHub 展示都是从这 3 样东西派生出的只读投影。

体系必须严格守住 6 条架构不变量：

1. **单一本地真源（Local-First SSOT）**：项目规划与交付状态 100% 存于仓内纯文本 Git 文件，离线、无网络、无 GitHub 账号下可全链路闭环运转。
2. **架构文档零状态污染**：`docs/architecture/` 与 `docs/decisions/` 只写系统意图、边界与契约，永不手写“进行中/已完成”，只提供稳定的 Markdown 标题锚点。
3. **路径永不搬迁**：工作项文件放在扁平目录 `docs/work/`，**文件名即 ID**，生命周期流转只改 1 行 `status`，文件路径终生不变（放弃的工作项直接 `git rm`，历史留存 Git）。
4. **单向写入主权（Single Writer）**：接入 GitHub 或任意外部平台时，严禁双向平权同步；外挂工具只允许**只读增强视图流（不回写本地）**或**单向镜像推送**。
5. **验收门禁不可绕过（对齐 INV-05）**：代码合入或 Checklist 全勾均不等于业务验收通过，必须经 `verifying → done` 人工确认并附带 `## 验收证据`。
6. **项目事实与过程态严格分离（对齐 [05-project-management.md](../../../architecture/05-project-management.md#本地台账与执行记录各有真相)）**：Git 只存项目级事实（目标、Feature、Issue 3 态、验收结论）；Workloom Host 存过程级事实（Thread、Run、Worktree 租约、流式日志与 EvidenceRef）。

---

## 敏捷四层模型与滚动规划闭环

### 1. 四层精准职责（零重叠、零文件爆炸）

| 层级 | 本质与职责 | 粒度尺度 | 验收者与 DoD | 仓内纯文本载体 |
| --- | --- | --- | --- | --- |
| **1. Milestone** | **1 个可端到端验证的产品价值闭环**（Why & Release Gate） | 1–3 周，每次聚焦 1 个核心闭环 | 人类端到端实机走通 → 标 `shipped` 并冻结 | `docs/milestones/<code >.md`（如 `M1.5.md`） |
| **2. Feature** | **用户可感知或架构可验证的完整能力**（What），**唯一直接锚定架构文档章节的规划层** | 1 个 Milestone 下 **2–5 个 Feature** | 下属 Issue 全部 `done` + Feature 端到端体验通过 | **内嵌于 `docs/milestones/<code >.md` 的结构化 `## Feature` 段落**（不另建 `docs/features/` 目录） |
| **3. Issue（Work Item）** | **可独立审查合并的垂直交付合同**（Deliverable Slice） | **1 会话 / 1 Worktree / 1 PR / 1–2 天**（人类一次能审完的 Diff） | 检查通过 + 人工确认（`open → verifying → done`） | `docs/work/<slug>.md`（扁平一票一文件；按需开工时 Just-in-Time 创建） |
| **4. Task** | **完成该 Issue 的具体执行步骤**（How） | 几十分钟~几小时 | 过程勾选，全勾不等于 Issue 完成 | **仅存于 Issue 正文 `## 执行步骤` Checklist 或 Host Thread 内**，永不单独建文件 |

*说明*：小 Feature（1 个 PR 可交付）允许 **1 Feature = 1 Issue**，不硬拆；独立底座重构或线上故障直接创建 `docs/work/<slug>.md`，归属 `feature: foundation` 或 `feature: bugfix`，不再成为无主孤儿。

### 2. 滚动波浪规划与里程碑校准仪式（Rolling Wave）

彻底废除“提前 3 个里程碑写死实现细节”的瀑布做法，按时间地平线严格分层：

- **Now（当前 1 个 `active` 里程碑）**：锁定 1 个核心闭环 + 2–5 个 Feature（各带 `arch` 锚点与 Feature 级验收口径）；每个 Feature **开工时才拆出对应 `docs/work/*.md`（Issue）**。
- **Next（下 1 个 `draft` 候选里程碑）**：仅写 3–5 行愿景假说与方向要点，**禁止拆 Issue、禁止写协议字段细节**。
- **Later（远期 `draft` 主题）**：仅保留 1 行定位 + 指向架构文档的链接，**不统计完成率**。
- **里程碑间必经「验收复盘 → 头脑风暴校准」闸门**：
  1. 上个里程碑实机验收完成并标记 `shipped`（含 `released_tag`），真实使用暴露的短板与债集中汇总；
  2. 开展 1 轮短头脑风暴（Retro + Kickoff），基于真实反馈重写/裁剪下个里程碑的闭环目标与 Feature 列表；
  3. 仅将这 1 个新里程碑切为 `active`，其余继续保持 `draft`。

---

## 纯文本真源 Schema

### 1. 里程碑文件：`docs/milestones/M1.5.md`

```markdown
---
code: M1.5
title: 对话流导航、工作区管理与设置重构
status: active              # draft | active | shipped
order: 5                    # 排序序号，明确先后关系
released_tag:               # shipped 时填写 Git Tag（如 v0.5.0），一旦 shipped 冻结不重算
---

## 价值闭环
一句话说明交付那天用户能端到端做成什么事。

## 本阶段不做（Non-Goals）
- 不做图形化 Push/PR 冲突解决面板（留后续校准）
- 不做插件装配（留 M3）

## Features

### F1: stream-nav-branch · 对话流重构、目录导航与对话分支
- arch: docs/architecture/02-runtime-and-providers.md#事件与状态投影
- accept: 40 万字长对话平滑分页、⌘F 检索、划词引用与 forkFromRun 实页验收通过。

### F2: workspace-branch · 项目、分支与 Worktree 管理
- arch: docs/architecture/03-workbench-and-tools.md#工作区与隔离槽位
- accept: 主目录占用感知切分支、新建会话惰性创建隔离 Worktree、设置页安全清理闭环通过。
```

*注*：`draft` 里程碑只需 `code` / `title` / `status: draft` / `order` + `## 价值闭环`（方向假说）+ `## 架构方向`（链接），**不强求写 `## Features`**。

### 2. 工作项文件（Issue）：`docs/work/<slug>.md`

```markdown
---
milestone: M1.5
feature: workspace-branch                             # 对应里程碑下 Feature slug，或 foundation / bugfix
arch:                                                 # 可选覆盖/细化架构锚点；省略时自动继承所属 Feature 的 arch
  - docs/architecture/03-workbench-and-tools.md#工作区与隔离槽位
status: open                                          # 仅 3 态：open | verifying | done
ref: https://github.com/cacayue/workloom/issues/252   # 可选；任意外部系统标准 URL
---

# 工作区与分支管理一期：主目录分支与 Worktree 创建

## 验收标准
- [ ] 主目录分支探测与占用感知切换在实页可验证
- [ ] 新建对话一键隔离 Worktree 惰性创建且拒绝失效槽位

## 执行步骤（Tasks）
- [x] Host 分支探测与租约占用检查
- [ ] Desktop 顶栏与侧栏分支切换器接线

## 验收证据
- （迁至 `status: done` 时必填：验证命令输出、提交 SHA 或 4A 实页证据路径）
```

---

## 架构与模块边界（Unix 管道深模块）

按 `mattpocock::codebase-design` 设计 4 个正交深模块，模块间唯一 Seam 为 **标准 JSONL 文本流（`stdout` → `stdin`）**，源码归属 `scripts/pm/`：

```text
scripts/pm/
├── types.mts   # 唯一共享 JSONL 记录类型与枚举（ArchAnchor / MilestoneRecord / FeatureRecord / WorkItemRecord）
├── scan.mts    # Module 1: pm-scan  — 扫描仓库与可选跨分支只读聚合，输出确定性 JSONL
├── check.mts   # Module 2: pm-check — 消费 JSONL，校验不变量与架构漂移，静默通过/报错退出
├── view.mts    # Module 3: pm-view  — 消费 JSONL，纯函数渲染 ROADMAP.md（留仓）与终端实时驾驶舱/覆盖率（不落盘）
├── new.mts     # Helper:   pm-new   — 按模板一键生成 docs/work/<slug>.md（自动继承当前里程碑与 Feature 架构锚点）
└── gh.mts      # Adapter 4: pm-gh   — 可选 GitHub 外挂过滤器（sync 幂等单向同步 / import 导入 / enrich 只读叠加 PR/CI）
```

### 管道组合用法（纯本地与接入 GitHub 共享同一内核）

```bash
# 1. 纯本地离线门禁（挂入 pnpm run check:fast 与 pre-commit）
pnpm pm:scan | pnpm pm:check

# 2. 终端实时驾驶舱（取代原 PROGRESS.md，不落盘不脏工作区）
pnpm pm:status   # 等价于：pnpm pm:scan --branches | pnpm pm:gh enrich | pnpm pm:view --format status

# 3. 刷新根目录只读战略快照 ROADMAP.md（100% 确定性，仅主干合入或里程碑变更时执行）
pnpm pm:roadmap  # 等价于：pnpm pm:scan | pnpm pm:view --format roadmap --write ROADMAP.md

# 4. 一键新建工作项（自动填入当前 active 里程碑与对应 Feature 的 arch 锚点）
pnpm pm:new m1.5-foo --feature workspace-branch

# 5. 终端速览架构覆盖率（哪些架构章节无 Feature/Issue 覆盖）
pnpm pm:scan | pnpm pm:view --format coverage

# 6. 幂等单向同步到 GitHub Issue & Milestone（开工建单回填 ref，合入后同步状态）
pnpm pm:gh sync m1.5-workspace-branch
pnpm pm:scan | pnpm pm:gh sync --dry-run

# 7. 从 GitHub 网页临时提单一次性导入本地工作项
pnpm pm:gh import 277
```

---

## 开发前检查

1. **归属与过载防线**：
   - 新架构归属 `scripts/pm/{types,scan,check,view,gh}.mts`（每文件职责单一，目标均 < 250 行），唯一公共流契约为 `types.mts` 定义的 JSONL schema。
   - **严禁**把新逻辑塞回 540 行的 `scripts/sync-progress.mts`；复用现有 `scripts/markdown-links.mts` 的 `createAnchorChecker` 进行架构锚点存在性校验。
2. **实现选择**：
   - **本地核心（自建）**：Node 24 原生 TypeScript（`.mts`），零新增 npm 依赖，确保离线、快速、可测试且可直接复用到 Workloom Host。
   - **设计借鉴**：单文件融合 Spec/AC/Plan/Summary 与 `--branches` 跨分支只读感知借鉴 `Backlog.md`；任务与架构图靠 CLI JSON 流解耦借鉴 `Groma.md`。
   - **外部适配（可选外挂）**：`pm-gh` 仅在显式调用时通过 `gh` CLI 读写，不引入 SDK；若 `gh` 未安装或未登录，给出可诊断提示并允许核心纯本地管道照常运行，退出成本为零。
3. **多阶段状态与非法转换**：
   - **Milestone 状态机**：`draft → active → shipped`。禁止跳过 `active` 直接 `shipped`；`shipped` 必须含 `released_tag` 或交付日期且冻结，禁止脚本回溯修改已 `shipped` 里程碑的完成态；同时最多允许 **1 个 `active` 里程碑**（防止多头失焦）。
   - **Work Item（Issue）状态机**：`open → verifying → done`，允许 `verifying → open`（验收退回）。`pm-check` 拒绝：① `status: done` 但 `## 验收证据` 为空或仍有未勾 AC；② `status` 不在枚举内；③ 跨分支存在同文件不同状态且产生身份歧义时 Fail-Closed 告警。
4. **旧入口退役与消费者迁移**：
   - **先迁消费者**：`storyboard-build.mts` / `storyboard-governance.mts` 改为消费 `pm-scan | pm-check` JSONL 事实流（不再正则反扒 `PROGRESS.md`）；`flow-context.mts` 仅保留切片对 `ROADMAP.md` 的只读保护，移除 `PROGRESS.md` 与 `docs/plans/README.md` 强耦合；`docs-and-plans.mts` 删旧 `PLAN.md` 校验段改接 `pm-check`；`docs/progress.base` 迁至 `docs/work`；旧 `PROGRESS.md` 中的历史治理主题索引（`#50`~`#165`）迁入 `docs/milestones/Governance.md` 归档。
   - **同切片 `delete-first` 退役**：删除根目录 `PROGRESS.md`（高频瞬态退出 Git）、`scripts/archive-plan.mts`、`scripts/lib/plan-frontmatter.mts`、`scripts/lib/plan-outputs.mts`、`scripts/sync-progress.mts` 及 `package.json` 中的 `plan:archive`（不留长期兼容壳）。
   - **持久态保护（Data Destruction Guard）**：`docs/plans/archive/`（50 份历史归档）原地封存为只读档案，不删除不改写；`docs/roadmap.json` 在全部消费者（含 `storyboard-build.mts` / `storyboard-governance.mts`）迁移验证通过并获定向确认后彻底删除（决策 `2A`）。

---

## 接口契约与状态机

### 1. JSONL 统一流契约（Seam）

每行一个带判别字段 `kind` 的 JSON 对象，按 `(kind, order/id)` 确定性排序：

```ts
type PmRecord =
  | { kind: 'arch_anchor'; file: string; anchor: string; heading: string; lastCommitAt: string }
  | { kind: 'milestone'; code: string; title: string; status: 'draft' | 'active' | 'shipped'; order: number; releasedTag?: string; goal: string; nonGoals: string[]; file: string }
  | { kind: 'feature'; id: string; milestone: string; slug: string; title: string; arch: string[]; accept: string; file: string; line: number }
  | { kind: 'work_item'; id: string; file: string; title: string; milestone: string; feature: string; arch: string[]; status: 'open' | 'verifying' | 'done'; ref?: string; acDone: number; acTotal: number; hasEvidence: boolean; activeBranch?: string; branchConflict?: boolean; lastCommitAt?: string; external?: { prUrl?: string; ci?: string; issueState?: string } }
```

### 2. `pm-check` 四大硬门禁规则

1. **引用完整性**：`work_item.milestone` 必须存在；`work_item.feature` 必须命中对应里程碑 Feature 或保留字 `foundation`/`bugfix`；所有 `arch` 路径与 `#anchor` 必须经 `createAnchorChecker` 存在性校验。
2. **单活跃里程碑约束**：全仓 `status: active` 的里程碑数量 `<= 1`；`shipped` 里程碑不允许新挂 `status !== 'done'` 的工作项。
3. **验收证据门禁**：`status: done` 必须满足 `acDone === acTotal`（若存在 AC）且 `hasEvidence === true`。
4. **架构漂移检测（Warning / 可配 Strict）**：若某 `arch_anchor` 的最新 Git 提交时间晚于关联 `done` 工作项的最新提交时间，输出架构漂移提示，提醒人工复核是否需要补开变更工作项。

### 3. 视图维护策略：战略留仓（`ROADMAP.md`）+ 战术现算（`pnpm pm:status`）

遵循**模式 B（已拍板）**，彻底解决派生文件写冲突与日期噪音：

- **`ROADMAP.md`（留仓只读战略地图，Milestone × Feature 视角）**：
  - **100% 确定性纯函数生成**：删除 `updated_at` 日期头、手写区与一切本机环境字段，真源不变即 0 字节 Diff；切片分支永不修改、永不提交 `ROADMAP.md`；PR 合入 `milestone/*` 后由 `.github/workflows/pm-sync.yml` 自动刷新（离线主仓可手跑 `pnpm pm:roadmap`）。
  - **4 段清爽结构**：
    1. **Now（当前 1 个 `active` 里程碑）**：1 句闭环目标 + 精炼 Non-Goals + Feature 进度表（名称、架构锚点链接、Issue 完成数 `done/total`、当前状态）；
    2. **Next（下 1 个 `draft` 候选里程碑）**：愿景假说 + 明确标注「待当前里程碑验收后头脑风暴校准」；
    3. **Later（远期 `draft` 主题）**：每阶段 1 行 + 架构文档链接，不拆槽、不计百分比；
    4. **Shipped（已交付里程碑）**：每阶段浓缩 1 行（版本 + 交付闭环摘要 + Tag），默认紧凑展示。
- **`PROGRESS.md` 彻底退出 Git → 改为实时计算视图**：
  - **终端驾驶舱（`pnpm pm:status`）**：0.2 秒实时计算输出，不落盘、不脏工作区，包含：① 顶部 `🔵 待验收（verifying）` + `⚠️ 门禁/架构漂移/跨分支冲突` 告警；② 当前 Milestone 的 Feature → Issue 推进树（`[x]` done / `[~]` verifying / `[>]` 活跃分支 / `[ ]` open，联网时附 PR/CI 状态）；③ 当前里程碑 `foundation` / `bugfix` 轨道。
  - **图形实时消费**：Obsidian 用户通过更新后的 `docs/progress.base` 实时筛选 `docs/work/`；未来 Workloom PM 面板直接订阅 `pm-scan --watch` JSONL 流。
  - **旧内容迁移**：原 `PROGRESS.md` 里的陈年治理主题索引（`#50`~`#165`）迁入 `docs/milestones/Governance.md` 归档，原「手动聚焦」由当前 `active` 里程碑 `## 价值闭环` 直接承载。

### 4. GitHub Issue 与 PR 单向同步契约（`pm-gh`）

在继续使用 GitHub Issue 与 PR 协作期间，严格遵循**单一写入主权（Single Writer）**，绝不做双向平权同步：

| 对象 | 写入主权 | 联动规则 |
| --- | --- | --- |
| Milestone / Feature / Issue 规格与状态 | **本地 Git（`docs/milestones/` + `docs/work/`）** | `pm-gh sync` 单向推送至 GitHub（本地按需执行 + PR 合入后 GitHub Action 保底） |
| PR / Code Review / CI Checks | **GitHub 原生** | **永不回写本地文件**；`pm-gh enrich` 在渲染视图时只读叠加进 JSONL |
| Issue 评论区讨论 | **GitHub 原生** | `pm-gh sync` 仅更新正文托管区，永不触碰评论区 |
| 网页临时提单 | 一次性导入归本地 | `pm-gh import <N>` 生成 `docs/work/<slug>.md` 并绑定 `ref:` |

#### A. `pm-gh sync [slug] [--dry-run] [--force]` 幂等单向同步规则

1. **防重幂等锚点**：在生成的 GitHub Issue 正文托管区（`<!-- arch-pm:begin --> ... <!-- arch-pm:end -->`）底部写入隐藏标识 `<!-- arch-pm-id: <slug> -->`。首次同步（本地无 `ref:`）时先按该锚点查远端，不存在才创建，避免网络重试建重单。
2. **唯一一次本地回填**：首次建单成功后，仅将新建 URL 回填到本地 frontmatter `ref: https://github.com/<owner>/<repo>/issues/<N>`；此后绑定永久稳定，`pm-gh sync` 不再修改本地文件。
3. **单向状态映射**：
   - `status: open` → 远端保持 `OPEN`（存在活跃分支/PR 挂 `state:in-progress`，否则 `state:ready`）；
   - `status: verifying` → 远端保持 `OPEN` + `state:pending-verify`（**绝不关闭**，保留人工实机验收闸门）；
   - `status: done` → 远端关闭为 `CLOSED (COMPLETED)`，并附带 `## 验收证据` 摘要；
   - `docs/milestones/<M>.md` 标 `shipped` → 远端关闭对应 GitHub Milestone。
4. **冲突防呆（Fail-Safe）**：若远端已被人工提前关闭或标签偏离，而本地仍处于 `open`/`verifying`，默认输出漂移告警并跳过覆写，由人确认是将本地迁至 `done` 还是以 `--force` 强制以本地为准覆盖远端。

#### B. PR 协作闭环与 GitHub Action 保底

1. **开工拿号**：新建 `docs/work/<slug>.md` → 跑 `pnpm pm:gh sync <slug>` 拿 Issue 号 `#N` 并回填 `ref:` → 沿用 `pnpm delivery start --issue <N> --slug <slug>` 开独立 Worktree。
2. **提 PR 绑定**：
   - 需人工实机验收的产品单：PR 内将本地 `status` 改为 `verifying`，PR 描述写 `Refs #<N>`（合入不关单）；
   - CI 通过即验收的工程/重构/故障单：PR 内补 `## 验收证据` 并将 `status` 改为 `done`，PR 描述写 `Closes #<N>`。
3. **合入自动保底**：新增 `.github/workflows/pm-sync.yml`，监听 `milestone/*` / `dev` 分支上 `docs/milestones/**` 与 `docs/work/**` 变更，自动执行 `pnpm pm:scan | pnpm pm:gh sync` 并按需刷新根目录 `ROADMAP.md`（仅字节变化时提交）；人工实机验收通过后，只需在本地补 `## 验收证据`、改 `status: done` 并推送，远端 Issue 自动关闭、战略路线图自动刷新，无需手工搬目录或维护 `PROGRESS.md`。

### 5. 人机快速推进层：CLI 优先 + 唯一极薄 `workloom-pm` Skill

遵循“**确定性读写沉进 CLI，人机判断与推进节奏交给极薄 Skill**”原则（不提前空建无 CLI 消费者的 Skill，在 Slice 4/5 与 CLI 同切片交付）：

- **新建 1 个极薄 Skill**：`.agents/skills/workloom/workloom-pm/SKILL.md`（约 60–80 行，同步登记进技能索引），只承接 CLI 无法替代的 **3 条高频交互闭环**：
  1. **里程碑验收与校准**：跑 `pnpm pm:status` 汇总本轮遗留与痛点 → 发起 1 轮短头脑风暴（定 1 句价值闭环 + Non-Goals + 2~5 个锚定 `docs/architecture/` 的 Feature）→ 经确认写入 `docs/milestones/<Next>.md` 并将上个里程碑标 `shipped`。
  2. **选定 Feature 快速拆票开工**：读取该 Feature 锚定的架构文档章节 → 按「1 会话 1 PR」给出垂直切片拆分建议 → 获确认后一键串联 `pnpm pm:new` → `pnpm pm:gh sync`（拿 Issue 号并填 `ref:`）→ `pnpm delivery start`（开独立 Worktree）。
  3. **验收与架构漂移收口**：跑 `pnpm pm:status` 拉出 `verifying` 与架构漂移告警 → 逐项向人核对实机证据 → 获确认后补写 `## 验收证据`、改 `status: done` 并 `pnpm pm:gh sync` 自动关单。
- **瘦身既有技能，不叠床架屋**：`workloom-guide` 的流 2 与状态速览/里程碑收口统一路由至 `workloom-pm`；`clean-branches-and-worktrees` 移除旧 `plan:archive` 与 `roadmap.json` 手工核对步骤，收口为 `pnpm pm:status` + 清理闲置 Worktree。

---

## 长期真值提炼目标

本方案审定并按切片实施后，须同步提炼更新以下长期真值文档：

1. 新建 [docs/decisions/0021-arch-driven-local-pm.md](../../../decisions/README.md)（登记于 `docs/decisions/README.md`）：固化纯文本单向真源、四层敏捷模型、滚动校准闭环与 Unix 管道架构决策。
2. 更新 [docs/architecture/05-project-management.md](../../../architecture/05-project-management.md)：将 `docs/milestones/` + `docs/work/` 与 `pm-scan` JSONL 协议作为产品默认本地台账与 Host PM 插件的直接消费契约。
3. 更新 [AGENTS.md](../../../../AGENTS.md)、[docs/handbook/repository-layout.md](../../../handbook/repository-layout.md)、[docs/handbook/standards/document-lifecycle.md](../../../handbook/standards/document-lifecycle.md) 与 [docs/handbook/workflows/issue-driven-development.md](../../../handbook/workflows/issue-driven-development.md)：完成交付流程、滚动校准仪式与门禁命令切换。
4. 更新 `.agents/skills/` 中受影响的交付与导引技能（`workloom-guide`、`clean-branches-and-worktrees`、`branch-and-fast-verify`、`mattpocock-adapter`）。
