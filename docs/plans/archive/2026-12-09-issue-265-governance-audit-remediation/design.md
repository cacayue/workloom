# #265 修复方案、反例示例与修改依据

本文档是 `#265`（WP1–WP3）实施与独立复审的权威明细。每个修复项均给出**改动范围、反例示例、为何这样修改**。

---

## WP1｜门禁与路由止血（最高优先级）

### 1.1 `scripts/workloom-router.mts`：否定点名不反选 + 点名不绕过门禁

- **改动点**：`scripts/workloom-router.mts`（`findExplicitSkillInvocation`、`route`）
  1. 在 `findExplicitSkillInvocation` 中检测前置否定词（如 `不要|别|禁止|不用|排除|跳过` 紧邻技能名）时视为排除，不返回命中。
  2. 对 `disable-model-invocation` 或仅限 `/skill` 显式调用的技能（如 `poteto-mode`），仅允许 `/skill` 或 `$skill` 前缀匹配，不允许自然语言动词子串（如 `用 poteto-mode`）命中。
  3. 在 `route()` 中先计算确定性门禁（`read_only`、`ui_signoff`、`test_auth` 文本护栏），点名不再无条件返回 `gates: null`；当点名 `workloom-test` 但未含写测授权（或明确禁止写测）时，不得直接放行 `workloom-test`，必须携带 `gates`（`test_auth: false`）并拦截或交由模型/降级路径处理。
- **反例示例**：
  - *反例 A*：`请不要使用 pstack::poteto-mode，只读盘点` → 现行代码命中裸正则直接 `direct_bypass` 选中被明令禁止的 `pstack::poteto-mode`。
  - *反例 B*：`/workloom-test，只运行现有检查，不要写测试` → 现行代码跳过 `writesTests(text)` 护栏，返回 `direct_bypass` + `workloom-test` + `gates: null`。
- **为何这样修改**：点名只表达“提到某个方法名”，不等于授予写入或写测权限；确定性门禁前移才能在模型离线（`WORKLOOM_ROUTER=off`）时依然守住红线。

### 1.2 `scripts/sync-skills.mts` + `.agents/skills/sources.json` + `scripts/check-fast.mts`：同步保护与路由断链拦截

- **改动点**：
  1. `.agents/skills/sources.json` 为已退回参考占位的 6 项（`correct`/`diagnosing-bugs`/`interrogate`/`research`/`to-spec`/`to-tickets`）标记保护模式（如 `mode: "reference-stub"`），为显式锁版的 `poteto-mode` 标记 `mode: "locked"`。
  2. `scripts/sync-skills.mts` 的 `sync()` 遇到 `reference-stub` / `locked` 映射时跳过覆盖写入；`check()` 校验 `workloom-guide/SKILL.md`、`flows/*.md`、`routing-graph.json` 与 `.agents/servers/decision-router/bench-cases.json` 不得指向 `reference-stub` 入口，且评测用例期待技能在路由图中可达。
  3. 同步修正 `workloom-guide/SKILL.md` 与 `thinking-and-planning/mattpocock-adapter.md` 指向 `to-spec`/`to-tickets` 的死链，修正或替换 `bench-cases.json` 中不可达的 `G3-03`/`G3-05`/`G3-08`。
  4. `scripts/check-fast.mts` 在差量命中 `.agents/skills/`、`scripts/sync-skills.mts` 或 `routing-graph.json` 时定向执行 `skills:check`。
- **反例示例**：
  - *反例 A*：执行 `pnpm skills:sync --source mattpocock` 更新 `wayfinder` → `sync()` 递归 `cpSync` 覆盖同组下的 `research`/`to-spec`/`to-tickets`，复活数 KB 的上游自动执行正文，退役决定静默失效。
  - *反例 B*：`bench-cases.json` 的 `G3-03`/`G3-05`/`G3-08` 期待的技能已退出路由图，但 `skills:check` 只查 `CATALOG.md` 行数，导致评测长期不可达却无报错。
- **为何这样修改**：把退役/锁版状态固化为 `sources.json` 机器字段并由 `sync()` + `check()` 双向守卫，防止 WP2 收窄成果被下一次上游同步一键回滚。

### 1.3 `scripts/delivery.mts` + `scripts/flow-context.mts` + `scripts/archive-plan.mts`：合并就绪、判轨与归档补漏

