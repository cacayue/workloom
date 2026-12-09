# Workloom 活动技能目录

按[任务索引](SKILLS_INDEX.md)或[自动导引总入口](workloom-guide/SKILL.md)选入口。使用 `pnpm skills:check --write-catalog` 更新本目录。

## root-router

| Skill | 用途 | 入口 |
| --- | --- | --- |
| `workloom-guide` | Workloom 技能自动导引总入口。按任务阶段与当前授权选择方案设计、拆票与可视化、UI 设计与人工签字、实现与审查、验证、排障或交接。desktop 固定走 4A，核心写测试须明确授权；用 wait-what 暂停并重讲。Use for multi-step Workloom tasks or skill routing. Skip for trivial edits, simple Q&A, explicit skill invocations, or narrow delegated tasks. | [入口](workloom-guide/SKILL.md) |

## workloom

| Skill | 用途 | 入口 |
| --- | --- | --- |
| `workloom-build` | 构建 Workloom Web 与 Host，排查工作区、打包和产物启动问题。 | [入口](workloom/workloom-build/SKILL.md) |
| `workloom-deploy` | 为 Workloom 制定或执行已授权的环境部署、运行版本核验与恢复。 | [入口](workloom/workloom-deploy/SKILL.md) |
| `workloom-frontend` | Workloom 前端 Dev 接线、审查与排障：复用已签字的页面 TSX，接入真实路由、状态与 Host API。 | [入口](workloom/workloom-frontend/SKILL.md) |
| `workloom-host` | Workloom Host 服务、协议、存储、执行器与协作服务的实现、审查和排障。 | [入口](workloom/workloom-host/SKILL.md) |
| `workloom-review` | 按指定模块或领域执行只读代码审查（无需非空 diff），沿职责、契约与真实消费者排查缺陷、边界漏洞与反模式。 | [入口](workloom/workloom-review/SKILL.md) |
| `workloom-test` | 仅在核心包或治理脚本的确定性边界获明确写测授权时，交付 Vitest 用例、协议回放及独立验收证据。 | [入口](workloom/workloom-test/SKILL.md) |
| `workloom-toolchain` | Workloom 前端、Host 与共享包的工程工具链。新增工作区包、跨包导入、调整依赖版本或 TSConfig、排查 TypeScript 错误、编辑器与 CI 检查范围不一致时使用。 | [入口](workloom/workloom-toolchain/SKILL.md) |
| `workloom-ui-design` | Workloom 新页面、新面板、复杂弹窗或布局重构的 UI 设计。用真实原语和契约 fixture 生成页面级 Story，供人工签字后接线。 | [入口](workloom/workloom-ui-design/SKILL.md) |

## delivery-operations

| Skill | 用途 | 入口 |
| --- | --- | --- |
| `clean-branches-and-worktrees` | 盘点待提交改动、待合并 PR、已合入未关闭的 Issue、未归档计划包、滞后的里程碑进度台账与残留 worktree/分支，并在明确授权后按安全顺序完成批量收口与清理。适用于“分析还有哪些需要提交/已合并未关闭/未清理”、合并后清理分支与 worktree（含 squash merge 核验）、归档已合入计划包、同步里程碑与进度视图及核验远端分支。 | [入口](delivery-operations/clean-branches-and-worktrees/SKILL.md) |
| `development-handoff` | "根据当前 Issue、已确认计划与源码证据，生成或更新交给其他 Agent 的开发执行提示词。用于开发接手、同范围会话恢复和阻塞交接；生成提示词本身不派发实施。" | [入口](delivery-operations/development-handoff/SKILL.md) |
| `gh` | Patterns for invoking the GitHub CLI (gh) from agents. Covers structured output, pagination, repo targeting, search vs list, gh api fallback. | [入口](delivery-operations/gh/SKILL.md) |
| `git-commit-pr-writer` | Generates conventional commit messages and PR title/body from git diff or changed files; suggests split commits, testing notes, and risks. | [入口](delivery-operations/git-commit-pr-writer/SKILL.md) |
| `github-issue-first-delivery` | Use for authorized GitHub Issue operations and for binding repository changes or delegated implementation to an existing task. Route discussion and proposed task splits to chat. Route requests to run existing builds or tests to the corresponding verification workflow. | [入口](delivery-operations/github-issue-first-delivery/SKILL.md) |
| `pi-agent-cli` | Run native Pi CLI with optional bounded roles for coding, debugging, analysis, evidence collection, review, and interactive tasks. Use when the user asks Pi to perform or continue work, adopt a named or file-based role, or use native Pi model, tool, session, skill, extension, and project options. | [入口](delivery-operations/pi-agent-cli/SKILL.md) |
| `safe-file-write` | 用于写入长文档、长代码、多行配置时，防止 write 工具 JSON 参数截断。适用于生成 markdown、Vue SFC、JSON、YAML、计划文档等场景。 | [入口](delivery-operations/safe-file-write/SKILL.md) |
| `worktree-management` | 盘点、复用或按授权创建 Git worktree。用于确认任务工作区、基线、归属和未提交改动；实际清理使用独立 Skill。 | [入口](delivery-operations/worktree-management/SKILL.md) |

