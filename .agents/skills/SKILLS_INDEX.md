# Workloom 技能任务与来源索引

先确定任务，再选一个主入口。所有仓内活动入口和触发条件见 [CATALOG](CATALOG.md)。本页不登记全局安装和插件。

## 按任务选择

| 任务 | 首选入口 | 按需补充 |
| --- | --- | --- |
| 开发 Workloom | [Workloom 开发、测试与交付](workloom/README.md) | 跨包导入、依赖和编译覆盖走[工程工具链](workloom/workloom-toolchain/SKILL.md)。前端、Host、测试、构建、部署分别有入口；[离线资料](workloom/resources/sources.md)随 Skill 一起维护。 |
| 接入 Issue、检查 worktree、准备提交 | [交付操作](delivery-operations/README.md) | [GitHub CLI](agent-tools/gh/SKILL.md)、[交接提示词](agent-tools/development-handoff/SKILL.md)。 |
| 排查目标工具链 | [pnpm](workloom/resources/upstream/antfu/pnpm/upstream-SKILL.md)、[Vite](workloom/resources/upstream/antfu/vite/upstream-SKILL.md)、[Vitest](workloom/resources/upstream/antfu/vitest/upstream-SKILL.md) | [Tailwind](workloom/resources/upstream/tailwindcss/upstream-SKILL.md)用于主应用；[Vue](workloom/resources/upstream/antfu/vue/upstream-SKILL.md)限于 OpenPencil 嵌入等实际 Vue 边界。 |
| 设计、UI、可访问性 | [OpenPencil](open-pencil/SKILL.md)、[Modern Web Guidance](modern-web-guidance/SKILL.md) | [前端设计](frontend-experience/frontend-design/SKILL.md)用于探索性视觉方向；生产实现以 Workloom 规则为准。 |
| 浏览器验证、说明图 | [Playwright](playwright-skill/SKILL.md)、[Visual Answer](visual-answer/SKILL.md) | 测试职责和检查边界见 [Workloom 测试](workloom/workloom-test/SKILL.md)。 |
| 领域建模、代码审查、诊断 | [架构、质量与验证](CATALOG.md#架构质量与验证) | Matt Pocock 方法使用 [Workloom 项目适配](mattpocock/PROJECT_ADAPTER.md)；不要照搬上游目录合同。 |
| 查询当前进展或证据缺口 | [目标进度审查](spec-governance/review-goal-progress/SKILL.md) | 从当前 Issue、实际代码与验证取证；计划、报告不能代替验收。 |
| 维护或更新 Skill | [索引维护](skills-index-updater/SKILL.md)、[外部技能更新](external-skill-updater/SKILL.md) | 先核对 [Agent 资产规则](../AGENTS.md)；不修改宿主全局安装。 |
| 分析参考项目源码流程并落档 | [参考项目源码流程与落档](architecture/reference-flow-walkthrough/SKILL.md) | 先读 [参考项目规则](../../Reference/AGENTS.md) 与目标 catalog 条目；核对参考提交后再引行号。 |
| 普通工程方法 | [通用工程方法](CATALOG.md#通用工程方法) | 按具体问题选择；不批量加载，也不启用上游宿主的 hooks 或策略。 |

## 来源与版本

下表保留当前副本的已知来源记录。固定值用于追溯，不表示重新同步或运行验收。各目录的适配、许可及源文件优先。

| 当前副本 | 来源 | 已登记的版本或资料 |
| --- | --- | --- |
| Workloom | 本仓，Issue #18 | [Workloom 资料来源](workloom/resources/sources.md) |
| Playwright | `testdino-hq/playwright-skill` | `178d1cb537604279d7b54500c4823a6db42b9de6` |
| pnpm、Vite、Vitest、Vue | `antfu/skills` | `8886fe2d385d3644cbb47e46ae9cb1cf09307d3b` |
| Modern Web Guidance | `GoogleChrome/modern-web-guidance` | [来源记录](modern-web-guidance/SOURCE.json) |
| OpenPencil | `open-pencil/open-pencil` | `e21a1ad338209774a4ae74b7386154eeaac9b703`；[许可](open-pencil/LICENSE.txt) |
| Matt Pocock | `mattpocock/skills` | `6f7f7831a625f040a8e06a0e7954826b87ce775a`；[本仓适配](mattpocock/PROJECT_ADAPTER.md) |
| gstack | `garrytan/gstack` | `5dcd76b4eae6bb06f73460d3ab29cef8e33e8537`；[许可](gstack/LICENSE) |
| pstack | `Reference/agent-skills/pstack` | `0d2dc00df47d7686c94324cfe9c3444710d9f16d`；[许可](pstack/LICENSE) |
| ECC 选定方法 | `affaan-m/everything-claude-code` | `25278e7d7b6cf6e6a4e7a6c8e10f14ff22f0eb5b`；[本仓适配](ecc/PROJECT_ADAPTER.md) |
| 求是分析方法 | `HughYau/qiushi-skill` | `5ace7173b2d71fa7848c56a29f74b39d611c6cb3` |
| Darwin Skill | `alchaincyf/darwin-skill` | `8a8b66258e3c45d6ae4aea39719468c6428fcb0a` |
| Unslop | `heydamir/unslop` | `a6f121eee5f29c2f74976b75456feae8b66afb3a` |
| GitHub CLI、Pi、Visual Answer | 各入口随附资料 | [gh](agent-tools/gh/SKILL.md) · [Pi](agent-tools/pi-agent-cli/SKILL.md) · [Visual Answer 来源](visual-answer/references/sources.md) |
| humanizer-zh | 来源未确认 | 保留本地副本，不据名称猜测上游。 |

## 历史与退役

[软件工程参考库](../../SourceProject/skills/README.md#workloom-活动库退役记录)保留旧流程的阅读入口与恢复基线。旧仓套件、运行器和历史 allowlist 不作为当前 Workloom 指令。外部工具只有在任务需要且宿主可用时才装配。