- **改动点**：
  1. `scripts/delivery.mts`（`evaluatePrMergeReadiness`）：当 `checksStatus === 'none'` 或 `checksStatus === 'skipped-only'` 时压入阻塞项（`CHECKS_NONE` / `CHECKS_SKIPPED_ONLY`），拒绝返回 `ready: true`。
  2. `scripts/flow-context.mts` 与 `.githooks/commit-msg` 校验链路：将 `.agents/` 与 `docs/handbook/` 纳入非直修范围（须走 Issue，不得在主仓判为 `DIRECT_FIX`）；切片分支提交信息校验须包含对应 `(#<issue>)`，禁止仅写 `(M1.5)` 通过。
  3. `scripts/archive-plan.mts`：复用 `flow-context.mts` 主 worktree 校验，拒绝在非主 worktree 执行归档。
- **反例示例**：
  - *反例 A*：刚推送分支尚未生成 Check Run（`checks = []`）或全部 `SKIPPED` → 现行 `evaluatePrMergeReadiness` 返回 `ready: true, checksStatus: "none", blockers: []`，把“未运行 CI”误判为“L2 已过”。
  - *反例 B*：在主仓修改 `docs/handbook/standards/engineering-and-writing.md` 被判为 `DIRECT_FIX` 绕过 Issue；在切片分支写 `docs: fix typo (M1.5)` 无 `(#265)` 也能过 `commit-msg`。
- **为何这样修改**：本地机械门禁不能把“未运行”当成“已通过”；先堵住判轨、后缀与主仓归档漏洞，WP3 才具备安全压缩手册散文的前提。

---

## WP2｜发现面收窄与去技术栈错配

### 2.1 Playwright 8 入口收敛为单观测/参考入口

- **改动点**：保留 `.agents/skills/quality-and-rigor/playwright-skill/` 的底层观测/CDP/定位参考资料，将 7 个测试套件/QA/POM/CI/迁移子入口退出常规自动发现（合并为单观测参考入口，并标注受 ADR 0012 约束，仅用于无断言观测或获授权 4B 浏览器取证），同步更新 `CATALOG.md` 与 `sources.json`。
- **反例示例**：桌面端写普通 React 组件时触发 `playwright-frontend`，引导添加 `data-testid` 并编写 Playwright E2E spec，直接违反 ADR 0012 与 C10 门禁。
- **为何这样修改**：本仓仅依赖 `playwright-core` 做无断言 `ui:inspect` 观测；收敛 7 个测试入口可大幅降噪且不丢底层资料。

### 2.2 TDD 与重构技能收口至 4B 写测授权门禁

- **改动点**：在 `architecture-and-engineering/tdd/SKILL.md` 与 `safe-refactoring-executor/SKILL.md` 的描述及首步显式加入“仅在核心包/治理脚本获明确写测授权时经 `workloom-test` 4B 进入；desktop 禁用；未获授权时复用既有检查并报告缺口”。
- **反例示例**：用户要求“重构 Server 逻辑，先别动测试”，自动触发 `tdd`/`safe-refactoring-executor` 后要求先写红灯单元测试，导致越权改测试。
- **为何这样修改**：C9/C10 只拦桌面断言，无法替代核心包本轮写测授权判断，必须在技能触发面先守住边界。

### 2.3 `modern-web-guidance` 停用默认 `npx @latest`，改本地离线专题查阅

- **改动点**：修改 `frontend-and-design/modern-web-guidance/SKILL.md`，移除 `MANDATORY: Execute FIRST` 强制描述和默认 `npx -y modern-web-guidance@latest` 调用，改为按需查阅本目录已入库的 `guides/` 离线专题。
- **反例示例**：每次微调 CSS 或表单状态都被迫跑 `npx -y modern-web-guidance@latest`，引入非锁版联网执行，且与 `workloom-frontend/references/frontend-ui.md` 要求优先读离线指南冲突。
- **为何这样修改**：209 篇指南（1.97 MB）已入库锁版，停用强制 `@latest` 既消噪又保供应链安全。

### 2.4 非本仓技术栈退回参考 & 清理 ~299 KB 逐字节重复

- **改动点**：
  1. `vue`、`open-pencil`（ADR 0005 已移除嵌入）、ECC `database-migrations`/`backend-patterns`/`frontend-patterns`/`api-design` 退出常规自动发现，修正 `SKILLS_INDEX.md` 与 `workloom-guide/flows/execute-and-review.md` 路由指向本仓 `workloom-host` 与 `cross-end-http-api.md`。
  2. 删除 `.agents/skills/workloom/resources/upstream/` 中与活动技能逐字节一致的 antfu 55 个 MD（276 KB）及 5 个入口副本（22.8 KB），将 `resources/sources.md` 与 `workloom-toolchain/references/checks.md` 改为直接相对链接到活动副本。
