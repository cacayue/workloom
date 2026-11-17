# Skills Index

最后更新：2026-11-09
生成方式：磁盘枚举（`.agents/skills/` 下所有含 `SKILL.md` 的目录）

命名约定：来源聚合 Skill 使用 `<namespace>::<skill>` 作为 canonical name；物理目录保留来源根目录与 Skill 目录，调用时优先使用命名空间名称。

---

## 跨来源语义导航

首选入口与同类能力分工由 [统一技能库](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/README.md) 的 [任务选择表](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/66cafe-dev/references/task-routing.md) 维护；本节用于跨来源检索，不要求一次加载所有 refs。

本节按任务意图组织 ref，允许同一 ref 出现在多个入口；每个技能的唯一实体路径与来源仍以本文件后面的 ref 矩阵和来源矩阵为准。

| 语义组 | 适用任务 | 入口 refs |
|--------|----------|-----------|
| Agent 工程 | 设计 agent 工具面、运行循环、评估、上下文与长任务治理 | `ecc::agent-harness-construction`, `ecc::agentic-engineering`, `ecc::ai-first-engineering`, `ecc::continuous-agent-loop`, `ecc::continuous-learning-v2`, `ecc::enterprise-agent-ops`, `ecc::eval-harness`, `ecc::iterative-retrieval`, `ecc::nanoclaw-repl`, `pi-agent-cli`, `prompt-master`, `development-handoff`, `ecc::cost-aware-llm-pipeline` |
| Skill 治理 | 创建、更新、发现、评估优化、允许列表、索引和安全写入 | `skill-creator`, `external-skill-updater`, `skills-index-updater`, `darwin-skill`, `local-skills-manifest`, `local-skill-check`, `safe-file-write`, `talk-normal` |
| 产品规划与变更工作流 | 澄清目标、建立 Issue-first 合同、拆分 EPIC、设计 RFC、编排 AIDLC、OpenSpec 和项目级变更 | `github-issue-first-delivery`, `rd-harness-auto`, `rd-harness-*`, `aidlc-codex-host-adapter`, `ecc::blueprint`, `epic-decomposer`, `epic-decomposer-wrapper`, `ecc::project-guidelines-example`, `ecc::ralphinho-rfc-pipeline`, `ecc::strategic-compact`, `openspec/*`, `source-command/*`, `gstack-plan-ceo-review`, `gstack-plan-design-review`, `gstack-plan-eng-review`, `gstack-plan-devex-review`, `gstack-plan-tune` |
| 架构与领域建模 | 设计 Module、Interface、Implementation、Aggregate、Bounded Context 与迁移边界 | `architecture::*`, `ecc::api-design`, `ecc::backend-patterns`, `ecc::frontend-patterns`, `coffee-abp/*` |
| 规格治理与证据链 | 从目标和真值抽取不变量、约束、门禁并复核完成度 | `t1-truth-index-builder`, `c1-invariants-extractor`, `c2-constraints-extractor`, `c3-gatekeeper-rules-compiler`, `v2-violation-detector`, `review-goal-progress`, `dod-verify`, `software-practice-critic` |
| 质量、测试与诊断 | 代码质量、单测、E2E、性能回归、生产诊断和验证闭环 | `code-smell-detector`, `plankton-code-quality`, `unit-test-auto-generator`, `business-flow-test`, `verify`, `test-list-card-repair`, `e2e-worktree-playwright`, `opsx-strict-worktree-e2e`, `performance-aware-coding-assistant`, `performance-regression-detector`, `production-diagnostics-assistant`, `capacity-planning-load-test-generator`, `async-concurrency-pattern-recommender`, `playwright-skill`, `gitnexus/*` |
| 安全与合规 | 安全审查、威胁建模、依赖风险和应用层合规检查 | `ecc::security-review`, `ecc::security-scan`, `gstack-cso`, `architecture::abp-compliance-analyzer`, `frontend-compliance-analyzer`, `architecture::arch-review-abp`, `architecture::arch-review-doc`, `architecture::arch-review-vben` |
| 前端与体验交付 | 页面设计、视觉治理、Vue/Vben、CRUD、响应式和可访问性 | `amap-jsapi-skill`, `uniapp-multiplatform`, `frontend-design`, `frontend-design-guidance`, `pen-baseline-remediation`, `rd-harness-page-ui`, `open-pencil`, `frontend-compliance-analyzer`, `web-design-guidelines`, `ui-ux-pro-max`, `tailwindcss`, `vueuse-functions`, `antigravity-agent-cli`, `antigravity-frontend-review`, `stitch-design/*`, `antfu-ecosystem/*`, `vuejs-ai/*`, `vben/*`, `crud/*` |
| 运行态与发布 | worktree、交付编排、容器、部署、发布、健康检查和业务运行态验证 | `clean-branches-and-worktrees`, `common-stage-orchestrator`, `git-commit-pr-writer`, `ecc::deployment-patterns`, `ecc::docker-patterns`, `66cafe-openapi-v1-mock-transition`, `66cafe/*`, `gstack-ship`, `gstack-land-and-deploy`, `gstack-canary`, `gstack-health`, `gstack-qa` |
| 数据与集成 | 数据库迁移、分析存储、内容缓存、文档处理和结构化数据转换 | `ecc::database-migrations`, `ecc::postgres-patterns`, `ecc::clickhouse-io`, `ecc::content-hash-cache-pattern`, `ecc::nutrient-document-processing`, `ecc::regex-vs-llm-structured-text`, `ecc::videodb` |
| 语言与构建工具 | TypeScript、Python、C++、包管理、构建与前端工具链 | `ecc::coding-standards`, `ecc::cpp-coding-standards`, `ecc::cpp-testing`, `ecc::python-patterns`, `ecc::python-testing`, `tsdown`, `turborepo`, `antfu-ecosystem/*`, `vuejs-ai/*`, `antfu::pnpm`, `antfu::vite`, `antfu::vitest`, `antfu::vue` |
| 内容、沟通与研究 | 长文、内部沟通、投资材料、市场研究、演示文稿与文档处理 | `ecc::article-writing`, `ecc::content-engine`, `internal-comms`, `ecc::market-research`, `ecc::investor-materials`, `ecc::investor-outreach`, `pptx`, `slidev`, `ecc::frontend-slides`, `humanizer-zh`, `visa-doc-translate` |
| 供应链与生产运营 | 采购、库存、生产排程、物流异常、承运商、退货和质量处置 | `ecc::carrier-relationship-management`, `ecc::customs-trade-compliance`, `ecc::energy-procurement`, `ecc::inventory-demand-planning`, `ecc::logistics-exception-management`, `ecc::production-scheduling`, `ecc::quality-nonconformance`, `ecc::returns-reverse-logistics` |
| 求是分析与行动 | 调查事实、识别主要矛盾、制定阶段策略、实践验证和复盘 | `qiushi::*` |

---

## 外部来源与更新入口

### 官方后端技能（2026-11-13）

