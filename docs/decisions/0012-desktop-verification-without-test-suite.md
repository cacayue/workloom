# ADR 0012：Desktop 不设自动化断言套件与后端精简确定性核心测试边界

日期：2026-12-01。所属任务：[Issue #161](https://github.com/cacayue/workloom/issues/161)。
状态：已接受（A2 已清退 desktop 旧套件并切换门禁；A1 已补强双语 Story、Fixture 与离屏观测。两项改动见 #161，阶段范围见 [跨模块测试与验证架构 RFC](../plans/archive/2026-12-01-issue-161-testing-architecture/design.md)）。

本决定**修订（Amends）**[技术栈与构建边界](../architecture/01-technology-stack.md)第 25、51、130 行中“全仓统一采用 Vitest / Web 包配置单元与浏览器测试”的选型表述，不推翻 [ADR 0008](0008-host-dual-sqlite-and-layer-boundaries.md)、[ADR 0009](0009-orpc-zod-protocol-contracts-and-boundaries.md) 与 [ADR 0010](0010-provider-policy-live-stream-and-host-instructions.md)。本决定同时作为根 [AGENTS.md](../../AGENTS.md)、[apps/AGENTS.md](../../apps/AGENTS.md)、[工程与写作规范](../handbook/standards/engineering-and-writing.md#测试编写边界)及各 Skill 中“测试编写授权”的上游裁决依据。

## 决定与范围

1. **Desktop 不设自动化断言套件（Amends [01-technology-stack.md](../architecture/01-technology-stack.md)）**
   - `apps/desktop` 永久归入 4A（仅运行静态检查、构建与离屏观测，**即使用户本轮授权也不在 `apps/desktop` 新增或维护自动化测试文件**，前端缺陷修复也不借 TDD 引入前端测试）。
   - 规则与文档文案统一使用“**desktop 不设自动化断言套件**”，不以“零测试”作为规范口号，避免与 [运行核心与可选研发流程](../architecture/02-runtime-and-providers.md)第 88 行已定义的失败状态术语冲突。
   - 前端回归防线由四段闭环承担：
     1. **静态护栏**：Design Token 契约校验（`pnpm tokens:check`）、前端分层与样式规则（C11–C18）、`pnpm storybook:build`（纳入 `check` 或 CI）以及对 `apps/desktop` 反转后的 C9/C10 门禁；
     2. **同构场景**：以生产页面 TSX + 经真实 `outputSchema` 校验的可组合 `WorkbenchFixture`（保留在 `apps/desktop/src/stories/workbench/`，不新建 `testing/` 目录）+ 双语 Storybook（`theme × locale × viewport`，`play` 语言无关定位）表达交互；
     3. **离屏观测**：通过 `pnpm ui:inspect`（A1 补齐 `--locale`/`--stories` 矩阵、`type`/`select`/`setLocale`/`reload` 动作、`requestsDelta`/请求载荷/`localStorage` 只读读回，以及 `locale=en` CJK 漏翻初筛与窄屏截断/单行控件折行等元素级只读指标，并可由独立的 `pnpm ui:verify` 聚合触发，仅呈现原值与异常列表、不做断言 DSL、不入 `pnpm test`）产出双主题双语截图、ARIA 树与状态读回；
     4. **真实页面验收**：在真实路由与真实 Host 集成环境中完成关键动作读回与人工签字（不引入 L3 Playwright / Vitest Browser 断言套件，同轮切语保活与错误码重译等动态诉求由 `WorkbenchFixture` + `ui:inspect` 只读观测承接）。
   - **C9/C10 门禁精确边界（A2 生效）**：
     - C9 检查 `apps/desktop` manifest 的测试依赖、runner 脚本与配置，并在 manifest 与 `.storybook/main.ts` 的 `addons` 中禁止 `@storybook/addon-vitest`、`@storybook/test-runner`；
     - C10 使用 `git ls-files -co --exclude-standard -- apps/desktop` 扫描整包一方文件，禁止 `__tests__`、`*.test.*`、`*.spec.*`、专用 testkit 及测试框架导入；对 `storybook/test` 不按模块名整包封禁（保留现有 Story `play` 使用的 `userEvent`、`within`、`waitForElementToBeRemoved`），改为在 AST 中按导入名封禁 `expect`、`fn`、`spyOn`、`mocked` 等断言与替身入口；
     - C4 保持不变；`flow-context.mjs` 的 `testTargets` 改为从各包 manifest（是否存在含 vitest 的 `test` 脚本）统一推导，不写死包名。

2. **后端与核心包保留精简确定性 Vitest 核心套件**
   - `apps/server`、`packages/contracts`、`packages/provider-core` 与 `scripts` 保留 Vitest（Effect 代码配合 `@effect/vitest`），默认 4A（运行已有套件），4B 仅在获授权且属于以下四类高确定性边界时编写：
     1. 进程间线协议（`packages/contracts` 及对应入口，如 `deriveThreadTitle` 与晋升幂等协议语义）；
     2. Provider 子进程真实 stdio 与受控字节流生命周期；
     3. SQLite 完整生产迁移后的状态机与指定 `CHECK` 约束；
     4. 运行时并发 / 流分发交错，以及同等后果的治理决策（`scripts/__tests__/`，含 C9/C10 纯函数回归）。
   - 禁区：不为纯类型/getter 造占位用例、不用 `sleep` 猜竞争、不平行实现第二套 Host/SQLite、不将浏览器启动/联网 Provider/个人凭据或重型 Playwright 脚本塞入 `pnpm test`；不设行覆盖率或每包最低用例数配额。

3. **直接清退与单一入口切换纪律（避免双入口并存）**
   - **阶段 1 · 直接清退与门禁反转（先统一入口）**：为避免过渡期同时维护“desktop Vitest + 离屏观测”两套入口，取得指名删除授权后直接在同一可合入候选内一次性清退 `apps/desktop` 下全部 `__tests__/` 与 `*.test|spec.*`（共 4 个文件：`conversation-state.test.ts`、`draft-store.test.ts`、`thread-index.test.ts`、`stream-replay.browser.jsx`），同步移除 desktop Vitest 依赖/脚本/配置与根 project、对两处仅被旧测试使用的导出（`conversation-state.ts:7` 的 `settleDraft`、`thread-index.ts:17` 的 `resolveThreadContext`）去 `export`、反转 C9/C10 门禁、切换 `flow-context.mjs` 推导、将 `pnpm storybook:build` 纳入 `check`/CI 并同步 `AGENTS.md` / `$workloom-guide` / Skill。
   - **阶段 2 · OpenCode-rune 式按需观测底座补强与契约归位**：在单一观测入口确立后，立即推进双语 Storybook（`preview.tsx` 增 `locale`、`play` 语言无关）、可组合 `WorkbenchFixture`（留在 `stories/workbench/`）、`ui:inspect` 升级与 `pnpm ui:verify` 按需聚合入口，并获 4B 授权后将跨端契约纯逻辑（`deriveThreadTitle` 边界与晋升幂等协议纯函数）归位 `packages/contracts` Vitest、加固 `settleDraft` 纯转换函数。
   - **在途单衔接**：`#150`（PR #159）已原样合入保留 `use-thread-stream.ts` 的 `disposed` 修复，`replay.mjs` 随 PLAN 归档为历史证据；`#160` 与本线解耦并随时并行，复用 Effect 内建 `Clock` 与现有 `expectCheckFailure` 助手。

## 真实备选对比

| 维度 | 备选 A：复刻官方 OpenCode 四层自动化 UI 测试 | 备选 B：复刻 OpenCode Rune 全仓测试禁令 | 选定方案（ADR 0012 · 方案 A） |
| --- | --- | --- | --- |
| UI 回归与维护成本 | 需同时维护 Storybook 场景与组件断言 / Playwright spec 两套交互，定位器与重试脆弱 | 仅维护生产 TSX + 同构 Story + 离屏视觉眼睛，维护面单一 | 仅维护生产 TSX + 同构 Story + `ui:inspect` + 实页验收，不写前端断言套件 |
| 协议 / SQLite / 并发确定性 | 有后端测试兜底 | TS 运行时类型擦除，无自动化验证无法精确证明乱序 RPC、流释放与 SQLite CHECK 生效 | 核心包保留精简确定性 Vitest 套件，纯内存/临时库快速判错（不启浏览器、不联网） |
| 契约与跨端纯逻辑归属 | 容易在前端测试里重复验证共享函数 | 缺少自动化边界回归 | 跨端契约纯逻辑（如 `deriveThreadTitle`、幂等回执规则）归位 `packages/contracts` Vitest |

## 原因、代价与重议条件

- **原因**：Workloom 前端已建立 Design Token 校验、C11–C18 静态规则、同构 Storybook 与 `ui:inspect` 离屏观测；在前端再叠加组件单测或 Playwright spec 既重复维护交互、又难以直接证明真实渲染与视觉布局。反之，TS 类型系统无法在运行时替代协议编解码、子进程 stdio、SQLite 迁移 `CHECK` 与并发租约的确定性验证，因此必须按“失败会在哪里显现”前后分治，而非一刀切。
- **代价**：
  - A1 阶段需一次性补齐 `story-transport.ts` 故障/多步注入与 `ui:inspect` 的 `reload`/只读状态读回能力；
  - 前端高风险状态变更需要严格执行同构场景观测与实页人工签字，无法用单一绿色测试数字代签；
  - 需要维护 `pnpm storybook:build` 与 C9/C10 反转门禁，防止测试依赖或 `expect` 断言回流桌面端。
- **重议条件**：
  - 若未来桌面端引入脱离 Host 的复杂本地离线计算引擎（如本地 CRDT/协作冲突求解器或独立解析器）且无法抽离至共享包，可在独立 ADR 中讨论将该引擎拆出为受控共享包并纳入核心 Vitest，而不是恢复 `apps/desktop` 的 UI 断言套件；
  - 若未来 `ui:inspect` 与 Story 场景在多个连续版本中出现反复漏检且根因属于“缺少可重复无头交互断言”，须先复盘缺失的观察点或契约归属，再决定是否修订本决策。