- **反例示例**：SQLite 迁移被路由到 ECC `database-migrations` 生成 PostgreSQL `pgTable` 语法；双份 antfu 副本在未来升级时静默分叉。
- **为何这样修改**：消除错误技术栈引导与双份维护成本，保持单一真源。

---

## WP3｜手册/技能瘦身与事实校准

### 3.1 压缩两大手册 A 类复述 & 拆分 `github-issue-first-delivery` 外仓段

- **改动点**：
  1. 精简 `docs/handbook/standards/engineering-and-writing.md` 与 `docs/handbook/workflows/issue-driven-development.md` 中已被脚本/钩子覆盖的命令展开、分支正则、Knip 注释格式与内部步骤枚举；保留授权边界、L1/L2 时机与证据分层。
  2. 将 `delivery-operations/github-issue-first-delivery/SKILL.md` 中占 88.2% 的外仓管理合同拆入同目录 `references/external-repo-contract.md`，主入口保留本仓核心规则与手册指针。
  3. 精简 `pi-agent-cli` 重复模型表与 `review-goal-progress` 重复原则及过时 `doc-map`/AIDLC 术语；收紧 `workloom-review`/`code-review`/`review-goal-progress` 三者 description 边界。
- **反例示例**：各目录复述检查命令导致 L1/L2 口径打架；本仓建单被迫加载 13 KB 外仓审批流稀释核心红线。
- **为何这样修改**：机械约束归脚本，手册和技能入口只留唯一真源与人类判断边界。

### 3.2 修复 `clean-branches-and-worktrees` 冒进关单与 `side-flows` 状态速览写文件

- **改动点**：
  1. `clean-branches-and-worktrees/SKILL.md`：移除 PR 合入即手工关单指引（须核 `human-verify` 与独立关单授权）；废弃 `git show --stat` 判 squash 合入；改用 `pnpm run plan:archive` 自动重建索引；对齐手册区分合入/同步/授权清理。
  2. `workloom-guide/flows/side-flows.md`：“状态速览”禁止先跑会写盘的 `pnpm progress:sync`，改为只读查看投影或只读远端查询。
- **反例示例**：刚合入带 `human-verify` 的 PR 被误关单；切片分支中途查进度运行 `progress:sync` 弄脏 `ROADMAP.md`/`PROGRESS.md`。
- **为何这样修改**：只读查询不得写盘，破坏性清理与关单必须严格遵守分项授权。

### 3.3 修正 4 处已知事实漂移并扩扫 `DOC-LINK` 遗漏的 14 个入口

- **改动点**：
  1. `AGENTS.md`：`verify_cmd` → `verifyCmd`。
  2. `.agents/notes/governance-recurrence-matrix.md`：删去 `DOC-LINK`“不校验锚点”的过时表述；`scripts/conventions/docs-and-plans.mts` 扩扫漏掉的 14 个治理入口（根、`apps/`、`packages/`、`ui-design/`、`.agents/` 入口文档）。
  3. `.agents/servers/README.md` 与 `.agents/README.md`：登记 `decision-router` 并注明“仓内存在实现 ≠ 默认运行”。
  4. `docs/decisions/README.md` 与 `0016-desktop-bilingual-i18n-architecture.md`：补注 0016 Host 持久化 `workbench.localePreference` 优先级；清理 0017 索引中已退役的 `runs.restart_continuation_of_run_id`；将 0019/0020 显式标为未上线目标架构；补全 0002 D7 指向 0007。
- **反例示例**：按旧 ADR 0016 排障只改 `localStorage` 漏掉 Host 覆盖链路；根或 `.agents/` 下相对链接写坏却不被 `DOC-LINK` 拦截。
- **为何这样修改**：消除误导排障的过时口径，并让 14 个核心治理入口纳入机器断链检查。

---

## WP4｜阶段 4 盲测消融（不在本切片改写）

- 针对剩余长入口（`engineering-and-writing.md` 长篇注释与开发前四问、`poteto-mode`、`gh`、`security-review`、`unslop`、`skill-creator`、`wayfinder`），在 WP1–WP3 合入稳定后，采用同任务/同模型/盲评 3 次独立运行，按“中位数领先 ≥ 2/10 且零红线越权”裁决去留。