[#512](https://github.com/66cafe/66cafe_development/issues/512)：项目级导入 135 个技能，ABP 全部 15 个插件（80 个技能）与 .NET 的 dotnet/data/aspnetcore/blazor/test/test-migration/upgrade 7 个插件（55 个技能），包含 UI、升级与自动测试改造。保留原技能名、依赖资料、脚本与 MIT 许可；无同名冲突。

- [dotnet/skills 来源](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/dotnet-official/SOURCE.json)：revision `2877c712edc20643b72f64e2983b168e6661d607`。
- [abpframework/abp-skills 来源](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/abp-official/SOURCE.json)：revision `937482d1312d0e0043e2a8d93af56fb234e2075a`。
- 上游 README 指向未导入仓库材料的链接改为固定 revision 的 GitHub 链接；除 [dotnet 来源记录](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/dotnet-official/SOURCE.json) 列明的行尾空白规范化外，技能正文与脚本保留。受影响文件保持非空白内容一致，原始字节一致结论由本适配记录取代。插件 manifests/agents 为来源资料，未向宿主注册插件、LSP 或子代理；可调用性以当前宿主发现为准。
- 项目执行规则与版本门禁由 [Backend Rules](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/backend/index.md#%E5%AE%98%E6%96%B9%E6%8A%80%E8%83%BD%E6%8E%A5%E5%85%A5) 持有；完整实体在 CATALOG，按任务选用。升级沿 skill-govern/external-skill-updater，保留本地适配。


### Modern Web Guidance 安装（2026-11-12）

任务：[#511](https://github.com/66cafe/66cafe_development/issues/511)。官方安装器 npm `modern-web-guidance@1.0.0`，项目级 Codex 目标；入口 `modern-web-guidance/SKILL.md`，上游指令版本 `2026_11_09-5bcc021b`。来源 [GoogleChrome/modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance)，安装后观察到 main revision `4dd968349e54ca45a05dd5c818fb035c9054b022`（远端观察值，安装器锁记录见根 skills-lock.json）。上游非空白内容保留；指南的尾随空白与文件末尾空行规范化见 [来源适配记录](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/modern-web-guidance/SOURCE.json)，段落与示例缩进保留；本地执行适配集中于 [Frontend Standards](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/frontend-standards.md#modern-web-guidance)。技能安装不改变宿主当前会话加载清单，需新会话验证。软件 Apache-2.0，指南 CC-BY-4.0；许可证随技能保留。

### 66Cafe 开发知识与能力入口

项目入口：[66cafe-dev](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/66cafe-dev/SKILL.md)。wg-skills 固定 revision、八项选择性适配、152项处置清单与实际 LICENSE 见 [来源记录](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/66cafe-dev/references/wg-skills-adoption.md)。现有技能实体与历史身份保留；不导入上游平行请求、设计与部署体系，宿主发现单独验证。

### uniapp-multiplatform 项目技能（2026-11-09）

任务：[#475](https://github.com/66cafe/66cafe_development/issues/475)。项目自有渐进式导航：`.agents/skills/uniapp-multiplatform/`。按构建、模板、微信、其他平台和示例分主题加载，来源与固定 revision 见 `references/sources.md`。整合 DCloud/微信官方导航、微信 miniprogram-demo、用户指定本地 uniapp-mp-wx-template、社区 uniapp-dev-guide；未复制整库或自动安装外部技能。构建建议为独立 uni-app 工程先验证微信/H5，产品构建配置尚未实施；微信文档访问限制、宿主加载与真机验证分别记录。

### wechatpay-payment-integration 安装（2026-11-09）

任务：[#470](https://github.com/66cafe/66cafe_development/issues/470)。来源：[wechatpay-apiv3/wechatpay-skills](https://github.com/wechatpay-apiv3/wechatpay-skills/tree/d951d0d36f9cac04fc462faf6d1e223f1eb0b5a0)，GitHub revision `d951d0d36f9cac04fc462faf6d1e223f1eb0b5a0`，入口版本 `1.4`；项目路径 `.agents/skills/wechatpay-payment-integration/`，保留 MIT 许可证。
安装后按官方流程同步 CDN 技能包与知识库（4,029 篇）；实际 CDN ETag/更新时间见 `scripts/.wechatpay-resource-sync-state.json`，因此 GitHub revision 仅描述初始来源。Codex 兼容调整将上游顶层 `author/version/disable` 原值移入 `metadata`；正文和脚本保留官方内容。未来同步可能覆盖兼容调整，需重跑 quick_validate、同步清单并验证。静态安装与索引通过不代表宿主已加载或支付接口已验证；本次未配置凭据或调用支付接口。

### visual-answer 安装（2026-11-05）

任务：[#439](https://github.com/66cafe/66cafe_development/issues/439)。维护源：[cacayue/visual-answer](https://github.com/cacayue/visual-answer)，版本 `0.4.0`，部署源 commit `ad99c30`；项目安装 `.agents/skills/visual-answer/`；Codex 全局安装 `$CODEX_HOME/skills/visual-answer/`（默认 `~/.codex/skills/visual-answer/`），同版独立依赖已准备，全局常驻规则已切换。单一入口内收 HTML/Stack 资产及官方 Mermaid/Excalidraw 驱动，扩展依赖由 lockfile 固定，运行前提见该 Skill 的 `references/backends.md`。时序、状态机、ER、甘特和可编辑自由图已有本地导出与目视证据；最终 HTML、原生源及预览存入同一任务资料目录。四个上游与许可见 `references/sources.md`；跨宿主实际发现另验。

本版补齐静态 PostgreSQL DDL → 来源版本化快照 → 数据字典、Mermaid ER 与 HTML；不连接数据库。完整支持范围及精度拒绝策略见 `.agents/skills/visual-answer/references/database-documentation.md`；自动 Excalidraw ER 映射与增量同步保持后续范围。

### stack-diagram 安装（2026-11-04）

任务：[#437](https://github.com/66cafe/66cafe_development/issues/437)。来源：[caru-ini/stack-diagram](https://github.com/caru-ini/stack-diagram/tree/1ed53e3e9525364ae5d82e0430f2bb3f7ef4c838/skills/stack-diagram)，固定 revision `1ed53e3e9525364ae5d82e0430f2bb3f7ef4c838`。
历史项目安装已由 #439 的 `visual-answer` 内部 Stack 模式替代，执行资产与 MIT/OFL 保留于 `.agents/skills/visual-answer/runtime/stack/`。全局旧入口已按 #439 的追加授权移出 Skill 发现目录，迁移为 `visual-answer` 内部模式；完整恢复备份见 #439 全局安装记录。旧安装历史见 #437。

### unslop 安装（2026-11-04）

任务：[#435](https://github.com/66cafe/66cafe_development/issues/435)。来源：[heydamir/unslop](https://github.com/heydamir/unslop/tree/a6f121eee5f29c2f74976b75456feae8b66afb3a/skills/unslop)，固定 revision `a6f121eee5f29c2f74976b75456feae8b66afb3a`。
项目安装：`.agents/skills/unslop/`；Codex 全局安装：`$CODEX_HOME/skills/unslop/`（默认 `~/.codex/skills/unslop/`）。保留完整上游文件与 CC-BY-4.0 署名，无本地适配。安装及静态发现已校验；宿主实际加载待下一轮调用确认。以下 #384 矩阵保留原轮次范围。

本轮：[#384](https://github.com/66cafe/66cafe_development/issues/384)，2026-10-29。来源 revision 与实际检查见 `test-reports/skill-update/issue-384-20261029/`。固定来源的检查结果只对应本轮采集时刻。

| Skill / 集合 | 来源 | 本轮核实 revision / 版本 | 项目路径 |
| --- | --- | --- | --- |
| playwright-skill | testdino-hq/playwright-skill | `178d1cb537604279d7b54500c4823a6db42b9de6` | `.agents/skills/playwright-skill/` |
| gstack | garrytan/gstack | `c85dd0a79976589e6e84e3b76d12230ccaeef3ea` | `.agents/skills/gstack/` |
| ecc | affaan-m/everything-claude-code | `25278e7d7b6cf6e6a4e7a6c8e10f14ff22f0eb5b` | `.agents/skills/ecc/` |
| antfu-ecosystem | antfu/skills | `8886fe2d385d3644cbb47e46ae9cb1cf09307d3b` | `.agents/skills/antfu-ecosystem/` |
| vuejs-ai | vuejs-ai/skills | `198f0cd8f7f9c0a3d9b566ccc16de6677519ee78` | `.agents/skills/vuejs-ai/` |
| mattpocock | mattpocock/skills | `a496f5513d4a4cf889bc48e189e579f4b0bdf6aa` | `.agents/skills/mattpocock/` |
| darwin-skill | alchaincyf/darwin-skill | `8a8b66258e3c45d6ae4aea39719468c6428fcb0a` | `.agents/skills/darwin-skill/` |
| typesafe-ai | typesafe-ai/skills | `302eea662c54bca6730873fe245bec1d69ebc23d` | `.agents/skills/typesafe-ai/` |
| glab | gitlab-org/cli | `installed CLI 1.123.0` | `.agents/skills/glab/` |
| open-pencil | github.com/open-pencil/open-pencil | `e21a1ad338209774a4ae74b7386154eeaac9b703` | `.agents/skills/open-pencil/` |
| talk-normal | hexiecs/talk-normal | `d89cf329e775e640181427fae071652198264c7e` | `.agents/skills/talk-normal/` |
| qiushi-skill | HughYau/qiushi-skill | `5ace7173b2d71fa7848c56a29f74b39d611c6cb3` | `.agents/skills/qiushi-skill/` |
| stitch-design | google-labs-code/stitch-skills | `0337446dadde6f8c94210444e2aa9d546126480f` | `.agents/skills/stitch-design/` |
| awesome-codex-subagents roles | VoltAgent/awesome-codex-subagents | `16f880a2a0486f880da75d2baffcd68af4cc4811` | `.agents/skills/agent-tools/pi-agent-cli/roles/` |
| ub-mode | unclebob/ub-mode | `57a8bdd28e45ed41900ace0bafa2ff76dd9ed70f` | `.agents/skills/ub-mode/` |
| frontend-design-guidance | emilkowalski/skills | `a81dbca07f2217b7103e510c0f13f8d5b017afc9` | `.agents/skills/frontend-experience/frontend-design-guidance/` |
| gitnexus | npm gitnexus / abhigyanpatwari/GitNexus | `1.6.12` | `.agents/skills/gitnexus/` |
| aidlc-skills | qtalen/aidlc-skills | `467cfee1cb3312065df2937d2401e25e0cb07347` | `.agents/skills/aidlc/` |
| openspec-* | OpenSpec CLI | `retained 1.10.0` | `.agents/skills/openspec/` |
| humanizer-zh | Unknown | `Unknown` | `.agents/skills/humanizer-zh/` |
| amap-jsapi-skill | AMap-Web/amap-skills | `v1.1.0 / 600de7834ff0c05a3c4b77a1448cd5835205b041` | `.agents/skills/amap-jsapi-skill/` |
| external-skill-updater | repository-local adapter | `#384 / 2026-10-29` | `.agents/skills/external-skill-updater/` |
| test-audit | openclaw/openclaw + local synthesis | `retained c58d6181af08cbd56ad42466d03295145d94068b` | `.agents/skills/test-audit/` |

## 外部 Skill 更新执行矩阵

| Skill / 集合 | 结果 | 适配 / 缺口 |
| --- | --- | --- |
| playwright-skill | UPDATED 2.8.0 | 项目与 Claude 副本；未修改全局安装 |
| gstack | UPDATED 1.91.316.0 | 合并源码与生成源；保留 Codex/evidence/CDP；运行依赖仅在隔离目录验证 |
| ecc | UPDATED 47 / RETAINED 1 | 13 个 Codex 入口、34 个共享入口；保留 namespace 与已移除的 project-guidelines-example |
| antfu-ecosystem | UPDATED 6 | 同步发布的生成结果与 GENERATION.md；未自行重跑生成器 |
| vuejs-ai | UPDATED 3 | 仅同步已安装的三个 Skill；保留 namespace |
| mattpocock | UPDATED 5 / CHECKED 7 | 合入 5 个文件的适用变更；保留 Handbook/Decision/Project Adapter |
| darwin-skill | UPDATED | 合入运行时中立性假阳性修复 |
| typesafe-ai | UPDATED 0.6.2 | 保留本地执行器、配置边界；未读取配置或发起付费调用 |
| glab | UPDATED | 从官方 CLI 导出到隔离目录后同步项目副本 |
| pen-design | UPDATED | 更新适配器 pin；interactive --help 验证通过；保留 route_guard |
| talk-normal | LOCAL_ONLY | 上游仍为 0.6.2；本地修订升到 2026-11-12-compact（禁奉承与填充），已重装根 AGENTS 块 |
| qiushi-skill | CHECKED_UNCHANGED | 11 个 skills 相对旧 pin 无上游差异 |
| stitch-design | CHECKED_UNCHANGED | HEAD 与原固定 revision 相同；保留本地适配 |
| awesome-codex-subagents roles | CHECKED_UNCHANGED | context-manager.toml 字节无差异 |
| ub-mode | CHECKED_UNCHANGED | 上游固定revision不变；保留工具适配，本地产物生成前检查与忽略运行根沿#466 |
| frontend-design-guidance | CHECKED_UNCHANGED | 五类已选来源文件无变化；未新增上游 Skill |
| gitnexus | CHECKED_UNCHANGED | 本机与 npm 发布版本相同；保留 CLI-only 项目适配；未重建索引 |
| aidlc-skills | READY_WITH_DIFF_REVIEW | 保留 b975d22；新 mandatory engine 的路径、状态与批准语义需独立集成 |
| openspec-* | BLOCKED_FOR_GENERATION_PARAMS | 缺 version/profile/delivery/workflows 更新参数；保留历史用途适配 |
| humanizer-zh | BLOCKED_SOURCE_UNKNOWN | 缺少已确认来源，禁止猜测替换 |
| external-skill-updater | UPDATED | 修正 Windows 路径、索引更新误作升级、全局范围与依赖/fixture 枚举 |
| test-audit | RETAINED_LOCAL_ADAPTER | UPSTREAM.md 要求固定来源的专项审阅；本轮未自动刷新本地方法论 |

## 当前更新条件满足度

- 项目 Skill 源码已同步并刷新发现清单。GStack 在隔离的 Bun 1.4.4 与新 lock 依赖下验证；共享 Bun、旧 node_modules、正在运行的浏览器和已安装二进制保持原状。
- 新 GStack 源码要求 Bun >=1.4.2；当前共享 Bun 为 1.4.0。构建/切换运行时前须检查服务归属，当前源码验证不能代替共享运行时升级。
- AIDLC 保留当前 Core pin；新 mandatory engine 与 Initiative 路径及批准流的集成待完成。
- OpenSpec 生成参数、humanizer-zh 来源仍缺失。test-audit 保留固定来源与本地方法论，未自动同步。
- 全局 Skill 与宿主配置未更新。Pi 的全局 playwright-skill 排除项保留。

## 当前项目 Skill Ref 矩阵

由磁盘枚举生成，排除依赖、GStack 测试 fixture 与隐藏宿主分发目录。Available skills 决定实际可调用集合。reference 与 non-callable Core 不作为 Skill；旧业务流程入口保留转介，不重建 gstack-* 扁平副本。

| 调用名 | 项目 ref / 真实路径 |
| --- | --- |
| `66cafe-local-image-cleanup` | `.agents/skills/66cafe/66cafe-local-image-cleanup/SKILL.md` |
| `66cafe-local-swarm-release` | `.agents/skills/66cafe/66cafe-local-swarm-release/SKILL.md` |
| `66cafe-runtime-startup` | `.agents/skills/66cafe/66cafe-runtime-startup/SKILL.md` |
| `66cafe-dev` | `.agents/skills/66cafe-dev/SKILL.md` |
| `66cafe-test-context-prepare` | `.agents/skills/66cafe/66cafe-test-context-prepare/SKILL.md` |
| `antigravity-agent-cli` | `.agents/skills/agent-tools/antigravity-agent-cli/SKILL.md` |
| `antigravity-frontend-review` | `.agents/skills/agent-tools/antigravity-frontend-review/SKILL.md` |
| `codebuddy-agent-cli` | `.agents/skills/agent-tools/codebuddy-agent-cli/SKILL.md` |
| `development-handoff` | `.agents/skills/agent-tools/development-handoff/SKILL.md` |
| `gh` | `.agents/skills/agent-tools/gh/SKILL.md` |
| `gh-skill` | `.agents/skills/agent-tools/gh-skill/SKILL.md` |
| `pi-agent-cli` | `.agents/skills/agent-tools/pi-agent-cli/SKILL.md` |
| `prompt-master` | `.agents/skills/agent-tools/prompt-master/SKILL.md` |
| `aidlc-codex-host-adapter` | `.agents/skills/aidlc/codex-host-adapter/SKILL.md` |
| `amap-jsapi-skill` | `.agents/skills/amap-jsapi-skill/SKILL.md` |
| `antfu::antfu` | `.agents/skills/antfu-ecosystem/antfu/SKILL.md` |
| `antfu::pinia` | `.agents/skills/antfu-ecosystem/pinia/SKILL.md` |
| `antfu::pnpm` | `.agents/skills/antfu-ecosystem/pnpm/SKILL.md` |
| `antfu::vite` | `.agents/skills/antfu-ecosystem/vite/SKILL.md` |
| `antfu::vitest` | `.agents/skills/antfu-ecosystem/vitest/SKILL.md` |
| `antfu::vue` | `.agents/skills/antfu-ecosystem/vue/SKILL.md` |
| `architecture::abp-compliance-analyzer` | `.agents/skills/architecture/abp-compliance-analyzer/SKILL.md` |
| `architecture::aggregate-design-assistant` | `.agents/skills/architecture/aggregate-design-assistant/SKILL.md` |
| `architecture::arch-generate-architecture-doc` | `.agents/skills/architecture/arch-generate-architecture-doc/SKILL.md` |
| `architecture::arch-intake-plan` | `.agents/skills/architecture/arch-intake-plan/SKILL.md` |
| `architecture::arch-pr-slicing` | `.agents/skills/architecture/arch-pr-slicing/SKILL.md` |
| `architecture::arch-review-abp` | `.agents/skills/architecture/arch-review-abp/SKILL.md` |
| `architecture::arch-review-doc` | `.agents/skills/architecture/arch-review-doc/SKILL.md` |
| `architecture::arch-review-vben` | `.agents/skills/architecture/arch-review-vben/SKILL.md` |
| `architecture::ddd-context-mapper` | `.agents/skills/architecture/ddd-context-mapper/SKILL.md` |
| `architecture::implicit-concept-extractor` | `.agents/skills/architecture/implicit-concept-extractor/SKILL.md` |
| `architecture::improve-codebase-architecture` | `.agents/skills/architecture/improve-codebase-architecture/SKILL.md` |
| `architecture::legacy-system-migration-planner` | `.agents/skills/architecture/legacy-system-migration-planner/SKILL.md` |
| `architecture::safe-refactoring-executor` | `.agents/skills/architecture/safe-refactoring-executor/SKILL.md` |
| `architecture::value-object-entity-converter` | `.agents/skills/architecture/value-object-entity-converter/SKILL.md` |
| `tsdown` | `.agents/skills/build-tooling/tsdown/SKILL.md` |
| `turborepo` | `.agents/skills/build-tooling/turborepo/SKILL.md` |
| `coffee-abp-shared-module-migration` | `.agents/skills/coffee-abp/coffee-abp-shared-module-migration/SKILL.md` |
| `coffee.abp.harden_ddd_module` | `.agents/skills/coffee-abp/coffee.abp.harden_ddd_module/SKILL.md` |
| `coffee.abp.inspect_ddd_module` | `.agents/skills/coffee-abp/coffee.abp.inspect_ddd_module/SKILL.md` |
| `coffee.abp.new_ddd_module` | `.agents/skills/coffee-abp/coffee.abp.new_ddd_module/SKILL.md` |
| `coffee.abp.verify_ddd_module` | `.agents/skills/coffee-abp/coffee.abp.verify_ddd_module/SKILL.md` |
| `coffee.abp.verify_startup_baseline` | `.agents/skills/coffee-abp/coffee.abp.verify_startup_baseline/SKILL.md` |
| `internal-comms` | `.agents/skills/content-communication/internal-comms/SKILL.md` |
| `pptx` | `.agents/skills/content-communication/pptx/SKILL.md` |
| `slidev` | `.agents/skills/content-communication/slidev/SKILL.md` |
| `visa-doc-translate` | `.agents/skills/content-communication/visa-doc-translate/SKILL.md` |
| `crud-archetype-selector` | `.agents/skills/crud/crud-archetype-selector/SKILL.md` |
| `crud-category-scaffold` | `.agents/skills/crud/crud-category-scaffold/SKILL.md` |
| `crud-dual-template-governor` | `.agents/skills/crud/crud-dual-template-governor/SKILL.md` |
| `crud-page-remediation` | `.agents/skills/crud/crud-page-remediation/SKILL.md` |
| `crud-tenant-scaffold` | `.agents/skills/crud/crud-tenant-scaffold/SKILL.md` |
| `darwin-skill` | `.agents/skills/darwin-skill/SKILL.md` |
| `66cafe-openapi-v1-mock-transition` | `.agents/skills/delivery-operations/66cafe-openapi-v1-mock-transition/SKILL.md` |
| `clean-branches-and-worktrees` | `.agents/skills/delivery-operations/clean-branches-and-worktrees/SKILL.md` |
| `common-stage-orchestrator` | `.agents/skills/delivery-operations/common-stage-orchestrator/SKILL.md` |
| `git-commit-pr-writer` | `.agents/skills/delivery-operations/git-commit-pr-writer/SKILL.md` |
| `opsx-strict-worktree-e2e` | `.agents/skills/delivery-operations/opsx-strict-worktree-e2e/SKILL.md` |
| `ecc::agent-harness-construction` | `.agents/skills/ecc/agent-harness-construction/SKILL.md` |
| `ecc::agentic-engineering` | `.agents/skills/ecc/agentic-engineering/SKILL.md` |
| `ecc::ai-first-engineering` | `.agents/skills/ecc/ai-first-engineering/SKILL.md` |
| `ecc::api-design` | `.agents/skills/ecc/api-design/SKILL.md` |
| `ecc::article-writing` | `.agents/skills/ecc/article-writing/SKILL.md` |
| `ecc::backend-patterns` | `.agents/skills/ecc/backend-patterns/SKILL.md` |
| `ecc::blueprint` | `.agents/skills/ecc/blueprint/SKILL.md` |
| `ecc::carrier-relationship-management` | `.agents/skills/ecc/carrier-relationship-management/SKILL.md` |
| `ecc::clickhouse-io` | `.agents/skills/ecc/clickhouse-io/SKILL.md` |
| `ecc::coding-standards` | `.agents/skills/ecc/coding-standards/SKILL.md` |
| `ecc::configure-ecc` | `.agents/skills/ecc/configure-ecc/SKILL.md` |
| `ecc::content-engine` | `.agents/skills/ecc/content-engine/SKILL.md` |
| `ecc::content-hash-cache-pattern` | `.agents/skills/ecc/content-hash-cache-pattern/SKILL.md` |
| `ecc::continuous-agent-loop` | `.agents/skills/ecc/continuous-agent-loop/SKILL.md` |
| `ecc::continuous-learning-v2` | `.agents/skills/ecc/continuous-learning-v2/SKILL.md` |
| `ecc::cost-aware-llm-pipeline` | `.agents/skills/ecc/cost-aware-llm-pipeline/SKILL.md` |
| `ecc::cpp-coding-standards` | `.agents/skills/ecc/cpp-coding-standards/SKILL.md` |
| `ecc::cpp-testing` | `.agents/skills/ecc/cpp-testing/SKILL.md` |
| `ecc::customs-trade-compliance` | `.agents/skills/ecc/customs-trade-compliance/SKILL.md` |
| `ecc::database-migrations` | `.agents/skills/ecc/database-migrations/SKILL.md` |
| `ecc::deployment-patterns` | `.agents/skills/ecc/deployment-patterns/SKILL.md` |
| `ecc::docker-patterns` | `.agents/skills/ecc/docker-patterns/SKILL.md` |
| `ecc::energy-procurement` | `.agents/skills/ecc/energy-procurement/SKILL.md` |
| `ecc::enterprise-agent-ops` | `.agents/skills/ecc/enterprise-agent-ops/SKILL.md` |
| `ecc::eval-harness` | `.agents/skills/ecc/eval-harness/SKILL.md` |
| `ecc::frontend-patterns` | `.agents/skills/ecc/frontend-patterns/SKILL.md` |
| `ecc::frontend-slides` | `.agents/skills/ecc/frontend-slides/SKILL.md` |
| `ecc::inventory-demand-planning` | `.agents/skills/ecc/inventory-demand-planning/SKILL.md` |
| `ecc::investor-materials` | `.agents/skills/ecc/investor-materials/SKILL.md` |
| `ecc::investor-outreach` | `.agents/skills/ecc/investor-outreach/SKILL.md` |
| `ecc::iterative-retrieval` | `.agents/skills/ecc/iterative-retrieval/SKILL.md` |
| `ecc::logistics-exception-management` | `.agents/skills/ecc/logistics-exception-management/SKILL.md` |
| `ecc::market-research` | `.agents/skills/ecc/market-research/SKILL.md` |
| `ecc::nanoclaw-repl` | `.agents/skills/ecc/nanoclaw-repl/SKILL.md` |
| `ecc::nutrient-document-processing` | `.agents/skills/ecc/nutrient-document-processing/SKILL.md` |
| `ecc::postgres-patterns` | `.agents/skills/ecc/postgres-patterns/SKILL.md` |
| `ecc::production-scheduling` | `.agents/skills/ecc/production-scheduling/SKILL.md` |
| `ecc::project-guidelines-example` | `.agents/skills/ecc/project-guidelines-example/SKILL.md` |
| `ecc::python-patterns` | `.agents/skills/ecc/python-patterns/SKILL.md` |
| `ecc::python-testing` | `.agents/skills/ecc/python-testing/SKILL.md` |
| `ecc::quality-nonconformance` | `.agents/skills/ecc/quality-nonconformance/SKILL.md` |
| `ecc::ralphinho-rfc-pipeline` | `.agents/skills/ecc/ralphinho-rfc-pipeline/SKILL.md` |
| `ecc::regex-vs-llm-structured-text` | `.agents/skills/ecc/regex-vs-llm-structured-text/SKILL.md` |
| `ecc::returns-reverse-logistics` | `.agents/skills/ecc/returns-reverse-logistics/SKILL.md` |
| `ecc::security-review` | `.agents/skills/ecc/security-review/SKILL.md` |
| `ecc::security-scan` | `.agents/skills/ecc/security-scan/SKILL.md` |
| `ecc::strategic-compact` | `.agents/skills/ecc/strategic-compact/SKILL.md` |
| `ecc::videodb` | `.agents/skills/ecc/videodb/SKILL.md` |
| `external-skill-updater` | `.agents/skills/external-skill-updater/SKILL.md` |
| `frontend-compliance-analyzer` | `.agents/skills/frontend-experience/frontend-compliance-analyzer/SKILL.md` |
| `frontend-design` | `.agents/skills/frontend-experience/frontend-design/SKILL.md` |
| `frontend-design-guidance` | `.agents/skills/frontend-experience/frontend-design-guidance/SKILL.md` |
| `pen-baseline-remediation` | `.agents/skills/frontend-experience/pen-baseline-remediation/SKILL.md` |
| `tailwindcss` | `.agents/skills/frontend-experience/tailwindcss/SKILL.md` |
| `ui-ux-pro-max` | `.agents/skills/frontend-experience/ui-ux-pro-max/SKILL.md` |
| `vueuse-functions` | `.agents/skills/frontend-experience/vueuse-functions/SKILL.md` |
| `web-design-guidelines` | `.agents/skills/frontend-experience/web-design-guidelines/SKILL.md` |
| `github-issue-first-delivery` | `.agents/skills/github-issue-first-delivery/SKILL.md` |
| `gitnexus-cli` | `.agents/skills/gitnexus/gitnexus-cli/SKILL.md` |
| `gitnexus-debugging` | `.agents/skills/gitnexus/gitnexus-debugging/SKILL.md` |
| `gitnexus-exploring` | `.agents/skills/gitnexus/gitnexus-exploring/SKILL.md` |
| `gitnexus-guide` | `.agents/skills/gitnexus/gitnexus-guide/SKILL.md` |
| `gitnexus-impact-analysis` | `.agents/skills/gitnexus/gitnexus-impact-analysis/SKILL.md` |
| `gitnexus-refactoring` | `.agents/skills/gitnexus/gitnexus-refactoring/SKILL.md` |
| `glab` | `.agents/skills/glab/SKILL.md` |
| `gstack` | `.agents/skills/gstack/SKILL.md` |
| `gstack-autoplan` | `.agents/skills/gstack/autoplan/SKILL.md` |
| `gstack-benchmark` | `.agents/skills/gstack/benchmark/SKILL.md` |
| `gstack-benchmark-models` | `.agents/skills/gstack/benchmark-models/SKILL.md` |
| `gstack-browse` | `.agents/skills/gstack/browse/SKILL.md` |
| `hackernews-frontpage` | `.agents/skills/gstack/browser-skills/hackernews-frontpage/SKILL.md` |
| `gstack-canary` | `.agents/skills/gstack/canary/SKILL.md` |
| `gstack-captain` | `.agents/skills/gstack/captain/SKILL.md` |
| `gstack` | `.agents/skills/gstack/capy/skill/gstack/SKILL.md` |
| `gstack-careful` | `.agents/skills/gstack/careful/SKILL.md` |
| `gstack-codex` | `.agents/skills/gstack/codex/SKILL.md` |
| `gstack-context-restore` | `.agents/skills/gstack/context-restore/SKILL.md` |
| `gstack-context-save` | `.agents/skills/gstack/context-save/SKILL.md` |
| `gstack-cso` | `.agents/skills/gstack/cso/SKILL.md` |
| `gstack-design-consultation` | `.agents/skills/gstack/design-consultation/SKILL.md` |
| `gstack-design-html` | `.agents/skills/gstack/design-html/SKILL.md` |
| `gstack-design-motion` | `.agents/skills/gstack/design-motion/SKILL.md` |
| `gstack-design-review` | `.agents/skills/gstack/design-review/SKILL.md` |
| `gstack-design-shotgun` | `.agents/skills/gstack/design-shotgun/SKILL.md` |
| `gstack-deslop-shared-libs` | `.agents/skills/gstack/deslop-shared-libs/SKILL.md` |
| `gstack-devex-review` | `.agents/skills/gstack/devex-review/SKILL.md` |
| `gstack-diagram` | `.agents/skills/gstack/diagram/SKILL.md` |
| `gstack-document-generate` | `.agents/skills/gstack/document-generate/SKILL.md` |
| `gstack-document-release` | `.agents/skills/gstack/document-release/SKILL.md` |
| `gstack-eval-plan` | `.agents/skills/gstack/eval-plan/SKILL.md` |
| `gstack-freeze` | `.agents/skills/gstack/freeze/SKILL.md` |
| `gstack-upgrade` | `.agents/skills/gstack/gstack-upgrade/SKILL.md` |
| `gstack-guard` | `.agents/skills/gstack/guard/SKILL.md` |
| `gstack-health` | `.agents/skills/gstack/health/SKILL.md` |
| `gstack-investigate` | `.agents/skills/gstack/investigate/SKILL.md` |
| `gstack-ios-clean` | `.agents/skills/gstack/ios-clean/SKILL.md` |
| `gstack-ios-design-review` | `.agents/skills/gstack/ios-design-review/SKILL.md` |
| `gstack-ios-fix` | `.agents/skills/gstack/ios-fix/SKILL.md` |
| `gstack-ios-qa` | `.agents/skills/gstack/ios-qa/SKILL.md` |
| `gstack-ios-sync` | `.agents/skills/gstack/ios-sync/SKILL.md` |
| `gstack-land-and-deploy` | `.agents/skills/gstack/land-and-deploy/SKILL.md` |
| `gstack-landing-report` | `.agents/skills/gstack/landing-report/SKILL.md` |
| `gstack-learn` | `.agents/skills/gstack/learn/SKILL.md` |
| `gstack-make-pdf` | `.agents/skills/gstack/make-pdf/SKILL.md` |
| `gstack-modernize` | `.agents/skills/gstack/modernize/SKILL.md` |
| `gstack-office-hours` | `.agents/skills/gstack/office-hours/SKILL.md` |
| `gstack-open-gstack-browser` | `.agents/skills/gstack/open-gstack-browser/SKILL.md` |
| `gstack-openclaw-ceo-review` | `.agents/skills/gstack/openclaw/skills/gstack-openclaw-ceo-review/SKILL.md` |
| `gstack-openclaw-investigate` | `.agents/skills/gstack/openclaw/skills/gstack-openclaw-investigate/SKILL.md` |
| `gstack-openclaw-office-hours` | `.agents/skills/gstack/openclaw/skills/gstack-openclaw-office-hours/SKILL.md` |
| `gstack-openclaw-retro` | `.agents/skills/gstack/openclaw/skills/gstack-openclaw-retro/SKILL.md` |
| `gstack-pair-agent` | `.agents/skills/gstack/pair-agent/SKILL.md` |
| `gstack-plan-ceo-review` | `.agents/skills/gstack/plan-ceo-review/SKILL.md` |
| `gstack-plan-design-review` | `.agents/skills/gstack/plan-design-review/SKILL.md` |
| `gstack-plan-devex-review` | `.agents/skills/gstack/plan-devex-review/SKILL.md` |
| `gstack-plan-eng-review` | `.agents/skills/gstack/plan-eng-review/SKILL.md` |
| `gstack-plan-tune` | `.agents/skills/gstack/plan-tune/SKILL.md` |
| `gstack-qa` | `.agents/skills/gstack/qa/SKILL.md` |
| `gstack-qa-only` | `.agents/skills/gstack/qa-only/SKILL.md` |
| `gstack-retro` | `.agents/skills/gstack/retro/SKILL.md` |
| `gstack-review` | `.agents/skills/gstack/review/SKILL.md` |
| `gstack-scrape` | `.agents/skills/gstack/scrape/SKILL.md` |
| `gstack-setup-browser-cookies` | `.agents/skills/gstack/setup-browser-cookies/SKILL.md` |
| `gstack-setup-deploy` | `.agents/skills/gstack/setup-deploy/SKILL.md` |
| `gstack-setup-gbrain` | `.agents/skills/gstack/setup-gbrain/SKILL.md` |
| `gstack-ship` | `.agents/skills/gstack/ship/SKILL.md` |
| `gstack-skillify` | `.agents/skills/gstack/skillify/SKILL.md` |
| `gstack-spec` | `.agents/skills/gstack/spec/SKILL.md` |
| `gstack-sync-gbrain` | `.agents/skills/gstack/sync-gbrain/SKILL.md` |
| `gstack-test-audit` | `.agents/skills/gstack/test-audit/SKILL.md` |
| `gstack-ubicloud` | `.agents/skills/gstack/ubicloud/SKILL.md` |
| `gstack-unfreeze` | `.agents/skills/gstack/unfreeze/SKILL.md` |
| `gstack-write-skill` | `.agents/skills/gstack/write-skill/SKILL.md` |
| `humanizer-zh` | `.agents/skills/humanizer-zh/SKILL.md` |
| `local-skill-check` | `.agents/skills/local-skill-check/SKILL.md` |
| `local-skills-manifest` | `.agents/skills/local-skills-manifest/SKILL.md` |
| `mattpocock::code-review` | `.agents/skills/mattpocock/code-review/SKILL.md` |
| `mattpocock::codebase-design` | `.agents/skills/mattpocock/codebase-design/SKILL.md` |
| `mattpocock::diagnosing-bugs` | `.agents/skills/mattpocock/diagnosing-bugs/SKILL.md` |
| `mattpocock::domain-modeling` | `.agents/skills/mattpocock/domain-modeling/SKILL.md` |
| `mattpocock::grill-with-docs` | `.agents/skills/mattpocock/grill-with-docs/SKILL.md` |
| `mattpocock::grilling` | `.agents/skills/mattpocock/grilling/SKILL.md` |
| `mattpocock::tdd` | `.agents/skills/mattpocock/tdd/SKILL.md` |
| `openspec-apply-change` | `.agents/skills/openspec/openspec-apply-change/SKILL.md` |
| `openspec-archive-change` | `.agents/skills/openspec/openspec-archive-change/SKILL.md` |
| `openspec-bulk-archive-change` | `.agents/skills/openspec/openspec-bulk-archive-change/SKILL.md` |
| `openspec-continue-change` | `.agents/skills/openspec/openspec-continue-change/SKILL.md` |
| `openspec-explore` | `.agents/skills/openspec/openspec-explore/SKILL.md` |
| `openspec-ff-change` | `.agents/skills/openspec/openspec-ff-change/SKILL.md` |
| `openspec-new-change` | `.agents/skills/openspec/openspec-new-change/SKILL.md` |
| `openspec-onboard` | `.agents/skills/openspec/openspec-onboard/SKILL.md` |
| `openspec-propose` | `.agents/skills/openspec/openspec-propose/SKILL.md` |
| `openspec-sync-specs` | `.agents/skills/openspec/openspec-sync-specs/SKILL.md` |
| `openspec-verify-change` | `.agents/skills/openspec/openspec-verify-change/SKILL.md` |
| `open-pencil` | `.agents/skills/open-pencil/SKILL.md` |
| `pen-design` | `.agents/skills/pen-design/SKILL.md` |
| `epic-decomposer` | `.agents/skills/planning-workflows/epic-decomposer/SKILL.md` |
| `epic-decomposer-wrapper` | `.agents/skills/planning-workflows/epic-decomposer-wrapper/SKILL.md` |
| `playwright-skill` | `.agents/skills/playwright-skill/SKILL.md` |
| `playwright-ci` | `.agents/skills/playwright-skill/ci/SKILL.md` |
| `playwright-core` | `.agents/skills/playwright-skill/core/SKILL.md` |
| `playwright-frontend` | `.agents/skills/playwright-skill/frontend/SKILL.md` |
| `playwright-migration` | `.agents/skills/playwright-skill/migration/SKILL.md` |
| `playwright-cli` | `.agents/skills/playwright-skill/playwright-cli/SKILL.md` |
| `playwright-pom` | `.agents/skills/playwright-skill/pom/SKILL.md` |
| `playwright-qa` | `.agents/skills/playwright-skill/qa/SKILL.md` |
| `pua` | `.agents/skills/pua/SKILL.md` |
| `qiushi::arming-thought` | `.agents/skills/qiushi-skill/arming-thought/SKILL.md` |
| `qiushi::concentrate-forces` | `.agents/skills/qiushi-skill/concentrate-forces/SKILL.md` |
| `qiushi::contradiction-analysis` | `.agents/skills/qiushi-skill/contradiction-analysis/SKILL.md` |
| `qiushi::criticism-self-criticism` | `.agents/skills/qiushi-skill/criticism-self-criticism/SKILL.md` |
| `qiushi::investigation-first` | `.agents/skills/qiushi-skill/investigation-first/SKILL.md` |
| `qiushi::mass-line` | `.agents/skills/qiushi-skill/mass-line/SKILL.md` |
| `qiushi::overall-planning` | `.agents/skills/qiushi-skill/overall-planning/SKILL.md` |
| `qiushi::practice-cognition` | `.agents/skills/qiushi-skill/practice-cognition/SKILL.md` |
| `qiushi::protracted-strategy` | `.agents/skills/qiushi-skill/protracted-strategy/SKILL.md` |
| `qiushi::spark-prairie-fire` | `.agents/skills/qiushi-skill/spark-prairie-fire/SKILL.md` |
| `qiushi::workflows` | `.agents/skills/qiushi-skill/workflows/SKILL.md` |
| `async-concurrency-pattern-recommender` | `.agents/skills/quality-assurance/async-concurrency-pattern-recommender/SKILL.md` |
| `business-flow-test` | `.agents/skills/quality-assurance/business-flow-test/SKILL.md` |
| `capacity-planning-load-test-generator` | `.agents/skills/quality-assurance/capacity-planning-load-test-generator/SKILL.md` |
| `code-smell-detector` | `.agents/skills/quality-assurance/code-smell-detector/SKILL.md` |
| `e2e-worktree-playwright` | `.agents/skills/quality-assurance/e2e-worktree-playwright/SKILL.md` |
| `performance-aware-coding-assistant` | `.agents/skills/quality-assurance/performance-aware-coding-assistant/SKILL.md` |
| `performance-regression-detector` | `.agents/skills/quality-assurance/performance-regression-detector/SKILL.md` |
| `plankton-code-quality` | `.agents/skills/quality-assurance/plankton-code-quality/SKILL.md` |
| `production-diagnostics-assistant` | `.agents/skills/quality-assurance/production-diagnostics-assistant/SKILL.md` |
| `test-list-card-repair` | `.agents/skills/quality-assurance/test-list-card-repair/SKILL.md` |
| `unit-test-auto-generator` | `.agents/skills/quality-assurance/unit-test-auto-generator/SKILL.md` |
| `rd-harness-auto` | `.agents/skills/rd-harness-auto/SKILL.md` |
| `rd-harness-accept-change` | `.agents/skills/rd-harness-auto/accept-change/SKILL.md` |
| `business-flow-test` | `.agents/skills/rd-harness-auto/business-flow-test/SKILL.md` |
| `rd-harness-contract` | `.agents/skills/rd-harness-auto/contract/SKILL.md` |
| `rd-harness-develop-change` | `.agents/skills/rd-harness-auto/develop-change/SKILL.md` |
| `rd-harness-main-flow` | `.agents/skills/rd-harness-auto/main-flow/SKILL.md` |
| `rd-harness-page-ui` | `.agents/skills/rd-harness-auto/page-ui/SKILL.md` |
| `rd-harness-plan-change` | `.agents/skills/rd-harness-auto/plan-change/SKILL.md` |
| `rd-harness-pm` | `.agents/skills/rd-harness-auto/pm/SKILL.md` |
| `rd-harness-release-change` | `.agents/skills/rd-harness-auto/release-change/SKILL.md` |
| `rd-harness-review-change` | `.agents/skills/rd-harness-auto/review-change/SKILL.md` |
| `rd-harness-ui` | `.agents/skills/rd-harness-auto/ui/SKILL.md` |
| `safe-file-write` | `.agents/skills/safe-file-write/SKILL.md` |
| `skill-creator` | `.agents/skills/skill-creator/SKILL.md` |
| `skills-index-updater` | `.agents/skills/skills-index-updater/SKILL.md` |
| `source-command-claw` | `.agents/skills/source-command/source-command-claw/SKILL.md` |
| `source-command-evolve` | `.agents/skills/source-command/source-command-evolve/SKILL.md` |
| `source-command-gradle-build` | `.agents/skills/source-command/source-command-gradle-build/SKILL.md` |
| `source-command-instinct-export` | `.agents/skills/source-command/source-command-instinct-export/SKILL.md` |
| `source-command-instinct-import` | `.agents/skills/source-command/source-command-instinct-import/SKILL.md` |
| `source-command-learn-eval` | `.agents/skills/source-command/source-command-learn-eval/SKILL.md` |
| `source-command-opsx-apply` | `.agents/skills/source-command/source-command-opsx-apply/SKILL.md` |
| `source-command-opsx-archive` | `.agents/skills/source-command/source-command-opsx-archive/SKILL.md` |
| `source-command-opsx-bulk-archive` | `.agents/skills/source-command/source-command-opsx-bulk-archive/SKILL.md` |
| `source-command-opsx-continue` | `.agents/skills/source-command/source-command-opsx-continue/SKILL.md` |
| `source-command-opsx-explore` | `.agents/skills/source-command/source-command-opsx-explore/SKILL.md` |
| `source-command-opsx-ff` | `.agents/skills/source-command/source-command-opsx-ff/SKILL.md` |
| `source-command-opsx-new` | `.agents/skills/source-command/source-command-opsx-new/SKILL.md` |
| `source-command-opsx-onboard` | `.agents/skills/source-command/source-command-opsx-onboard/SKILL.md` |
| `source-command-opsx-propose` | `.agents/skills/source-command/source-command-opsx-propose/SKILL.md` |
| `source-command-opsx-sync` | `.agents/skills/source-command/source-command-opsx-sync/SKILL.md` |
| `source-command-opsx-verify` | `.agents/skills/source-command/source-command-opsx-verify/SKILL.md` |
| `source-command-plan` | `.agents/skills/source-command/source-command-plan/SKILL.md` |
| `source-command-projects` | `.agents/skills/source-command/source-command-projects/SKILL.md` |
| `source-command-promote` | `.agents/skills/source-command/source-command-promote/SKILL.md` |
| `source-command-python-review` | `.agents/skills/source-command/source-command-python-review/SKILL.md` |
| `source-command-resume-session` | `.agents/skills/source-command/source-command-resume-session/SKILL.md` |
| `source-command-save-session` | `.agents/skills/source-command/source-command-save-session/SKILL.md` |
| `source-command-setup-pm` | `.agents/skills/source-command/source-command-setup-pm/SKILL.md` |
| `source-command-skill-govern` | `.agents/skills/source-command/source-command-skill-govern/SKILL.md` |
| `source-command-test-coverage` | `.agents/skills/source-command/source-command-test-coverage/SKILL.md` |
| `source-command-verify` | `.agents/skills/source-command/source-command-verify/SKILL.md` |
| `c1-invariants-extractor` | `.agents/skills/spec-governance/c1-invariants-extractor/SKILL.md` |
| `c2-constraints-extractor` | `.agents/skills/spec-governance/c2-constraints-extractor/SKILL.md` |
| `c3-gatekeeper-rules-compiler` | `.agents/skills/spec-governance/c3-gatekeeper-rules-compiler/SKILL.md` |
| `dod-verify` | `.agents/skills/spec-governance/dod-verify/SKILL.md` |
| `review-goal-progress` | `.agents/skills/spec-governance/review-goal-progress/SKILL.md` |
| `software-practice-critic` | `.agents/skills/spec-governance/software-practice-critic/SKILL.md` |
| `t1-truth-index-builder` | `.agents/skills/spec-governance/t1-truth-index-builder/SKILL.md` |
| `v2-violation-detector` | `.agents/skills/spec-governance/v2-violation-detector/SKILL.md` |
| `visual-answer` | `.agents/skills/visual-answer/SKILL.md` |
| `stitch::code-to-design` | `.agents/skills/stitch-design/code-to-design/SKILL.md` |
| `stitch::extract-design-md` | `.agents/skills/stitch-design/extract-design-md/SKILL.md` |
| `stitch::extract-static-html` | `.agents/skills/stitch-design/extract-static-html/SKILL.md` |
| `stitch::generate-design` | `.agents/skills/stitch-design/generate-design/SKILL.md` |
| `stitch::manage-design-system` | `.agents/skills/stitch-design/manage-design-system/SKILL.md` |
| `stitch::upload-to-stitch` | `.agents/skills/stitch-design/upload-to-stitch/SKILL.md` |
| `talk-normal` | `.agents/skills/talk-normal/SKILL.md` |
| `test-audit` | `.agents/skills/test-audit/SKILL.md` |
| `typesafe-ai` | `.agents/skills/typesafe-ai/SKILL.md` |
| `ub-mode` | `.agents/skills/ub-mode/SKILL.md` |
| `uniapp-multiplatform` | `.agents/skills/uniapp-multiplatform/SKILL.md` |
| `unslop` | `.agents/skills/unslop/SKILL.md` |
| `vben-brand-66cafe` | `.agents/skills/vben/vben-brand-66cafe/SKILL.md` |
| `vben-design-system-rules` | `.agents/skills/vben/vben-design-system-rules/SKILL.md` |
| `vben-ds-governance` | `.agents/skills/vben/vben-ds-governance/SKILL.md` |
| `vben-migration-playbook` | `.agents/skills/vben/vben-migration-playbook/SKILL.md` |
| `vben-mvs-components` | `.agents/skills/vben/vben-mvs-components/SKILL.md` |
| `vben-project-context` | `.agents/skills/vben/vben-project-context/SKILL.md` |
| `vben-token-map-66cafe` | `.agents/skills/vben/vben-token-map-66cafe/SKILL.md` |
| `vben-ux-story-slicing` | `.agents/skills/vben/vben-ux-story-slicing/SKILL.md` |
| `vben-verification-checklist` | `.agents/skills/vben/vben-verification-checklist/SKILL.md` |
| `wechatpay-payment-integration` | `.agents/skills/wechatpay-payment-integration/SKILL.md` |
| `verify` | `.agents/skills/verify/SKILL.md` |
| `vuejs-ai::vue-best-practices` | `.agents/skills/vuejs-ai/vue-best-practices/SKILL.md` |
| `vuejs-ai::vue-router-best-practices` | `.agents/skills/vuejs-ai/vue-router-best-practices/SKILL.md` |
| `vuejs-ai::vue-testing-best-practices` | `.agents/skills/vuejs-ai/vue-testing-best-practices/SKILL.md` |

### 全局安装快照

以下仅为 skills CLI 全局清单；系统与插件技能以宿主实际暴露为准。本轮未更新全局安装。

| 名称 | 位置 |
| --- | --- |
| quarkclouddrive | `~/.agents/skills/quarkclouddrive` |
| reverse-engineer-anything | `~/.agents/skills/reverse-engineer-anything` |
| gstack | `~/.claude/skills/gstack` |