## thinking-and-planning

| Skill | 用途 | 入口 |
| --- | --- | --- |
| `qiushi::contradiction-analysis` | 矛盾分析法：把复杂问题拆成若干对立面，找出规定其他矛盾的主要矛盾及其主要方面，判定对抗性 / 非对抗性，并据此选择处理方式。当问题头绪多、多个因素互相牵制、优先级不清、根因不明、反复修不好、trade-off 说不清时触发；直接执行类任务或用户已定方案时不触发。 English: Contradiction analysis. Decompose a tangled problem into opposing forces, isolate the principal contradiction and its dominant side, classify it as antagonistic or non-antagonistic, and choose the response accordingly. Trigger on unclear priorities, unknown root causes, recurring failures, or trade-offs that resist explanation; skip for direct execution or when the user has already chosen the solution. | [入口](thinking-and-planning/contradiction-analysis/SKILL.md) |
| `mattpocock::domain-modeling` | Build and sharpen a project's domain model. Use when discussing codebase terminology, writing or editing a GLOSSARY.md, or recording or editing an ADR. | [入口](thinking-and-planning/domain-modeling/SKILL.md) |
| `mattpocock::grill-with-docs` | A relentless interview to sharpen a plan or design, which also creates docs (ADR's and glossary) as we go. | [入口](thinking-and-planning/grill-with-docs/SKILL.md) |
| `mattpocock::grilling` | Grill the user relentlessly about a plan, decision, or idea. Use when the user wants to stress-test their thinking, or uses any 'grill' trigger phrases. | [入口](thinking-and-planning/grilling/SKILL.md) |
| `qiushi::investigation-first` | 调查研究：在下判断、做决策、给建议之前，先用第一手材料弄清现状，产出「事实 / 推断 / 未知」三栏调查结论。当上下文不完整、证据薄弱、领域陌生、用户说"先别动手"、或你发现自己在凭印象作答时触发；已充分调查后的执行阶段不要重复触发。 English: Investigate before judging. Gather firsthand facts and produce a fact / inference / unknown ledger before any recommendation. Trigger when context is incomplete, evidence is thin, the domain is unfamiliar, the user says "look first", or you notice yourself answering from impression; skip when investigation is already done and the task is pure execution. | [入口](thinking-and-planning/investigation-first/SKILL.md) |
| `qiushi::overall-planning` | 统筹兼顾：当多个目标、指标或利益方相互制约、优化一项会伤害另一项时，识别全部辩证关系对，检查片面性，为每对关系定出当前阶段的侧重与底线，评估系统性影响，并设失衡预警。触发信号包括 trade-off、目标冲突、速度 vs 质量、短期 vs 长期、"顾此失彼"；只有单一目标、用户已定取舍、或属硬性二选一时不触发。 English: Overall planning. When several goals, metrics, or stakeholders constrain each other and optimizing one harms another, map every dialectical pair, check for one-sidedness, set the current emphasis and floor for each pair, assess system-wide effects, and define imbalance alarms. Triggers include trade-offs, goal conflicts, speed vs quality, short vs long term; skip for single-goal work, decisions the user already made, or hard either/or constraints. | [入口](thinking-and-planning/overall-planning/SKILL.md) |
| `mattpocock::prototype` | Build a throwaway prototype to answer a design question. Use when the user wants to sanity-check whether a state model or logic feels right, or explore what a UI should look like. | [入口](thinking-and-planning/prototype/SKILL.md) |
| `mattpocock::research` | 仅供显式查阅的 research 参考资料，不参与 Workloom 自动路由。 | [入口](thinking-and-planning/research/SKILL.md) |
| `mattpocock::to-spec` | 仅供显式查阅的 to-spec 参考资料，不参与 Workloom 自动路由。 | [入口](thinking-and-planning/to-spec/SKILL.md) |
| `mattpocock::to-tickets` | 仅供显式查阅的 to-tickets 参考资料，不参与 Workloom 自动路由。 | [入口](thinking-and-planning/to-tickets/SKILL.md) |
| `visual-answer` | Coordinate visual explanations and diagram deliverables using HTML explainers, Mermaid, stack diagrams, or editable Excalidraw. Use for architecture, relationships, processes, lifecycle, data models, comparisons, reviews, and read-only PostgreSQL DDL documentation, or when visual-answer always-on is configured. Respect explicit plain-text and source-only requests. | [入口](thinking-and-planning/visual-answer/SKILL.md) |
| `mattpocock::wayfinder` | Plan a huge chunk of work (more than one agent session can hold) as a shared map of decision tickets on your issue tracker, and resolve them one at a time until the way to the destination is clear. | [入口](thinking-and-planning/wayfinder/SKILL.md) |

## architecture-and-engineering

| Skill | 用途 | 入口 |
| --- | --- | --- |
| `ecc::agent-harness-construction` | Design and optimize AI agent action spaces, tool definitions, and observation formatting for higher completion rates. Use when defining or revising an agent's tool set, action space, or observation format. | [入口](architecture-and-engineering/agent-harness-construction/SKILL.md) |
| `ecc::api-design` | REST API design patterns including resource naming, status codes, pagination, filtering, error responses, versioning, and rate limiting for production APIs. Use when designing or reviewing REST endpoints, resource names, status codes, pagination, or versioning. | [入口](architecture-and-engineering/api-design/SKILL.md) |
| `pstack::architect` | "Sketch types, signatures, and module structure before code, then stay in the loop while implementation fills in. Use for /architect, 'architect this', 'design this', or non-trivial work where jumping to code would lock in the wrong shape." | [入口](architecture-and-engineering/architect/SKILL.md) |
| `ecc::backend-patterns` | Backend architecture patterns, API design, database optimization, and server-side best practices for Node.js, Express, and Next.js API routes. Use when building or reviewing Node.js, Express, or Next.js API routes and their data access. | [入口](architecture-and-engineering/backend-patterns/SKILL.md) |
| `mattpocock::codebase-design` | Shared vocabulary for designing deep modules. Use when the user wants to design or improve a module's interface, find deepening opportunities, decide where a seam goes, make code more testable or AI-navigable, or when another skill needs the deep-module vocabulary. | [入口](architecture-and-engineering/codebase-design/SKILL.md) |
| `ecc::database-migrations` | "Safe, reversible database migration patterns: forward-only production changes, expand-contract zero-downtime renames, concurrent indexes, batched backfills, and per-tool workflows for PostgreSQL, Prisma, Drizzle, Kysely, Django, and golang-migrate. Use when writing a schema or data migration, adding a column or index to a large table, planning a rollback, or preparing a zero-downtime deploy." | [入口](architecture-and-engineering/database-migrations/SKILL.md) |
| `pstack::how` | "Use for \"how does X work\", code walkthroughs before changing something, and placement / ownership / layering questions (\"where should this live\", \"which package owns this\", \"is this the right layer\"). Explains subsystem architecture, runtime flow, onboarding mental models. Use why for motivation." | [入口](architecture-and-engineering/how/SKILL.md) |
| `mattpocock::improve-codebase-architecture` | Scan a codebase for deepening opportunities, present them as a visual HTML report, then grill through whichever one you pick. | [入口](architecture-and-engineering/improve-codebase-architecture/SKILL.md) |
| `antfu::pnpm` | Node.js package manager with strict dependency resolution. Use when running pnpm specific commands, configuring workspaces via pnpm-workspace.yaml, or managing dependencies with catalogs, patches, overrides, config dependencies, or the global virtual store. | [入口](architecture-and-engineering/pnpm/SKILL.md) |
| `architecture::reference-flow-walkthrough` | '按需求分析参考项目源码的端到端流程，并把导读落档到 Reference/catalog。Use when the user asks to trace a source flow (启动到完成、请求到响应、事件到投影), build a code reading route for a Reference project, map a call chain to file:line anchors, or write a walkthrough doc into Reference/catalog with a semantic filename. Covers 源码流程分析、调用链定位、阅读路线、链路导读、落档命名、行号校验。Do not use for ordinary feature implementation or for editing upstream source.' | [入口](architecture-and-engineering/reference-flow-walkthrough/SKILL.md) |
| `architecture::safe-refactoring-executor` | Plan and execute refactoring in small, reversible steps with tests after each change, explicit rollback points, and behavior-preserving checkpoints. Use this when users want to restructure risky code without big-bang edits, especially in legacy or highly coupled systems. | [入口](architecture-and-engineering/safe-refactoring-executor/SKILL.md) |
| `mattpocock::tdd` | Test-driven development. Use when the user wants to build features or fix bugs test-first, mentions "red-green-refactor", or wants integration tests. | [入口](architecture-and-engineering/tdd/SKILL.md) |
| `antfu::vite` | Vite build tool configuration, plugin API, SSR, and Vite 8 Rolldown migration. Use when working with Vite projects, vite.config.ts, Vite plugins, or building libraries/SSR apps with Vite. | [入口](architecture-and-engineering/vite/SKILL.md) |
| `antfu::vitest` | Vitest fast unit testing framework powered by Vite with Jest-compatible API. Use when writing tests, mocking, configuring coverage, or working with test filtering and fixtures. | [入口](architecture-and-engineering/vitest/SKILL.md) |
| `antfu::vue` | Vue 3 Composition API, script setup macros, reactivity system, and built-in components. Use when writing Vue SFCs, defineProps/defineEmits/defineModel, watchers, or using Transition/Teleport/Suspense/KeepAlive. | [入口](architecture-and-engineering/vue/SKILL.md) |
| `pstack::why` | "Use for 'why does X work this way', 'why we picked Y', design rationale, regressions, postmortems, or data-backed thresholds. Returns a cited read on decisions and tradeoffs. Use how for runtime behavior." | [入口](architecture-and-engineering/why/SKILL.md) |

## frontend-and-design

| Skill | 用途 | 入口 |
| --- | --- | --- |
| `frontend-design` | Create distinctive, production-grade frontend interfaces with high design quality when the user explicitly asks for a new visual direction or exploratory interface work. Use this skill for from-scratch websites, landing pages, posters, applications, or components where creative visual exploration is authorized. For existing product pages, governed CRUD, and incremental UI changes, follow the approved design, repository contract, and shared components unless the user explicitly requests visual exploration. | [入口](frontend-and-design/frontend-design/SKILL.md) |
| `ecc::frontend-patterns` | Frontend development patterns for React, Next.js, state management, performance optimization, and UI best practices. Use when building or reviewing React or Next.js components, state, or render performance. | [入口](frontend-and-design/frontend-patterns/SKILL.md) |
| `modern-web-guidance` | Search tool for modern web development best practices. MANDATORY: Execute FIRST for all HTML/CSS and clientside JS tasks. Do NOT skip — web APIs evolve rapidly and training weights contain obsolete patterns. Trigger immediately for: modals/dialogs/popovers, tables, dark mode, anchor positioning, container queries, view transitions, scroll-driven animations, parallax/reveals, forms, validation, autofill, accessibility, custom selects, scrollbars, CWV (LCP, INP, CLS), content-visibility, fetch priority, image optimization, security, passkeys, HTML sanitization, web components, dates/timezones, built-in AI, WebAssembly, standard HTML/CSS/DOM in frameworks, etc. DO NOT trigger for: backend (SQL, ORMs, API routes), infra/scripts (CI/CD, Docker, Actions, Python/Go, Git), or tooling/trivial (Vite, tsconfig, ESLint, tests, copy/renames, 3P docs), etc. | [入口](frontend-and-design/modern-web-guidance/SKILL.md) |
| `open-pencil` | Work with Figma .fig design files and the running OpenPencil editor — inspect structure, query nodes, analyze design tokens, export PNG/SVG/PDF/JSX, and modify designs programmatically. Use when asked to open, inspect, export, analyze, or edit .fig files, or to control the running OpenPencil app. | [入口](frontend-and-design/open-pencil/SKILL.md) |
| `tailwindcss` | Tailwind CSS v4 utility-first styling patterns including responsive design, dark mode, and custom configuration. Use when styling with Tailwind, adding utility classes, configuring Tailwind, setting up dark mode, or customizing the theme. | [入口](frontend-and-design/tailwindcss/SKILL.md) |
| `unslop` | Turns vibecoded, AI-looking UI into a designed interface with its own character. Finds a direction from the product itself, then fixes spacing, color, icons, copy, type, layout, details, visuals and motion in that order, and can generate a real hero visual with an image tool when one is available. Use when the user asks to unslop, polish, clean up or redesign a screen so it stops looking AI-generated, or when a UI shows the usual tells like purple gradients, glows, gradient text, emoji labels, "New ✨" badges, glossy blobs, uppercase tracked labels, pulsing elements or uneven spacing. Works on React, Tailwind, HTML and CSS, for dashboards, apps and landing pages. | [入口](frontend-and-design/unslop/SKILL.md) |

## quality-and-rigor

| Skill | 用途 | 入口 |
| --- | --- | --- |
| `pstack::blast-radius` | "Find what a change could break somewhere else before it ships, beyond the diff, and prove the one fact it's safe because of by running real code instead of writing it up. Use for 'blast radius of X', 'what could this break', or reviewing a small diff you don't trust." | [入口](quality-and-rigor/blast-radius/SKILL.md) |
| `mattpocock::code-review` | "Review the changes since a fixed point (commit, branch, tag, or merge-base) along two axes: Standards (does the code follow this repo's documented coding standards?) and Spec (does the code match what the originating issue/spec asked for?). Runs both reviews in parallel sub-agents and reports them side by side. Use when the user wants to review a branch, a PR, work-in-progress changes, or asks to \"review since X\"." | [入口](quality-and-rigor/code-review/SKILL.md) |
| `pstack::correct` | 仅供显式查阅的 correct 参考资料，不参与 Workloom 自动路由。 | [入口](quality-and-rigor/correct/SKILL.md) |
| `mattpocock::diagnosing-bugs` | 仅供显式查阅的 diagnosing-bugs 参考资料，不参与 Workloom 自动路由。 | [入口](quality-and-rigor/diagnosing-bugs/SKILL.md) |
| `pstack::interrogate` | 仅供显式查阅的 interrogate 参考资料，不参与 Workloom 自动路由。 | [入口](quality-and-rigor/interrogate/SKILL.md) |
| `playwright-skill` | Current Playwright (1.64) patterns for writing, debugging, and scaling reliable test suites. Use for any Playwright task, even ones you think you know, because the guides cover APIs and CLI flags newer than most training data. Covers writing or fixing tests, locators, a failing or flaky test, a trace.zip or error message, playwright.config and projects, network mocking, auth, visual and accessibility testing, Docker and CI sharding, playwright-cli browser automation, Playwright Test Agents, page objects, migrating from Cypress or Selenium, and QA work: test case design, bug reports from failures, automating manual test cases, and reviewing tests. TypeScript and JavaScript. | [入口](quality-and-rigor/playwright-skill/SKILL.md) |
| `playwright-ci` | Production-ready CI/CD configurations for Playwright — GitHub Actions, GitLab CI, CircleCI, Azure DevOps, Jenkins, Docker, parallel sharding, reporting, code coverage, and global setup/teardown. | [入口](quality-and-rigor/playwright-skill/ci/SKILL.md) |
| `playwright-core` | Battle-tested Playwright patterns for writing and debugging reliable E2E, API, component, visual, accessibility, and security tests. Use when you need locator strategy, assertions, fixtures, network mocking, auth flows, trace debugging, or framework recipes for React, Next.js, Vue, and Angular. TypeScript and JavaScript. | [入口](quality-and-rigor/playwright-skill/core/SKILL.md) |
| `playwright-frontend` | For frontend engineers authoring UI — how to make components reliably locatable by tests and AI agents. Covers the official Playwright locator priority, semantic/accessible markup first, and how to add valid, unique, stable `data-testid` attributes (naming convention, uniqueness in lists, stability rules) for React, Vue, Angular, and Svelte. Use when writing or reviewing components, or when an agent needs durable locators. | [入口](quality-and-rigor/playwright-skill/frontend/SKILL.md) |
| `playwright-migration` | Step-by-step migration guides for moving to Playwright from Cypress or Selenium/WebDriver — command mappings, architecture changes, and incremental adoption strategies. | [入口](quality-and-rigor/playwright-skill/migration/SKILL.md) |
| `playwright-cli` | Automates browser interactions for testing and validating your own web applications using playwright-cli. Use when you need terminal-first browser control for navigation, form filling, screenshots, tracing, bound browser sessions, debugging, or generating Playwright test code. Only use against applications you own or have explicit authorization to test. | [入口](quality-and-rigor/playwright-skill/playwright-cli/SKILL.md) |
| `playwright-pom` | Page Object Model patterns for Playwright — when to use POM, how to structure page objects, and when fixtures or helpers are a better fit. | [入口](quality-and-rigor/playwright-skill/pom/SKILL.md) |
| `playwright-qa` | QA engineering workflows on top of Playwright. Use when a QA engineer asks to design test cases from a ticket, PRD or acceptance criteria, decide what to automate, write a bug report from a failing test or trace, convert manual test cases (TestRail, Xray, CSV) into Playwright specs with case-ID traceability, or review Playwright test code and pull requests. | [入口](quality-and-rigor/playwright-skill/qa/SKILL.md) |
| `pstack::poteto-mode` | poteto's agent style for concise, detailed responses, deliberate subagents, unslopped prose, simple code, and verified work. Use for poteto, /poteto-mode, or requests to work in this style. | [入口](quality-and-rigor/poteto-mode/SKILL.md) |
| `review-goal-progress` | 审查目标进度与真实实现差距的方法论。Use when the user asks to audit whether an Issue, plan, or implementation is actually complete from fresh evidence. Always use for questions like 当前进度, 是否达到目标, 距离目标还有多少, 剩余开发, 是否可人工测试, 治理状态回填, Issue closure, or avoiding report-driven conclusions. | [入口](quality-and-rigor/review-goal-progress/SKILL.md) |
| `ecc::security-review` | Use this skill when adding authentication, handling user input, working with secrets, creating API endpoints, or implementing payment/sensitive features. Provides comprehensive security checklist and patterns. | [入口](quality-and-rigor/security-review/SKILL.md) |

## skill-maintenance

| Skill | 用途 | 入口 |
| --- | --- | --- |
| `external-skill-updater` | Investigate, update, document, and verify external or vendored project skills. Use for upstream syncs and source/ref matrices; preserve project adapters and distinguish project skills from global installations. | [入口](skill-maintenance/external-skill-updater/SKILL.md) |
| `humanizer-zh` | 去除文本中的 AI 生成痕迹，使其听起来更自然、更像人类书写。 | [入口](skill-maintenance/humanizer-zh/SKILL.md) |
| `skill-creator` | Create new skills, modify and improve existing skills, and measure skill performance. Use when users want to create a skill from scratch, edit, or optimize an existing skill, run evals to test a skill, benchmark skill performance with variance analysis, or optimize a skill's description for better triggering accuracy. | [入口](skill-maintenance/skill-creator/SKILL.md) |
| `skills-index-updater` | Keep the Workloom skill catalog and source index consistent with the project skill files. | [入口](skill-maintenance/skills-index-updater/SKILL.md) |
