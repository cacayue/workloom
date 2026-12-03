# 旁路流：排障、源码摸底、交接清理与资产维护

> 本剧本供 [workloom-guide](../SKILL.md) 按需加载。[根规则](../../../../AGENTS.md#全仓约束)的 Issue 绑定和[测试编写边界](../../../../docs/handbook/standards/engineering-and-writing.md#测试编写边界)高于一切下游 Skill，含糊的“继续”不能扩大授权。状态速览与暂停不恢复主流。

---

## 旁路 A：复杂排障与防复犯

适用于一眼看不出根因的 Bug、偶现问题、性能回退：

1. **诊断循环（先找可观察复现再提假设）** → [mattpocock::diagnosing-bugs](../../quality-and-rigor/diagnosing-bugs/SKILL.md)
   - 优先复用已有检查、入口或回放，沿调用链追到负责该行为的层，不在调用方加兜底。连续三次修复失败就停手，重新检查这项职责是否放错了层。
   - 若候选修法在“叠 fallback 兜底”与“删旧路径”间摇摆，或触及持久化边界，先运行 `pnpm guidance retrieve retirement-and-fallback-boundaries,data-destruction-guard` 分级裁决。
   - 若多因素互相牵制、反复修不好，可先用 [qiushi::contradiction-analysis](../../thinking-and-planning/contradiction-analysis/SKILL.md) 抓主要矛盾。
2. **确认修复范围与波及面** → [pstack::blast-radius](../../quality-and-rigor/blast-radius/SKILL.md)
3. **获授权修复时** → 合回 [流 3 · 规范执行与 Review](execute-and-review.md)。
4. **同类错误复发** → 按需进入[旁路 C](#旁路-c按需复盘与沉淀)，先查原始证据。

---

## 旁路 B：常用独立工具与资产维护

| 你想做什么 | 路由 Skill |
| --- | --- |
| **How · 怎么跑 / 放哪一层** | 用 [pstack::how](../../architecture-and-engineering/how/SKILL.md) 查代码路径、调用链和分层归属。 |
| **Why · 为什么这样设计** | 用 [pstack::why](../../architecture-and-engineering/why/SKILL.md) 查 ADR、Issue 和提交记录中的设计理由。找不到原始说明时，把解释标为推断。 |
| **状态速览** | 优先读根目录 [PROGRESS.md](../../../../PROGRESS.md)，全局能力闭环与领域边界读 [ROADMAP.md](../../../../ROADMAP.md)；需要最新远端状态先运行 `pnpm progress:sync`，源码与证据深审转 [review-goal-progress](../../quality-and-rigor/review-goal-progress/SKILL.md)。只报最新增量、当前状态和待决项，不恢复执行。 |
| **恢复任务** | 按[恢复任务](../../../../docs/handbook/workflows/issue-driven-development.md#恢复任务)回读 Issue、相关评论、提交、计划和适用决定及设计。比对记录与当前工作树，差量不一致先暂停确认。 |
| **安全暂停** | 不启动新动作，不自动做 WIP commit。只交代已完成的证据、阻塞和恢复点。 |
| **分析 `Reference/` 参考项目调用链并落档** | [architecture::reference-flow-walkthrough](../../architecture-and-engineering/reference-flow-walkthrough/SKILL.md) |
| **图解复杂流程、架构、数据模型或对比** | [visual-answer](../../thinking-and-planning/visual-answer/SKILL.md) |
| **把当前上下文交接给其他 Agent 或新会话** | [development-handoff](../../delivery-operations/development-handoff/SKILL.md) |
| **盘点待提交/未关单/未归档，或清理已合并分支与 worktree** | [clean-branches-and-worktrees](../../delivery-operations/clean-branches-and-worktrees/SKILL.md) |
| **调用 GitHub CLI（查 Issue / PR / 分页）** | [gh](../../delivery-operations/gh/SKILL.md) |
| **写入超长 Markdown / 代码防参数截断** | [safe-file-write](../../delivery-operations/safe-file-write/SKILL.md) |
| **去除文档或说明里的 AI 生成腔** | [humanizer-zh](../../skill-maintenance/humanizer-zh/SKILL.md) |
| **调用本机 Pi CLI 执行角色化任务** | [pi-agent-cli](../../delivery-operations/pi-agent-cli/SKILL.md) |
| **创建、评测、同步或优化本仓 Skill** | [skill-creator](../../skill-maintenance/skill-creator/SKILL.md) · [external-skill-updater](../../skill-maintenance/external-skill-updater/SKILL.md) · [skills-index-updater](../../skill-maintenance/skills-index-updater/SKILL.md) |

## 旁路 C：按需复盘与沉淀

完工后按需复盘。用原始 diff、检查输出、评审记录或复现证据定位哪一步该改，再选最直接的改法：

| 证据指向 | 建议改哪里 |
| --- | --- |
| 漏路由或选错入口 | 修正已有导引入口或链接。 |
| 可机械判定的错误 | 优先查已有架构约束、类型、Lint 或脚本，再建议补最靠近根因的一层。参考 [pstack::correct](../../quality-and-rigor/correct/SKILL.md) 的顺序；完整流程仅由用户调用 `/correct`。 |
| 编码前可纠正的错误先验 | 更新 [Workloom 指引卡](../../workloom/guidance/)，运行 `node scripts/workloom-guidance.mts validate`。 |
| 可复用经验 | 产品或工程经验进 [docs/lessons/](../../../../docs/lessons/README.md)，Agent 工具经验进 [.agents/notes/](../../../notes/README.md)。 |
| 已批准的重大长期取舍 | 进 [docs/decisions/](../../../../docs/decisions/README.md)。修订标明 `amends` / `supersedes` 及原条款。 |
| 正式规范 | 更新 [docs/handbook/](../../../../docs/handbook/README.md) 的所属正文，在对应 `AGENTS.md` 挂指针。 |

按[文档生命周期](../../../../docs/handbook/standards/document-lifecycle.md)保留单一维护源，未决项留 Issue。复盘默认只提议；得到对应授权后才修改文件或规则。
