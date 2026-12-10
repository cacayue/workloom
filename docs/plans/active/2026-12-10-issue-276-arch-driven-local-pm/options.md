# 方案对比与权衡：项目管理与路线图体系重构

## 候选方案对比

| 维度 | 方案 A：补丁修补现行体系 | 方案 B：纯 GitHub-First 单向流 | 方案 C（推荐）：Arch-PM 本地优先 + Unix 管道 |
| --- | --- | --- | --- |
| **核心思路** | 保留 `roadmap.json` + `PLAN.md` + GitHub，放宽校验、特判已关 Milestone | 状态 100% 归 GitHub Issue/Milestone，删 `PLAN.md` 状态与 `archive/` | 仓内纯文本四层真源（`architecture` + `milestones` + `work`）+ `pm-scan \| pm-check \| pm-view`，GitHub 退为可选 `pm-gh` |
| **消除四重状态漂移** | ❌ 治标不治本，多源并存仍会反复漂移 | ✅ 彻底消除 | ✅ 彻底消除 |
| **摆脱 GitHub 强依赖** | ❌ 强依赖 `gh` 与网络 | ❌ 100% 强绑定 GitHub | ✅ 100% 离线本地闭环，可随时换平台或拔掉外部系统 |
| **支撑“架构文档驱动 PM”** | ❌ `archRef` 只是死字符串 | ⚠️ GitHub Issue 无法原生校验仓内架构锚点与漂移 | ✅ 架构锚点断链校验、架构覆盖度矩阵、架构漂移告警全部原生闭环 |
| **反哺产品 `05-project-management.md`** | ❌ 毫无复用价值 | ❌ 与产品“默认本地无后端”原则背道而驰 | ✅ 直接成为 Workloom 本地项目管理插件的 Dogfooding 内核 |
| **解决里程碑瀑布锁死与层级模糊** | ❌ 仍是能力槽大锅炖 | ⚠️ 仅依赖 GitHub Milestone/Issue 两层，缺 Feature 语义层 | ✅ 明确 `Milestone → Feature → Issue → Task` 四层 + 验收后头脑风暴校准闭环 |
| **多 Worktree 并行冲突** | ❌ `PROGRESS.md` / `docs/plans/README.md` / `roadmap.json` 高频冲突 | ✅ 低冲突 | ✅ 一票一文件扁平目录，零目录搬迁，零集中索引冲突 |
| **迁移与维护成本** | 短期小，长期反复救火 | 中等 | 一次性根治，长期删掉的旧治理代码多于新增代码 |

**裁决结论**：采用 **方案 C（Arch-PM）**。方案 A 属于典型补丁，不触碰根因；方案 B 虽能消除本仓双轨，但把项目锁死在 GitHub 上，既不支持离线架构漂移门禁，也无法向产品 `05-project-management.md` 延展。

---

## 外部参考借鉴与奥卡姆剃刀取舍（Backlog.md + Groma.md）

基于仓内 `Reference/protocols-tools/Backlog.md` 与 `Reference/protocols-tools/groma.md`（上游源码参考）的一手源码分析：

| 设计点 | 参考项目做法 | Arch-PM 的吸收或精简决策 |
| --- | --- | --- |
| **单文件融合规格与计划** | Backlog.md 把 Description + AC + DoD + Plan + Summary 合进单文件 Markdown | **吸收**：一个 `docs/work/<slug>.md` 合并原 Issue + PLAN.md，消灭两处同步 |
| **里程碑极简化** | Backlog.md 里程碑独立成极简 Markdown，不存任务数组 | **吸收并升级**：`docs/milestones/<M>.md` 同时承载 2–5 个 Feature 定义与架构锚点，不存 Issue 列表 |
| **跨分支状态只读感知** | Backlog.md `cross-branch-tasks.ts` 扫描活跃分支并把非当前分支标为只读、歧义 Fail-Closed | **吸收**：放进 `pm-scan --branches`，天然适配 Workloom 多 Worktree 并行 |
| **任务与架构解耦协议** | Groma.md 通过 `spawn('backlog task list --json')` 消费任务并钉到 C4 架构图 | **吸收**：确立 JSONL 文本流为唯一 Seam；在 Bottom-up 代码之外补齐 Top-down 架构设计文档锚点 |
| **生命周期目录搬迁** | Backlog.md 做了 `tasks/ → completed/ → archive/`，被迫写 449 行 `task-identity-index.ts` 做路径归一化 | **剃刀砍掉**：`docs/work/` 扁平永不搬迁，用 3 态 `status` 表达生命周期，复杂度归零 |
| **重型 Frontmatter** | Backlog.md 任务 frontmatter 膨胀至 15+ 字段 | **剃刀砍掉**：压到 3 必填 + 1 可选（`milestone` / `feature` / `status` / 可选 `arch`、`ref`） |

---

## 已拍板决策全量确认

全部 5 项设计边界决策已于 2026-12-10 人工确认锁定：

1. **决策 1（已拍板）· 本地真源 + 继续使用 GitHub Issue 与 PR**：采用 Local Work-Item First（`docs/milestones/` + `docs/work/` 为单一真源），继续使用 GitHub Issue 与 PR——通过 `pm-gh sync`（本地手动 + 合入后 `.github/workflows/pm-sync.yml` 自动保底）单向同步至 GitHub Issue/Milestone，PR/Review/CI 由 GitHub 原生承载并通过 `pm-gh enrich` 只读叠加（见 [design.md](design.md#4-github-issue-与-pr-单向同步契约pm-gh)）。
2. **决策 1b（已拍板 · 模式 B）· `ROADMAP.md` 留仓 + `PROGRESS.md` 退出 Git**：`PROGRESS.md` 退出 Git（原治理主题索引迁入 `docs/milestones/Governance.md`），改由 `pnpm pm:status` 实时计算 + `docs/progress.base` 实时筛选；根目录仅留 100% 确定性的战略快照 `ROADMAP.md`（切片禁改，合入后由 Action 自动刷新，见 [design.md](design.md#3-视图维护策略战略留仓roadmapmd-战术现算pnpm-pmstatus)）。
3. **决策 2A（已拍板）· 彻底退役 `docs/roadmap.json`**：Slice 4 将 `storyboard-build.mts` 与 `storyboard-governance.mts` 迁至直接消费 `pm-scan` JSONL（`capabilityIds` 对齐 `milestone/feature` 或架构锚点），迁移验证并经定向确认后彻底删除 `docs/roadmap.json`。
4. **决策 3A（已拍板）· 标准二级标题解析**：工作项正文采用 3 个标准二级标题（`## 验收标准` / `## 执行步骤（Tasks）` / `## 验收证据`），零 HTML 注释噪音，由 Markdown 解析器精确提取 AC 与证据状态。
5. **决策 4A（已拍板）· 立即基于干净基线切换**：`#252/#255/#256/#262/#266` 已在 `milestone/m1.5` (`56557412`) 全部归档并关闭，仅余已关闭的 `#265` 滞留包直接归档封存，Slice 2 为当前少量开放 Issue（`#242/#261/#276/#277/#142`）建立 `docs/work/*.md` 映射并直接切换。
