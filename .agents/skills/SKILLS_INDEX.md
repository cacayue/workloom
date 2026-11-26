# Workloom 技能任务与来源索引

先确定任务，再选一个主入口。所有仓内活动入口和触发条件见 [CATALOG](CATALOG.md)。本页不登记全局安装和插件。

## 个人日常精简白名单（28 个核心 Skill）

| 主题 | 首选技能 |
| --- | --- |
| 本仓专务与交付底盘 | [github-issue-first-delivery](delivery-operations/github-issue-first-delivery/SKILL.md)、[worktree-management](delivery-operations/worktree-management/SKILL.md)、[workloom-frontend](workloom/workloom-frontend/SKILL.md)、[workloom-host](workloom/workloom-host/SKILL.md)、[workloom-test](workloom/workloom-test/SKILL.md)、[git-commit-pr-writer](delivery-operations/git-commit-pr-writer/SKILL.md) |
| 破局思考、需求澄清与拆票 | [qiushi::contradiction-analysis](thinking-and-planning/contradiction-analysis/SKILL.md)、[mattpocock::grill-with-docs](thinking-and-planning/grill-with-docs/SKILL.md)、[mattpocock::to-spec](thinking-and-planning/to-spec/SKILL.md)、[mattpocock::to-tickets](thinking-and-planning/to-tickets/SKILL.md) |
| 摸底源码、架构与数据迁移 | [pstack::how](architecture-and-engineering/how/SKILL.md)、[pstack::architect](architecture-and-engineering/architect/SKILL.md)、[mattpocock::codebase-design](architecture-and-engineering/codebase-design/SKILL.md)、[ecc::database-migrations](architecture-and-engineering/database-migrations/SKILL.md) |
| 编码实现与前端/UI 质感 | [mattpocock::tdd](architecture-and-engineering/tdd/SKILL.md)、[modern-web-guidance](frontend-and-design/modern-web-guidance/SKILL.md)、[open-pencil](frontend-and-design/open-pencil/SKILL.md)、[unslop](frontend-and-design/unslop/SKILL.md) |
| 排障、测试、审查与安全把关 | [mattpocock::diagnosing-bugs](quality-and-rigor/diagnosing-bugs/SKILL.md)、[playwright-skill](quality-and-rigor/playwright-skill/SKILL.md)、[mattpocock::code-review](quality-and-rigor/code-review/SKILL.md)、[pstack::blast-radius](quality-and-rigor/blast-radius/SKILL.md)、[ecc::security-review](quality-and-rigor/security-review/SKILL.md) |
| 硬仗总控与跨会话交接 | [pstack::poteto-mode](quality-and-rigor/poteto-mode/SKILL.md)、[development-handoff](delivery-operations/development-handoff/SKILL.md) |
| 视觉图解、文字去味与防复犯进化 | [visual-answer](thinking-and-planning/visual-answer/SKILL.md)、[humanizer-zh](skill-maintenance/humanizer-zh/SKILL.md)、[pstack::correct](quality-and-rigor/correct/SKILL.md) |

### 三条日常黄金连招

- **需求拆票**：先用 `grill-with-docs` 对齐术语与边界，再用 `to-spec` 定规格、`to-tickets` 拆票。
- **功能交付**：用 `github-issue-first-delivery` 绑定 Issue，按 `tdd` 实现，再用 `workloom-test` 收集验收证据。
- **缺陷修复**：用 `diagnosing-bugs` 定位根因，用 `blast-radius` 找受影响的调用方，再用 `code-review` 复核。

## 按任务选择

| 任务 | 首选入口 | 按需补充 |
| --- | --- | --- |
| 开发 Workloom | [Workloom 开发、测试与交付](workloom/README.md) | 跨包导入、依赖和编译覆盖走[工程工具链](workloom/workloom-toolchain/SKILL.md)。前端、Host、测试、构建、部署分别有入口；[离线资料](workloom/resources/sources.md)随 Skill 一起维护。 |
| 接入 Issue、检查 worktree、准备提交 | [交付操作](delivery-operations/README.md) | [GitHub CLI](delivery-operations/gh/SKILL.md)、[交接提示词](delivery-operations/development-handoff/SKILL.md)。 |
| 排查目标工具链 | [pnpm](architecture-and-engineering/pnpm/SKILL.md)、[Vite](architecture-and-engineering/vite/SKILL.md)、[Vitest](architecture-and-engineering/vitest/SKILL.md) | [Tailwind](frontend-and-design/tailwindcss/SKILL.md)用于主应用；[Vue](architecture-and-engineering/vue/SKILL.md)限于 OpenPencil 嵌入等实际 Vue 边界。 |
| 设计、UI、可访问性 | [OpenPencil](frontend-and-design/open-pencil/SKILL.md)、[Modern Web Guidance](frontend-and-design/modern-web-guidance/SKILL.md) | [前端设计](frontend-and-design/frontend-design/SKILL.md)用于探索性视觉方向；生产实现以 Workloom 规则为准。 |
| 浏览器验证、说明图 | [Playwright](quality-and-rigor/playwright-skill/SKILL.md)、[Visual Answer](thinking-and-planning/visual-answer/SKILL.md) | 测试职责和检查边界见 [Workloom 测试](workloom/workloom-test/SKILL.md)。 |
| 领域建模、代码审查、诊断 | [架构、质量与验证](CATALOG.md#quality-and-rigor) | Matt Pocock 方法使用 [Workloom 项目适配](thinking-and-planning/mattpocock-adapter.md)；不要照搬上游目录合同。 |
| 查询当前进展或证据缺口 | [目标进度审查](quality-and-rigor/review-goal-progress/SKILL.md) | 从当前 Issue、实际代码与验证取证；计划、报告不能代替验收。 |
| 维护或更新 Skill | [索引维护](skill-maintenance/skills-index-updater/SKILL.md)、[外部技能更新](skill-maintenance/external-skill-updater/SKILL.md) | 先核对 [Agent 资产规则](../AGENTS.md)；不修改宿主全局安装。 |
| 分析参考项目源码流程并落档 | [参考项目源码流程与落档](architecture-and-engineering/reference-flow-walkthrough/SKILL.md) | 先读 [参考项目规则](../../Reference/AGENTS.md) 与目标 catalog 条目；核对参考提交后再引行号。 |
| 普通工程方法 | [通用工程方法](CATALOG.md#architecture-and-engineering) | 按具体问题选择；不批量加载，也不启用上游宿主的 hooks 或策略。 |

## 来源与版本

外部技能的来源、版本、许可与同步目录见 [sources.json](sources.json)。Workloom 专用资料见 [资料来源](workloom/resources/sources.md)。

## 历史与退役

[软件工程参考库](../../SourceProject/skills/README.md#workloom-活动库退役记录)保留旧流程的阅读入口与恢复基线。旧仓套件、运行器和历史 allowlist 不作为当前 Workloom 指令。外部工具只有在任务需要且宿主可用时才装配。
