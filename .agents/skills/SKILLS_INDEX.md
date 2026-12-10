# Workloom 技能任务与来源索引

不想记 Skill 名或需要全流程导引时，从 [workloom-guide](workloom-guide/SKILL.md) 按当前任务和授权选路。所有仓内活动入口和触发条件见 [CATALOG](CATALOG.md)。本页不登记全局安装和插件。

## 个人日常精简白名单（总导引 + 核心 Skill）

| 主题 | 首选技能 |
| --- | --- |
| 自动导引总入口 | [workloom-guide](workloom-guide/SKILL.md) |
| 本仓专务与交付底盘 | [github-issue-first-delivery](delivery-operations/github-issue-first-delivery/SKILL.md)、[worktree-management](delivery-operations/worktree-management/SKILL.md)、[workloom-frontend](workloom/workloom-frontend/SKILL.md)、[workloom-host](workloom/workloom-host/SKILL.md)、[git-commit-pr-writer](delivery-operations/git-commit-pr-writer/SKILL.md) |
| 破局思考、领域建模、需求澄清与拆票 | [qiushi::contradiction-analysis](thinking-and-planning/contradiction-analysis/SKILL.md)、[mattpocock::grill-with-docs](thinking-and-planning/grill-with-docs/SKILL.md)（依赖 [grilling](thinking-and-planning/grilling/SKILL.md) 与 [domain-modeling](thinking-and-planning/domain-modeling/SKILL.md)）、[mattpocock::wayfinder](thinking-and-planning/wayfinder/SKILL.md)（跨多会话决策地图，可由 Guide 自动选用，也可显式调用；按需配合 [mattpocock::prototype](thinking-and-planning/prototype/SKILL.md)）、[mattpocock::to-spec](thinking-and-planning/to-spec/SKILL.md)（仅参考）、[mattpocock::to-tickets](thinking-and-planning/to-tickets/SKILL.md)（仅参考） |
| 摸底源码、架构与数据迁移 | [pstack::how](architecture-and-engineering/how/SKILL.md)、[pstack::why](architecture-and-engineering/why/SKILL.md)（查历史理由）、[mattpocock::improve-codebase-architecture](architecture-and-engineering/improve-codebase-architecture/SKILL.md)（只读体检）、[pstack::architect](architecture-and-engineering/architect/SKILL.md)、[mattpocock::codebase-design](architecture-and-engineering/codebase-design/SKILL.md)、[workloom-host](workloom/workloom-host/SKILL.md)（SQLite 迁移） |
| 编码实现与前端/UI 质感 | [workloom-frontend](workloom/workloom-frontend/SKILL.md)、[workloom-ui-design](workloom/workloom-ui-design/SKILL.md)、[unslop](frontend-and-design/unslop/SKILL.md) |
| 排障、审查与安全把关 | [mattpocock::diagnosing-bugs](quality-and-rigor/diagnosing-bugs/SKILL.md)（仅参考）、[workloom-review](workloom/workloom-review/SKILL.md)（按模块/领域只读审查）、[mattpocock::code-review](quality-and-rigor/code-review/SKILL.md)（对指定差量分别审规范与规格）、[pstack::blast-radius](quality-and-rigor/blast-radius/SKILL.md)、[ecc::security-review](quality-and-rigor/security-review/SKILL.md) |
| 核心包与治理脚本独立测试流（任务合同或用户本轮明确授权写测试后进入） | [workloom-test](workloom/workloom-test/SKILL.md) 总控；按需用 [mattpocock::tdd](architecture-and-engineering/tdd/SKILL.md) 编写测试。运行已有测试不授予写入权限。 |
| 硬仗总控与跨会话交接 | [pstack::poteto-mode](quality-and-rigor/poteto-mode/SKILL.md)（仅限显式调用 `/poteto-mode`；保留锁定版本，不升级、不进默认流程）、[development-handoff](delivery-operations/development-handoff/SKILL.md) |
| 视觉图解、文字去味与防复犯 | [visual-answer](thinking-and-planning/visual-answer/SKILL.md)、[humanizer-zh](skill-maintenance/humanizer-zh/SKILL.md)、[pstack::correct](quality-and-rigor/correct/SKILL.md)（仅参考）（仅用户调用 `/correct`） |

### 三条日常黄金连招

- **需求拆票**：先用 `grill-with-docs` 对齐术语与边界，再按本仓 Issue 流程定规格、拆票。
- **功能交付**：用 `github-issue-first-delivery` 绑定 Issue → 按域规范实现 → 运行已有检查并用 `code-review` 核验。
- **缺陷修复**：从可观察的复现定位根因，用 `blast-radius` 找受影响的调用方，再用 `code-review` 复核。

## 按任务选择

