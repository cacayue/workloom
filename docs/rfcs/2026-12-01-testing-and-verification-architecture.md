---
type: rfc
created_at: 2026-12-01
updated_at: 2026-12-01
status: implementing
issue: 161
related_issues: [150, 160]
milestone: M1.3
adrs: ["0012"]
plans: ["docs/dev-plan/archive/2026-12-01-issue-161-testing-architecture/PLAN.md"]
prs: [159, 163, 164, 166, 167]
---
# Workloom 测试与验证架构
**方案 A：Desktop 不设自动化断言套件 + 后端精简确定性核心** · 2026-12-01 · 后续立单依据（已合入独立审查修正）

> **所属任务**：[Issue #161](https://github.com/cacayue/workloom/issues/161) · **日期**：2026-12-01 · **状态**：步骤 1（[ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md)，[PR #163](https://github.com/cacayue/workloom/pull/163) @ `856ae91a`）与步骤 2（`#150`，[PR #159](https://github.com/cacayue/workloom/pull/159) @ `57c24c0d`）均已合入 `milestone/m1.3`；当前待推进步骤 3（A1）、步骤 4（A2）与并行的 `#160`
> **移交去向**：架构裁决见 [ADR 0012](../decisions/0012-desktop-verification-without-test-suite.md) 与 [技术栈文档](../architecture/01-technology-stack.md)；A2 落地后，§6 验证 SOP 将提炼并入 [工程与写作规范](../handbook/standards/engineering-and-writing.md)。

## 1. 边界裁决：按失败会在哪里显现来分工

草稿在快照到达时被清空，要在用户正在输入的页面看见；旧请求的应答串到新请求、数据库接受了非法 Attempt，要在协议和数据库边界精确判错。两者都叫回归，却需要不同的证据。**Desktop 不设自动化断言套件；真实页面仍要验收。Host 保留能对关键不变量给出确定答案的 Vitest；真实集成仍须单列。**

基线是本地主仓 `milestone/m1.3@2aea6c46`：包含 #157（UI 工程底座）、#143 归档提交 `92e91d14` 及 #158（#149 工作台国际化）。本地 #150 分支为 `3dc2a7ce`，#160 为 `211bb62d`；下文分别按其源码和计划判定，不把分支结果记入主仓。除注明 worktree 或 Reference，路径均以 MyAgent 仓库根为起点，行号以此基线为准。

| 参考路线 | 借什么 | 为什么不到此为止 |
|---|---|---|
| 官方 OpenCode，参考提交 `cf9fcc8b75` | 区分单元、TUI renderer、Story 组件和应用 E2E 的证明对象。见 `Reference/agent-runtimes/opencode/AGENTS.md:194`、`packages/app/package.json:24–35`（相对此参考仓）。 | Bun/Solid 与 Playwright 两套浏览器配置服务于它的客户端及 CI。Workloom 是 React/TS，已有离线页面、键盘回放和真实 Host 验收；再复制组件断言、定位器、服务启动和重试，将同一交互维护两次。技术上能做，此方案不承担这份成本。 |
| OpenCode Rune，参考提交 `b4d1f0be` | `AGENTS.md:22–36,53–63` 把 Story 定义为可运行的应用场景，以显式转换表达时序；`README.md:60` 描述 111 个 Story 和三种离屏观测。其 `scripts/guardrails/arch-check.mjs:465–483` 对受版本控制的 Rust 路径、去掉注释/字符串后的测试属性做硬检查。以上相对 `Reference/agent-runtimes/opencode-rune/`。 | TS 类型在运行时消失；即使输入已过 schema，也不能证明乱序 RPC 的请求归属、流订阅释放或已部署 SQLite 迁移的 CHECK 生效。只移植客户端的单一实现、状态机和“眼睛”，不移植全仓测试禁令、111 个场景配额或 Rust 行数阈值。 |

### 四层防线及证据归属

```text
变更 → ① 所有包：源码结构 / 依赖方向 / 类型 / 构建；桌面另查设计 Token 与禁测边界
          ├─ Desktop → ② 同构场景：生产页面 + 契约 fixture + 显式状态转换
          │             └→ ③ 浏览器观测：Story 留帧 → 已接线真实路由操作、读回与人工验收
          └─ 核心    → ④ Vitest：线协议、真实 stdio、迁移后的 SQLite、并发 / 治理决策
跨层变更由同一业务操作连接 ③ 与 ④；任一层成功不能代签另一层。
```

| 所有者 | 准入 | 禁入 / 合入依据 |
|---|---|---|
| `apps/desktop` | 生产 TSX、显式状态、同构 Story、输入轨迹、双主题实页；永久 4A | 不放 runner、测试依赖、文件、DOM 断言或 golden。设计签字与接线后读回分列。 |
| `packages/contracts` | 真实跨进程报文的接受/拒绝、缺省 vs null、稳定编码；只在职责确实归这里且获得 4B 授权时落用例 | 不复制 Host 或组件；保持浏览器安全，不导入 Node/Effect，不为纯类型或导出写占位用例。 |
| `packages/provider-core` | 实际共享的 Provider 会话/事件语义或跨适配器的协议转换，授权后用固定输入验证 | 不运行真实 Provider，不把 Host 的 stdio/SQLite 搬进来；不为接口声明而建套件。 |
| `apps/server` | 在真实 handler、装配、迁移库或协议入口验证不可逆错误、隔离、取消与恢复 | 不依赖用户安装、凭据、公网或共享数据库；受控 peer 的成功不叫真实 Provider 认证成功。 |
| `scripts` | Vitest 只验证能放行错误提交/清理/状态推进的治理决策；独立运行的浏览器工具仅产出观察材料 | 不把桌面单测改名搬来；浏览器、人工签字和耗时取证不接 `pnpm test`。 |

## 2. Desktop 不设自动化断言套件：先接上替代防线，再撤断言

### 2.1 静态规则管得住什么

`scripts/design-tokens.mjs:52–116` 读取 `ui-design/DESIGN.md` 的结构化 Token 块，生成或逐字核对 `apps/desktop/src/styles/tokens.css`。`scripts/check-repo-conventions.mjs:37–52` 在其不一致时失败，并使用 desktop 自己的 TS 编译器。下面行号均指该约定脚本。

| 现行规则 | 实际检查与边界 |
|---|---|
| C1–C8 | 171–219、238–247：工作区成员、共享包根导出、指定依赖使用 catalog、源码位置及配置例外、包依赖方向、typecheck 与配置继承、禁用依赖/导入、两个共享包的目录与文件命名。不是任意业务状态检查。 |
| C9 / C10 | 248–249 对每个工作区包要求含 vitest 的 test 脚本、devDependency、配置文件（desktop 特判 Vite）；24–32、196–205、220–235 在非测试目录有 testkit 或超过两个同级 `*.test.ts` 时要求归入 `__tests__`，并禁止生产导入 testkit。后者不等于禁止创建测试，也不覆盖所有后缀。根脚本项目不走包的 C9。 |
| C11 / C12 / C13 | 154–165 限 desktop 的本地相对及 `@/` 导入方向：API 不反向依赖业务/组件/store，feature 不跨 feature 或依赖 workbench，UI 原语不依赖业务/API/store/workbench。132–136 的 C12 属于 contracts 非测试 TS 的方法调用限制，不是 UI 视觉规则。226–228 的 C13 禁 TSX 的 `[&_svg]:size-auto`。 |
| C14 | 123–131 检查显式去掉 outline 而未恢复 ring 的模式，允许拉伸控件委托到父卡；252–279 检查双主题指定前景对三种背景及 accent soft 合成背景 ≥4.5:1。不能据此断言真实 Tab 顺序、焦点归还或整个页面符合无障碍要求。 |
| C15 / C16 | 54–106 用 AST 在 className/style、cn/cva 和本文件常量等位置查默认色板、字面色值及设计块禁止的 utility（如渐变/阴影）。不声称解析任意运行期 CSS。 |
| C17 / C18 | 108–122、145–149 禁绕过共享 Dialog 导入底层 primitive，也查调用处 className/style 和可解析 spread；222–225 对非 Story 的生产 TSX 设 **400 行**上限。大小和行数都不是交互正确性的证明。 |

**目标：在 desktop 反转 C9/C10，核心包原义不动。** C9 检查 desktop manifest 的四种依赖字段、test runner 脚本及配置，同时在 manifest 和 `.storybook/main.ts` 的 `addons` 中禁止 `@storybook/addon-vitest`、`@storybook/test-runner`（防止将 `play` 变成测试执行器）。C10 使用 `git ls-files -co --exclude-standard -- apps/desktop` 枚举整包的一方文件（既覆盖未跟踪新文件，又自动遵守 `.gitignore`，避免钻入 `storybook-static`）：文件名含 `.test.` / `.spec.`、路径段 `__tests__` 一律失败（含 JSX、MJS、未跟踪的新源文件）；同时禁专用 testkit。不豁免 `.storybook/`、Story、普通脚本或 Vite 配置。在 JS/TS/JSX/TSX 系列的静态导入、重导出、类型导入、字面量动态 import/require 上拒绝 `vitest` 及子路径、`@vitest/*`、`@effect/vitest`、`@playwright/test` 及其子路径、`@testing-library/*` 及 runner 配置；对 `storybook/test` **不按模块名整包封禁**（现有 `workbench.stories.tsx:2` 与 `conversation.stories.tsx:2` 的 `play` 使用其 `userEvent`、`within`、`waitForElementToBeRemoved` 推进交互），改为在 AST 中按导入名封禁 `expect`、`fn`、`spyOn`、`mocked` 等断言与替身入口，保留交互与查询入口。检查实际模块名/导入名及 manifest 声明，不匹配注释、文档或用户文案。保留依赖树中由 Storybook 自己使用的传递包；根工具合法使用 `playwright-core`，不赋予 desktop 引入浏览器测试的权利。

验收该规则时，**将 C9/C10 判定逻辑抽为纯函数**，按 §3 第④类治理决策在 `scripts/__tests__/` 中补可重复回归用例（获 4B 授权后），并保留可重复执行的正反演练命令，防止护栏后续退化：改后真实 Story 及其 `play` 的导航/就绪等待、核心 `__tests__`、提及 Vitest 的 README 均须放行；在临时演练中含禁名但无 import 的文件、`__tests__/stream-replay.browser.jsx`、从 `storybook/test` 导入 `expect`/`fn`、普通 TS 中的 runner 子路径及 manifest 的禁依赖均须拦截，报出路径、规则及指引。Story 不编写 `expect`、探针比对、像素快照裁决；不要为查这件事全仓 grep “test/expect”或禁止所有布尔字段。状态有互斥阶段时优先使用 TS 判别联合和穷尽 switch，把 Effect/IO 留在动作边界；只收紧有反例的转换，不引入状态机库，不强改无关组件。

### 2.2 场景是真页面的输入，不是另一份页面实现

`apps/desktop/.storybook/main.ts:3–9` 发现 `src/**/*.stories.tsx`；`preview.tsx:9–27` 目前将 `localePreference` 写死为 `"zh-Hans"` 且 `globalTypes` 只有 `theme` 没有 `locale`，同时 `conversation.stories.tsx:12–49` 等 `play` 直接以中文文案定位控件（切英文即失效）。**A1 必须同步打通 Storybook 双语维度**：在 `preview.tsx` 的 `globalTypes` 新增 `locale`（`zh-Hans` / `en`，默认 `zh-Hans`），按 `globals.locale` 同步 `localePreference` 与 `<html lang>`；将 `*.stories.tsx` 的 `play` 定位改为语言无关（优先 `#id` / `role` / `i18n.t(...)`）。`apps/desktop/src/stories/workbench/story-workspace.tsx` 复用生产 routeTree、每个挂载独立的 QueryClient 和内存 history。`story-transport.ts:28–114` 的 fixture 保存/恢复 fetch、EventSource、store 与四个存储键；部分对象有 TS 标注，但通用分支直接 `Response.json(...)`，且目前只有静态枚举场景，缺多实例 Provider 4 态、跨时段时间戳、`SelectionDivider`、HTTP 500/未知码/缺码及可控 SSE 推送。

以 `apps/desktop/src/components/workbench/providers-surface.stories.tsx:12–32,66–115` 为范本：使用真正的 health/list outputSchema 和 errorEnvelopeSchema，驱动加载、空、已有列表、刷新失败仍保留列表及恢复、详情返回焦点五种 Story。A1 将 `story-transport.ts` 演进为**可组合的 `WorkbenchFixture`（保留在 `apps/desktop/src/stories/workbench/`，不新建 `testing/` 目录，避免与 C10 禁测边界混淆）**：保留现有场景预设，同时补齐可组合原语（多实例 `ready`/`warning`/`error`/`disabled` Provider、跨时段与含 `SelectionDivider` 的线程历史、`failNext` 故障/冲突/错回执注入、`pushEvent` 可控 SSE 推送与只读 `requests` 请求记录）。受影响的每个 HTTP 响应按实际 procedure 的 outputSchema 校验（当前 85–92 行共用带 thread 的响应；真实 launch accepted 含 thread，send accepted 只有 kind、receipt），错误用 error envelope，SSE 用 threadLiveStreamEventSchema；协议入口可查 `packages/contracts/src/runtime/thread-contract.ts:110–115`。在 fixture 出口校验一次，报告 scene、方法和路径；不在组件重复造 schema。外部依赖不出网，未知场景显式报不支持，不将离线假响应混入产品入口。

**每行状态矩阵**写成“初始数据 → 用户动作/外部事件 → 可见文字、焦点及保留的数据 → 下次可做什么 → Story ID/真实路由”。通用状态取适用的默认、加载、空、错误/重试、长文本、窄屏；有不可逆动作再加拒绝、超时后重试及恢复。用固定时间/合成 ID；UI 控件执行真实 store 与查询，fixture 只改变输入，不预先写入预期结果。新页面、面板、复杂弹窗、布局重构：同一页面级 TSX 的 Story 获人工签字后再接线；小文案/间距可直通。不要按主题×视口×状态盲目穷举：一般状态看双主题，最挤的布局另查窄屏，焦点路径另做键盘往返。

### 2.3 离屏观测的能力和缺口

`scripts/ui-inspect.mjs:8–35,59–135,138–159` 支持 **Story ID 或回环实页 URL 二选一**。可用已有静态包自启临时回环服务；每个主题/视口用新 context，限制非本机请求。PNG 是最后一帧；JSON 有请求/实测主题、焦点、outline、overflow、页面/控制台错误、被拦外链；每步留 ARIA 树，顶层最终树须选 `--tree`。只支持 click/focus/press/waitText。页面打不开、Story 渲染失败、动作找不到目标是**采集失败**；退出 0 不是“视觉正确”，overflow 和错误列表也不自动裁决。由人核对画面、树、双主题、失败后能否恢复。每次用不同 `--out` 留证。

**A1 必须补齐的最小观测与夹具能力（吸收 `#156` 双语验收实战反馈）。** 现状中 `story-transport.ts:85–92` 只有固定静态场景（launch/send 固定 accepted、attempts 恒空、缺多实例 Provider 4 态与错误码注入），`ui-inspect.mjs:10–27,115–118` 仅支持 `--theme` 与 `click`/`focus`/`press`/`waitText`、每次新建 context、不输出请求载荷/存储值，且只报页面级 `overflowX`（导致窄屏截断、单行徽标折行与英文漏翻全部漏网）。若不先补齐，§2.4 的高风险分支与双语验收将必然触发止损。因此 A1 确定落地三项最小能力：**（1）将 `story-transport.ts` 升级为可组合 `WorkbenchFixture`**（保留在 `stories/workbench/`，支持多步 attempts、故障/冲突/错回执 `failNext`、可控 SSE `pushEvent` 与只读 `requests` 记录）；**（2）打通 Storybook 双语维度**（`preview.tsx` 增 `locale` globalType，`play` 去中文硬编码）；**（3）扩展 `ui:inspect` 并固化按需观测聚合入口 `pnpm ui:verify`**（新增 `--locale zh-Hans|en|both`、`--stories` 批量矩阵、`type`/`select`/`setLocale`/`reload` 动作，输出每步 `requestsDelta`、请求载荷、焦点/输入值保活与 `localStorage` 原值，并新增两类元素级只读退化指标：`locale=en` CJK 漏翻初筛配合 `data-i18n-preserve` 排除用户原文、以及 `scrollWidth > clientWidth` 截断与单行控件 `getClientRects().length > 1` 意外折行检测）。

**与 `#156` 复盘建议的明确裁剪**：不采纳另建 `apps/desktop/src/testing/` 或引入 L3 Playwright / Vitest Browser 断言套件的提议。同轮实时切语保活、500/未知码重译不重发等动态验收诉求，统一由上述 `WorkbenchFixture` + `ui:inspect`（`setLocale`/`type`/`requestsDelta` 只读原值观测）承接；词典静态校验继续由 Vite `validate-locale-resources` 构建钩子兜底；跨端语言协商纯逻辑如确需单测则归位 `packages/contracts`。仍不加通用 JS 注入、expect DSL、图像差分或常驻浏览器 CI，`pnpm ui:verify` 保持独立按需执行，不进入 `pnpm test` / `check:fast`。

### 2.4 三份前端用例的逐项退出条件与 A1 前置加固

以下文件同在 `apps/desktop/src/features/thread/__tests__/`。**先加固生产代码、补齐观测/契约承接并在同一候选版本取得经负责人核对的替代证据，再进入 A2 清退；清退是一张按实际盘点列明全部 desktop 测试文件删除权限的迁移票（若 PR #159 先合入则含第 4 个文件 `stream-replay.browser.jsx`），不是日常 4A 或前端 4B。**

**A1 加固顺序约束**：A1 阶段旧测试仍在运行且不可修改，因此抽取纯转换或协议函数时，**被旧测试导入的现有签名（如 `settleDraft(snapshot)`、`promoteDraft` 等）必须保持不变**，避免提交即红。

| 拟清退文件 / 生产所有者 | 已保护的行为 | 替代机制、前置加固与可观察的退出条件 |
|---|---|---|
| `conversation-state.test.ts:47–227`（3 例）；`conversation-state.ts:7–34` 的 `settleDraft` | A 的快照不盖 A/B 未发输入、选择或独立草稿。历史按关联 Attempt、instance、turn 的用户消息追平，或 run 已结束时只去掉 pendingMessage。已受理：queued 保留命令与输入；running 转为 pending 并清输入；WorktreeUnavailable 留文可改槽重发；成功清输入并保留选择。 | **A1 加固**：将 `settleDraft` 拆为纯转换函数 `(input, snapshot) → input`（store 写入留边界，保持旧签名兼容）。在扩展后的同构场景输入第二条，再依次注入相关/无关历史 attempts、排队、运行、终态与缺槽失败；来回切 A/B 和独立草稿。通过 `ui:inspect` 逐步读回输入框实际值、已发条目数、选择和可重发按钮；区分“旧气泡消失”与“新输入被清空”。TS 不能证明按对了线程。 |
| `draft-store.test.ts:71–255`（5 例）；`draft-store.ts` 的 `persist`、`begin`/`rollback`/`finalizePromotion`、`reconcilePromotedDrafts` | 键 `workloom:draft-sessions:v1`、模型选项记忆；同域空草稿可复用，有内容的不可替换。暂态失败冻结同一 commandId/threadId，期间不得编辑/丢弃；成功不覆盖目标线程已输入内容。AlreadyExists / commandConflict 保文、解冻并换保留的 threadId；错回执继续保文、保冻结包。刷新将 promoting 恢复 editing 但不丢 pending，列表对账完成晋升。 | **A1 加固**：将“回执是否匹配”与“`AlreadyExists` / `commandConflict` 切换保留 `threadId`”等幂等协议语义抽为纯函数迁入 `packages/contracts`，获 4B 授权后以 contracts Vitest 验证（保持桌面旧签名兼容）。在生产代码列明“可编辑 / 发送中 / 结果未知待原样重试”合法动作；保留现有 v1 盘上形状和既有 model/instance 键。用扩展后的 `story-transport` 与 `ui:inspect`（含 `reload` 与只读请求/存储读回）在同一 origin 注入失败/冲突/错回执并刷新，比对两次 launch 请求标识与载荷、同键 `localStorage` 持久值、原稿与目标线程输入，不以重新 mount 空 store 代替。 |
| `thread-index.test.ts:35–116`（5 例）；`thread-index.ts:13–29`、`packages/contracts/src/runtime/thread.ts:6–11` | 标题首个非空行、折叠空白、最多 80 个 Unicode 码点、截后去尾空白；空值为“新对话”，桌面复用同一派生函数。live git 存在且 detached 时 branch=null 优先；attached 用当前分支；只有无 git/slot 才回退匹配的历史 checkout；无项目无分支。 | **标题派生（M3 归属修正）**：`thread-index.test.ts:36–46` 实际测试的是 `packages/contracts/src/runtime/thread.ts:8–11` 的 `deriveThreadTitle`；server 现有 `runtime-store.test.ts:56,80` 未覆盖 emoji 代理对按码点截断、`\u2028`/`\u2029`/单 `\r` 换行、截断去尾空白与空白回退组合，且离线 fixture（`story-transport.ts:88`）直接返回原始 prompt 无法替代。因此在 A1 获 4B 授权后，将标题派生边界用例迁入 `packages/contracts/src/runtime/__tests__/thread.test.ts`。**上下文分支优先级**：Sidebar/线程页复用同一 `firstContext`，在同构场景分别给“当前分支 / detached / 无 git / 无 slot / 无项目”读回标签，确认旧分支不冒充当前分支。 |

建议把轨迹按三个行为族挂在已有工作台 Story 入口，而非为 13 个 it 克隆 13 个页面。以“旧断言 → 哪个观察点能看到相反结果 → 实测与签字”逐行销账；用合成数据记录必要的 DOM value、请求、回执、存储值，ARIA 树看不见的字段不能留空。任一高风险分支未读回，保留对应旧文件并推迟硬门禁切换，不设永久白名单。

## 3. 后端与核心：保留可确定判错的最小集合

### 四个准入边界、四个禁区

| 可进 4B 的边界 | 合格证据 |
|---|---|
| ① 进程间线协议 | 给实际 decoder/handler 输入固定报文，分别验证缺省、非法、兼容变体；检查某个错误只拒绝其请求。优先放在唯一拥有语义的包，消费侧只验接线差异。 |
| ② Provider 子进程 stdio / 协议生命周期 | 真实 Node peer 验初始化、关闭、异常退出与 stderr；受控字节流验 UTF-8 拆包、乱序响应、未决请求及取消后迟到帧。标明真实管道与模拟对端分别证明什么。 |
| ③ SQLite 迁移及状态机约束 | 在一次性目录使用生产迁移；合法行可写，单一非法变体被目标 CHECK 拒绝；竞争者使用独立连接，重开后读业务状态。TS 类型、内存数组或 ORM 构造均不能代替。 |
| ④ 运行时并发 / 流分发，以及同等后果的治理决策 | 用 Deferred、队列、虚拟钟或明确 ack 确定交错；证实 lease 唯一、取消回收、terminal 前齐帧、快照/通知隔离。治理脚本只断言公开决策，如未验证不得推进、未合并不得清理。 |

不接纳：**(1)** getter、无行为类型、只断言 mock 返回设定值；**(2)** 用 sleep 猜竞争结果、失败自动重试掩盖不稳定（等待就绪用事件或有界条件，超时只报错）；**(3)** 平行实现第二套 Host/SQLite/执行调度器来验证自己；**(4)** 浏览器启动、联网 Provider、个人凭据或重型 Playwright 脚本进入 `pnpm test`。纯内存 Effect 用 `it.effect`，需要真实进程/墙钟才用 `it.live`；普通确定性 TS 可用 Vitest 原生 it。没有 TDD、行覆盖率或每包最低用例数指标。

### 现有确定性核心盘点

根 `vitest.config.mts:3–18` 的项目选择才定义“全仓套件”：不计 dist、参考仓、技能自身测试。主仓源码清单为 desktop 3 份 Vitest 单测（另含 PR #159 合入的 `stream-replay.browser.jsx`）、server 15、scripts 2、两个共享包各 0；主仓 #149 的 `docs/dev-plan/archive/2026-11-30-issue-149-workbench-i18n/PLAN.md:72–74` 记录曾通过 20 文件/150 例。仅退出前述 3+5+5 例，静态推算是 **17 文件/137 例**；不是实跑成绩，也不是以后的配额。

| 实际目录 | 现有文件（每个名称均含完整后缀） | 保留的业务边界 |
|---|---|---|
| `apps/server/src/providers/codex/__tests__/` | `app-server-client.test.ts`、`app-server-client.stdio.test.ts` | 并发请求归属、拆帧/错误隔离；真实 Node 管道握手、退出与作用域关闭。 |
| 同上 | `codex-adapter.lifecycle.test.ts`、`codex-adapter.requests.test.ts`、`codex-adapter.snapshot.test.ts` | 会话建连/退出、审批与用户输入/去重、历史与订阅隔离；snapshot 指业务快照，不是 UI golden。 |
| 同上 | `codex-adapter.turns.test.ts`、`codex-adapter.v2-features.test.ts`、`codex-driver.test.ts` | turn 开始/终态乱序、流内容；v2 输入分段/事件；driver 配置错误、实例装配与禁用行为。 |
| `apps/server/src/providers/__tests__/` | `driver-registry.test.ts` | 配置交给正确 driver，解析错误映射。 |
| `apps/server/src/runtime/__tests__/` | `policy-resolver.test.ts`、`session-manager.test.ts`、`run-executor.test.ts`、`live-stream-hub.test.ts` | 只读权限上限、同线程锁与回收、租约/迟到 Attempt、合帧/终态顺序与 64 KiB UTF-8 尾部。 |
| `apps/server/src/persistence/runtime/__tests__/` | `runtime-store.test.ts`、`execution-store.test.ts` | launch/send 幂等与冲突；多连接抢占、迁移、崩溃恢复、坏行。 |
| `scripts/__tests__/` | `flow-and-delivery.test.mjs`、`sync-progress.test.mjs` | 分支/投递/合并清理决策、进度不能跨越未验证状态。 |

`packages/{contracts,provider-core}` 各有 `package.json`、`vitest.config.ts`（项目名 contracts / provider-core）、`src/index.ts`；package test 都允许空套件。contracts 的运行时依赖是 zod 与 @orpc/contract；provider-core 依赖 contracts 和 effect。保留两项目作真实需求的入口，不为消除“0”造测试。现有 17 个文件是迁移保持集，不是每条现有断言都有资格再扩一层。

**执行预算（提案，不是当前测量）**：Node 24、固定 lockfile、依赖已就绪，同等级 Linux runner 上根 `pnpm test` 墙钟中位目标 ≤10 s，连续同版本结果一致；安装、全量 build、Storybook 与现场取证单独计时。第一张迁移票记录候选及对照版本各 3 次退出码、耗时、中位数和最慢文件；无重试。首轮高于目标不改成宽松断言或跳过用例：先区分 runner 启动、I/O、真实进程与无效等待，再决定预算或拆开昂贵诊断。预算先作评审信号，不作共享 CI 的硬超时。

## 4. 在途单如何衔接

### #150 / PR #159：已完成原样合入，待 A2 清退 JSX 并归档 PLAN

**进展（2026-12-01）**：[PR #159](https://github.com/cacayue/workloom/pull/159) 已于 `57c24c0d` 原样合入 `milestone/m1.3`，原 `.worktrees/thread-stream-replay` 已清理，相关文件现位于主仓。修复在 `apps/desktop/src/features/thread/use-thread-stream.ts:7–59`：effect 清理先置 disposed 再 close；过期订阅的消息、error、open 都不得更新或刷新新线程。**保留这个生产修复**；仅按 threadId 过滤新帧不足以防止旧连接的 error 清空 B，或旧 open 多刷新一次。

1. **后续处置（A2 统一清退，不强迁整套独立驱动）。** 生产修复已随 PR #159 落地 `milestone/m1.3`。待进入 A2 一次性切换时，将主仓中的 `apps/desktop/src/features/thread/__tests__/stream-replay.browser.jsx` 列入 A2 的全量盘点删除授权一并清除；同时将 `docs/dev-plan/active/2026-11-30-issue-150-thread-stream-replay/replay.mjs` 随 PLAN 归档并标注为历史证据（明确注明其第 85 行对旧 JSX 的动态导入随之失效，不再作为可运行入口）。不为此一次性修复新建根驱动脚本 `scripts/inspect-thread-stream.mjs`、诊断回调包装层或双跑编排，避免违背“只补观察不到的东西”原则。
2. **可选的最小复查场景。** 若后续确需持续观测“切线程后迟到帧隔离”，仅在 `story-transport.ts` 现有的事件源夹具上补一个最小“迟到帧”场景即可（通过 A1 扩展后的 `story-transport` + `ui:inspect` 观察 B 的正文与通知不受污染），不单独维护第二套回放脚本。
3. **证据口径。** 原 `docs/dev-plan/active/2026-11-30-issue-150-thread-stream-replay/PLAN.md:36–51` 已记载在 `3d7719d3` 的历史回放、Hub 4/4 与真实断网读回，保留为该次修复的归档证据；跨层回放留在 `scripts/` 或 `docs/` 本身不与 desktop 护栏冲突，冲突仅来自置于 `apps/desktop/**/__tests__/` 的 JSX 文件。

### #160：一次真实装配，加一组精确的数据库拒绝证据

依据 `.worktrees/host-determinism/docs/dev-plan/active/2026-11-30-issue-160-host-determinism/PLAN.md:14–22`，当前是计划，实施/测试尚待 4B 文件与操作授权。它无需等待 desktop 清退，也不接手 #150，可随时并行。将范围精简控制在：

- **时间输入点。** `apps/server/src/runtime/runtime-host.ts:22–28,52–78,143–145` 当前闭包内取 `now`，而 `apps/server/src/runtime/run-executor.ts:683` 已支持 `options.now`。**直接复用 Effect 内建 `Clock`（`it.effect` 自带 `TestClock`）从现有 Layer 装配提供时间，不新建独立时间服务**，仅改 `runtime-host.ts:22` 处取时入口并保留生产墙钟默认行为（符合 ADR 0008 纯 TS 用例、时间从 Layer 注入的约定）。复用真实 RuntimeStores、Registry、循环与 finalizer，**单次运行**核对落库时间等于注入时间、终态与事件顺序正确、关闭后无残留订阅或复用状态（去掉“双库跑两遍、按角色配对 ID”的过度设计；仅当真实出现不确定性时再加）。不发展全进程“万能虚拟时钟”。
- **实际约束。** 比对 `apps/server/src/persistence/runtime/schema.ts:106–118` 和 `apps/server/drizzle/20261126032116_runtime_initial/migration.sql:29–31`；走完整生产迁移后先写合法父行和合法 Attempt，**复用 `apps/server/src/persistence/runtime/__tests__/execution-store.test.ts:402–411` 已有的 `expectCheckFailure` 助手**。合法 release 对照**必须使用 `possiblyDelivered`** 并带成对释放值与 loss（`notSent` 本身不允许 `lost_at`，拿它作底会误命中 `dispatch_evidence`）；反例保持 release 成对、去掉整对 loss，须命中 **release_after_loss** 而非 release_pair/loss_pair。对 `notSent` 与 `rejected` 各以合法 `decided_at + error_message` 起步，分别缺决定时间、缺错误消息、加成对 loss、加 `provider_turn_id`，每次只破坏一个语义条件，须命中 **dispatch_evidence**。核对事务失败后的实际行；任何泛化“抛异常”都不能算通过。不为了验证而更改 SQL 或生产约束。
- **C19+ 是条件项。** Desktop 反转沿用 C9/C10，不占 C19。记录真实绕过 Host 时间边界的位置、会漏掉的业务行为和合法对照（生产默认取时、日志/工具耗时等）；合入前复核空闲编号。只有能窄到模块与调用语义、在隔离反例失败而合法对照通过时才加规则；没有反例就明确“不立规则”，绝不全仓禁 Date.now/new Date。数据库约束不改用 lint 代验。

## 5. 基础设施与指引：一个原子切换点

下表是拟实施差量。根脚本、包配置、锁文件、快检路由和规则必须在**同一可合入候选**一致；只删测试或只删 Vitest project 都不完整。

| 路径（仓库根相对） | 改动与验收 |
|---|---|
| `docs/decisions/0012-*.md`、`docs/architecture/01-technology-stack.md:25,51,130` | **先立 ADR 0012**（注明 `amends 01-technology-stack.md`），正式裁决“desktop 不设自动化断言套件（即使用户授权也不在 desktop 写测试），改以静态护栏 + 同构 Story + `ui:inspect` + 实页验收替代；核心包保留精简 Vitest”。同步修订 `01-technology-stack.md` 第 25、51、130 行中“全仓统一采用 Vitest / Web 包配置单元与浏览器测试”的表述，作为根 `AGENTS.md`、handbook 与各 Skill 的裁决依据。 |
| `scripts/check-repo-conventions.mjs` | 按 §2.1 将 C9/C10 对 desktop 特判（C10 用 `git ls-files -co --exclude-standard -- apps/desktop`，`storybook/test` 按导入名封禁断言/替身入口，manifest 与 `.storybook/main.ts` 禁 `@storybook/addon-vitest`/`@storybook/test-runner`）；其它包保持现有 C9/C10 和生产禁导 testkit。**C4 不动**（新 C10 的 runner 配置禁令已覆盖）。抽取 C9/C10 判定逻辑为纯函数供 `scripts/__tests__/` 回归。违规携带路径、规则号、可检索 Guidance。 |
| `apps/desktop/package.json`、`apps/desktop/vite.config.ts`、`pnpm-lock.yaml` | 移除 desktop 的 test 脚本和直接 vitest devDependency；defineConfig 从 `vite` 导入、删 test 配置。保留 React/Tailwind、alias、/healthz 与 /api 代理及 #149 的 validate-locale-resources buildStart。用仓库 pnpm 同步锁文件，验证 desktop importer 不再直接依赖 vitest，其他包和根的声明有效；不手删传递依赖。 |
| `vitest.config.mts:5–16`、`package.json:16–34`、`pnpm-workspace.yaml:16–17`、`.github/workflows/ci.yml:12–21` | 根 projects 仅去 desktop，保留 server、contracts、provider-core、scripts（仅收 `scripts/__tests__` 下的 `test.mjs`）；保留根 vitest、playwright-core、两项 Vitest catalog 和 `test: vitest run`。**将 `pnpm storybook:build` 纳入 `check` 或 CI**（不启浏览器、成本低，补齐前端撤测后 Story 构建无自动护栏的缺口）。不将浏览器/Storybook 塞入 Vitest，也不把构建等同 UI 人工通过。 |
| `scripts/flow-context.mjs:161–171,201–229`、`scripts/check-fast.mjs:25–40` | 在 `testTargets` 的唯一生产点**从各包 manifest 推导**（是否有含 vitest 的 `test` 脚本），与反转后的 C9 共用同一依据，不写死 `desktop`（现有 scripts 测试未断言 `testTargets`，不牵动测试文件）；不改 directPackages、lintFiles、cascadePackages、风险轨道或消费包类型检查。快检仅消费这些目标，继续 conventions、变更 lint、类型、拓扑 Knip、Guidance 和 scripts project。对照 `pnpm flow --json`：仅 desktop → 仍有 desktop 类型目标、零测试目标；desktop+server → server 保留；contracts → 消费者级联类型检查及 PR 全量核心套件；scripts mjs → scripts project。不要以 `--passWithNoTests` 掩盖误路由。 |
| `knip.jsonc:9–53`、`scripts/check-knip.mjs`、`apps/desktop/src/features/thread/{conversation-state.ts:7,thread-index.ts:17}` | 当前 desktop 依赖 vitest 使 Knip 插件自动以测试文件为入口；撤测后 `conversation-state.ts:7` 的 `settleDraft`（内部第 59 行调用）与 `thread-index.ts:17` 的 `resolveThreadContext`（内部第 118 行调用）会被报未使用导出（`knip.jsonc` 未开 `ignoreExportsUsedInFile`）。**A2 必须对这两处去掉 `export`（不可删除函数本身）**。保留 main、CSS、Vite 及 Storybook 实际发现的入口，仅在误报时精确登记 `.storybook/main.ts`、`.storybook/preview.tsx`、`src/**/*.stories.tsx`；不忽略整个 scripts 或 desktop；保留 stdio 动态 peer 与生成协议的已有窄例外。 |
| `AGENTS.md`、`apps/AGENTS.md:7`、`packages/AGENTS.md`、`docs/handbook/standards/engineering-and-writing.md#测试编写边界` | 引用 ADR 0012，将“有授权就可以写测试”改为先判目录再判授权，并修正 `apps/AGENTS.md:7`“测试统一使用 Vitest”的表述。Desktop 固定 4A（规则文案统一使用“**desktop 不设自动化断言套件**”，不用“零测试”口号，避免与 `docs/architecture/02-runtime-and-providers.md:88` 已定义的失败状态冲突）；前端 Bug 也不能借 TDD 新增测试。核心默认 4A，4B 需高危边界、Issue 或本轮授权列明文件/操作/行为。清退票一次性授权按实际盘点指名删除 desktop 下全部 `__tests__/` 与 `*.test|spec.*`，不能作为前例。 |
| `.agents/skills/workloom-guide/SKILL.md:26–29,48–55` 及 `flows/testing-and-verify.md:7–44`（相对同目录） | 改导航图、授权表和 4B 浏览器分流：将 `testing-and-verify.md` 4B 表中的 TDD 与 `playwright-skill` 两行明确限定为“仅核心包”；前端以 4A 运行静态/观测、真实验收；全栈票按路径分别授权，不把后端 4B 传递给前端。UI 制作 Story 属设计/开发授权，单说“验证”不授权写 Story。 |
| `.agents/skills/workloom/workloom-ui-design/SKILL.md`、`workloom-frontend/SKILL.md` 及 `workloom-frontend/references/frontend-ui.md:31,50`（后两项相对 `.agents/skills/workloom/`） | UI 保留矩阵、同构页面、人工签字；Dev 保留静态 → Story → 双主题真实页，**删除 `frontend-ui.md:31` 的浏览器模式表述**。旧版 v1 数据与重连场景要求同一用户操作的前后读回。 |
| `.agents/skills/workloom/workloom-test/SKILL.md:14`、`.agents/skills/workloom/workloom-toolchain/references/vitest.md` | 4B 只对 §3 四类核心边界；将 `workloom-test/SKILL.md:14` 的“用户操作走 Playwright”改为“用 `ui:inspect` 观测，不写 spec”；不再笼统要求所有新逻辑定向测试，不为 desktop 生成 Playwright spec。保留真实 Provider、受控 peer 和跨层观察证据的区别。 |
| `.agents/skills/workloom/guidance/framework/desktop-design-tokens-and-stories.md`；同 guidance 下 `engineering/deterministic-tests.md`、`engineering/test-organization-and-testkits.md`、`engineering/branch-and-fast-verify.md`；`apps/desktop/.storybook/README.md` | 更新既有卡而非新增重复规则：前端禁入路径、fixture 校验范例、状态转换与观测命令；后端准入、确定性时间、testkit 的适用域与快检目标。检查 lint 对 Vitest 的说明（`.oxlintrc.json`），仅调整适用范围或误导文案，不禁合法根工具。执行 guidance validate、skills:check 并按仓库同步流程处理实际索引差量。 |

## 6. Feature 验证 SOP

命令均从对应工作区根运行；先 `pnpm flow` 确认轨道。以下 UI 示例可直接运行，业务票以离线包 index.json 中本次改动的真实 Story ID 替换。每个 PR 的全量收口只执行一次 `pnpm run check && pnpm test`；共享包变更不能仅靠 vitest related。遇到失败保留首个实际输入和原因，未运行与通过分列。

**UI**（4A）。先有受影响状态与可见结果；新布局先签 Story，再接线。静态与场景示例如下：

```sh
pnpm tokens:check && pnpm run check:fast
pnpm storybook:build
pnpm ui:inspect --story workbench-providers-surface--ready --snap --tree \
  --viewport 1440x900,400x900 --out .local/ui-inspect/provider-ready
pnpm ui:inspect --story workbench-providers-surface--detail-return-focus --snap --tree \
  --script '[{"action":"focus","selector":"#provider-card-codex"},{"action":"press","key":"Enter"},{"action":"press","key":"Enter"}]' \
  --out .local/ui-inspect/provider-focus
```

对输出的 Orca Dark/T3 Light PNG、每步焦点及错误列表做实际判读；Accessibility 面板可用 `pnpm storybook:preview` 核对。在获准的主仓集成环境用真实路由连真实 Host，完成同一关键动作，查最终可见状态/持久结果。可用 `pnpm ui:inspect --url "$LOCAL_PAGE_URL" --snap --tree --out .local/ui-inspect/real-page` 补实页取证（变量为已确认的回环 HTTP(S) 路由）；不能用 fresh context 补造原会话的持久化证据。缺 Host、无授权数据或未签字，单列所缺一层及恢复条件；不在子 worktree 私启共享 dev 服务。

**后端 / 核心**（4A 运行已有；4B 仅写获准用例）。先写出实际入口、交错事件、需要读回的对象和应拒绝的反例，再执行。按改动选已有文件，例如：

```sh
pnpm run check:fast
pnpm exec vitest run apps/server/src/runtime/__tests__/live-stream-hub.test.ts
# 若改动为治理脚本，改选：
pnpm exec vitest run --project scripts
```

协议报同一请求/响应或错误码；stdio 报握手、退出和释放；DB 报迁移、合法行、指定约束及失败后行状态；并发报事件顺序及订阅/lease 释放。空包的 passWithNoTests 不报告为覆盖。

**全栈**。沿一个合成 threadId/commandId 跟到 UI → HTTP/SSE → Host → SQLite → UI。先做此次变更涉及的定向核心检查，再按 UI 流程构建、观察同构场景并连接实页；如涉及流重连/迟到帧，通过扩展后的 `story-transport` 场景观测受控帧并在实页验收真实断线重连（原 #150 的 `replay.mjs` 随 PLAN 归档为历史证据，不另建常驻脚本）。分三栏写“受控场景读回 / 真实 Host 与实页读回 / 人工体验与签字”；不要把同一个模拟轨迹抄三遍。

**交付证据模板**（按适用层填写；人工签字需署名与候选版本）：

```text
候选：Issue / commit / 工作区；受影响契约、路由或 Story ID：
输入：隔离数据与初态 → 操作/事件顺序 → 预期业务结果：
静态与核心：实际命令、测试项目/文件、结果与耗时；关键响应/约束/终态：
浏览器：Story 或真实 Host、主题/视口、操作前后读回、证据位置：
验收：人工结论、签字版本、UI 偏离；失败/未验项 → 影响、负责人、恢复条件：
```

## 7. 分阶段立单：每步合入后 `check && test` 独立全绿

| 顺序与建议票 / 负责人 | 依赖、可验收结果 | 止损点 |
|---|---|---|
| **1. ADR 0012（纯文档）**（已完成 · [PR #163](https://github.com/cacayue/workloom/pull/163) @ `856ae91a`） | 已新增 `docs/decisions/0012-desktop-verification-without-test-suite.md`（`amends 01-technology-stack.md`）、落盘本 RFC 并同步修订 `docs/architecture/01-technology-stack.md:25,51,130`，确立“desktop 不设自动化断言套件”裁决依据。 | 已合入 `milestone/m1.3`。 |
| **2. #159 原样合入（#150）**（已完成 · [PR #159](https://github.com/cacayue/workloom/pull/159) @ `57c24c0d`） | 已原样合入 PR #159 保留 `use-thread-stream.ts` 的 `disposed` 修复，并清理 `.worktrees/thread-stream-replay`；`stream-replay.browser.jsx` 留待步骤 4 统一清退，`replay.mjs` 随后随 PLAN 归档为历史证据。 | 已合入 `milestone/m1.3`。 |
| **3. 阶段 1 · 直接清退与单一入口切换**（工具链负责人，UI/Host 核对边界） | 避免过渡期双入口并存：取得指名删除授权后，一次性清退 `apps/desktop` 全部 4 个测试文件（3 份 Vitest + `stream-replay.browser.jsx`）、两处去 `export`（`settleDraft` / `resolveThreadContext`）、移除 desktop Vitest 依赖/脚本/配置与根 project、反转 C9/C10（判定抽纯函数回归）、`pnpm storybook:build` 进 `check`/CI、`flow-context` 按 manifest 推导、同步 `AGENTS.md`/`$workloom-guide`/Skill，并将 `#150` `replay.mjs` 随 PLAN 归档。 | `check:knip` 报未使用导出、Story 构建退化、快检仍调 desktop Vitest 或核心套件回归失败，立即停止合入，不用 skip/ignore 绕过。 |
| **4. 阶段 2 · OpenCode-rune 式按需观测底座与契约归位**（Desktop / UI + Contracts 负责人） | 紧随阶段 1 补强唯一前端观测入口：打通 Storybook 双语维度（`preview.tsx` 增 `locale`、`play` 语言无关）；将 `story-transport.ts` 升级为可组合 `WorkbenchFixture`（留在 `stories/workbench/`）；升级 `ui:inspect`（`--locale`/`--stories`/`type`/`select`/`setLocale`/`reload`、`requestsDelta` 与 `localStorage` 读回、CJK 漏翻初筛与窄屏截断/折行只读指标）并提供 `pnpm ui:verify`；获 4B 授权后将 `deriveThreadTitle` 边界用例及晋升幂等协议纯函数归位 `packages/contracts` Vitest，并将 `settleDraft` 拆为纯转换函数。 | 关键交互（冻结请求、重载恢复、切语保活）仍无法通过 `ui:inspect` 稳定读回前，不宣称底座补强结单。 |
| **5. #160 · Host 确定性（可随时并行）**（Host/持久化负责人） | 只依赖自身 4B 授权，与步骤 1–4 解耦，合并时核对规则编号。复用 Effect `Clock`（改 `runtime-host.ts:22`）单次运行核对落库时间与关闭清理；复用 `expectCheckFailure`，以 `possiblyDelivered` 作 release 合法对照分别命中 `release_after_loss` 与 `dispatch_evidence`；C19+ 仅在有精确反例时成立。将新增文件/用例与 A2 纯清退净额分开报。 | 真实库不拒绝或拒绝原因错误，先定位迁移/构造差异；没有到达生产装配就不能结单。 |
| **6. 首个按方案 A 交付的 Feature**（该票负责人） | 复用 §6 模板检验分流：UI 仅 4A、全栈分别签核心与实页。沿现有 PR 流程采集耗时和一次可复查现场，不另设平台。 | 出现漏检先复盘哪个可见行为/核心不变量无人负责；不自动重建前端测试栈，也不静默降低验收口径。 |

最终验收口径：**desktop 不设自动化断言套件（测试入口和依赖确实为零），且曾由旧用例保护的行为均有可重复观察的所有者或已归位 `packages/contracts`；核心套件可以不启浏览器、不接外网，在真实协议、迁移和并发边界给出明确结论。** 这两件事必须同时成立。