| 任务 | 首选入口 | 按需补充 |
| --- | --- | --- |
| 开发 Workloom | [Workloom 开发、测试与交付](workloom/README.md) | 跨包导入、依赖和编译覆盖走[工程工具链](workloom/workloom-toolchain/SKILL.md)。前端、Host、测试、构建、部署分别有入口；[离线资料](workloom/resources/sources.md)随 Skill 一起维护。 |
| 校准里程碑、拆工作项和验收 | [workloom-pm](workloom/workloom-pm/SKILL.md) | 查看本地状态，按授权同步 GitHub 镜像。 |
| 接入 Issue、检查 worktree、准备提交 | [交付操作](delivery-operations/README.md) | [GitHub CLI](delivery-operations/gh/SKILL.md)、[交接提示词](delivery-operations/development-handoff/SKILL.md)。 |
| 排查目标工具链 | [pnpm](architecture-and-engineering/pnpm/SKILL.md)、[Vite](architecture-and-engineering/vite/SKILL.md)、[Vitest](architecture-and-engineering/vitest/SKILL.md) | [Tailwind](frontend-and-design/tailwindcss/SKILL.md)用于主应用。 |
| 设计、UI、可访问性 | [workloom-ui-design](workloom/workloom-ui-design/SKILL.md) | 新 Web API 或浏览器兼容性不明时查[离线专题](frontend-and-design/modern-web-guidance/SKILL.md)； [前端设计](frontend-and-design/frontend-design/SKILL.md)用于探索性视觉方向；人工签字后由 [workloom-frontend](workloom/workloom-frontend/SKILL.md) 复用同一 TSX 接线。 |
| 只运行已有检查或测试 | [4A · 只跑已有验证](workloom-guide/flows/testing-and-verify.md#4a--只跑已有验证默认) | 桌面用 `pnpm ui:inspect` 观测 Story 与实页；不得新增、修改或删除测试文件。 |
| 编写、补全或修改测试 | [4B · 独立测试流](workloom-guide/flows/testing-and-verify.md#4b--完整测试与独立验收流需明确授权) | 任务合同或用户本轮明确授权后，才用 [workloom-test](workloom/workloom-test/SKILL.md) 与 [mattpocock::tdd](architecture-and-engineering/tdd/SKILL.md) 验证核心包或治理脚本；获授权的核心集成任务可另查 [Playwright 浏览器取证资料](quality-and-rigor/playwright-skill/SKILL.md)。desktop 固定走 4A。 |
| 说明图 | [Visual Answer](thinking-and-planning/visual-answer/SKILL.md) | 按关系选图，按需要交付可编辑源文件。 |
| 领域建模、代码审查、诊断 | [架构、质量与验证](CATALOG.md#quality-and-rigor) | Matt Pocock 方法使用 [Workloom 项目适配](thinking-and-planning/mattpocock-adapter.md)；不要照搬上游目录合同。 |
| 查询当前进展或证据缺口 | [目标进度审查](quality-and-rigor/review-goal-progress/SKILL.md) | 从当前 Issue、实际代码与验证取证；计划、报告不能代替验收。 |
| 维护或更新 Skill | [索引维护](skill-maintenance/skills-index-updater/SKILL.md)、[外部技能更新](skill-maintenance/external-skill-updater/SKILL.md) | 先核对 [Agent 资产规则](../AGENTS.md)；不修改宿主全局安装。 |
| 分析参考项目源码流程并落档 | [参考项目源码流程与落档](architecture-and-engineering/reference-flow-walkthrough/SKILL.md) | 先读 [参考项目规则](../../Reference/AGENTS.md) 与目标 catalog 条目；核对参考提交后再引行号。 |
| 普通工程方法 | [通用工程方法](CATALOG.md#architecture-and-engineering) | 按具体问题选择；不批量加载，也不启用上游宿主的 hooks 或策略。 |

外部研究或显式查阅时可用 [OpenPencil](frontend-and-design/open-pencil/SKILL.md) 和 ECC 的 [REST API](architecture-and-engineering/api-design/SKILL.md)、[数据库迁移](architecture-and-engineering/database-migrations/SKILL.md)、[后端](architecture-and-engineering/backend-patterns/SKILL.md)、[前端](frontend-and-design/frontend-patterns/SKILL.md)资料。Workloom 自身的接口和存储按[跨端 HTTP 契约](../../docs/handbook/workflows/cross-end-http-api.md)和 [Host 指南](workloom/workloom-host/SKILL.md)执行。

## 来源与版本

外部技能的来源、版本、许可与同步目录见 [sources.json](sources.json)。Workloom 专用资料见 [资料来源](workloom/resources/sources.md)。

## 历史与退役

[软件工程参考库](../../SourceProject/skills/README.md#workloom-活动库退役记录)保留旧流程与已隔离高风险上游 Skill（[Issue #119](https://github.com/cacayue/workloom/issues/119) 移出默认发现范围的 `darwin-skill`、`arming-thought`）的只读参考副本与恢复基线。旧仓套件、隔离副本、运行器和历史 allowlist 不作为当前 Workloom 指令。外部工具只有在任务需要且宿主可用时才装配。
