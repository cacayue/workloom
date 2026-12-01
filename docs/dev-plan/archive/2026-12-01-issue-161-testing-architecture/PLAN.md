---
type: dev-plan
created_at: 2026-12-01
updated_at: 2026-12-01
task_type: 测试架构治理
status: archived
issue: 161
milestone: Governance
track: foundation
code_status: merged
verify_status: pending
prs: [159, 163, 164, 166, 167]
---
# Workloom 测试与验证架构完善实施计划（方案 A）

所属 [Issue #161](https://github.com/cacayue/workloom/issues/161)。当前基线：`milestone/m1.3 @ 57c24c0d`。上游裁决见 [ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md)，完整设计与边界见 [跨模块测试与验证架构 RFC](../../../rfcs/2026-12-01-testing-and-verification-architecture.md)。

## 目标与授权边界

- **目标**：在不降低回归防线的前提下，按“**Desktop 不设自动化断言套件 + 后端与核心包保留精简确定性 Vitest**”完成底座升级、旧测试安全退场、静态门禁反转与规则同步；每步合入后 `pnpm run check && pnpm test` 均独立全绿。
- **已完成（阶段 0）**：
  - 步骤 1：[PR #163](https://github.com/cacayue/workloom/pull/163)（`856ae91a`）已合入 ADR 0012、跨模块 RFC 与 [技术栈文档](../../../architecture/01-technology-stack.md) 修订。
  - 步骤 2：[PR #159](https://github.com/cacayue/workloom/pull/159)（`57c24c0d`）已原样合入 `#150` 的 [use-thread-stream.ts](../../../../apps/desktop/src/features/thread/use-thread-stream.ts) `disposed` 修复，并清理 `.worktrees/thread-stream-replay`。
- **明确不包含**：不引入 L3 Playwright / Vitest Browser 前端断言套件；不新建 `apps/desktop/src/testing/`；不照搬 `opencode-rune` 的 `cursor-allow.mjs` 白名单、111 Story 配额或全仓禁测；非 TSX 行数与目录宽度限制按反例驱动后置。
- **授权闸门**：
  - **阶段 1（先清退并统一单一入口）**：删除 `apps/desktop` 全部 4 个旧测试文件须先取得**指名删除授权**；在 `scripts/__tests__/` 新增 C9/C10 纯函数回归用例前须取得 **4B 授权**；
  - **阶段 2（补强 OpenCode-rune 式按需观测底座与契约归位）**：向 `packages/contracts` 迁入/新增 Vitest 用例须先取得 **4B 测试授权**；
  - `#160` 实施与写测按自身 Issue 授权独立推进。

## 有序实施步骤

### 阶段 1：直接清退 desktop 旧测试并完成单一入口切换（优先执行）

为避免过渡期同时维护“desktop Vitest + 离屏观测”两套入口，先在单一可合入候选中完成原子清退与门禁切换，统一收口到 OpenCode-rune 形式的离屏观测入口：

1. **清退 `apps/desktop` 测试栈与消除 Knip 导出（需指名删除授权）**
   - **改动对象**：删除 `apps/desktop/src/features/thread/__tests__/` 下全部 4 个文件（`conversation-state.test.ts`、`draft-store.test.ts`、`thread-index.test.ts`、`stream-replay.browser.jsx`）；移除 [apps/desktop/package.json](../../../../apps/desktop/package.json) 的 `test` 脚本与直接 `vitest` 依赖、[apps/desktop/vite.config.ts](../../../../apps/desktop/vite.config.ts) 的 test 配置、根 [vitest.config.mts](../../../../vitest.config.mts) 的 desktop project，同步 `pnpm-lock.yaml`；对 [conversation-state.ts](../../../../apps/desktop/src/features/thread/conversation-state.ts)（第 7 行 `settleDraft`）与 [thread-index.ts](../../../../apps/desktop/src/features/thread/thread-index.ts)（第 17 行 `resolveThreadContext`）**去掉 `export`**（保留函数本体）；将 `#150` 的 [replay.mjs](../../active/2026-11-30-issue-150-thread-stream-replay/replay.mjs) 随 PLAN 归档标注为历史证据（注明第 85 行动态导入失效）。
2. **反转 C9/C10 静态护栏、更新快检推导与接入 `storybook:build`**
   - **改动对象**：[check-repo-conventions.mjs](../../../../scripts/check-repo-conventions.mjs)、[flow-context.mjs](../../../../scripts/flow-context.mjs)、[check-fast.mjs](../../../../scripts/check-fast.mjs)、根 [package.json](../../../../package.json)、[.github/workflows/ci.yml](../../../../.github/workflows/ci.yml)（及获 4B 授权后在 `scripts/__tests__/` 补 C9/C10 纯函数回归用例）。
   - **动作**：C9 禁 desktop 测试依赖/脚本及 manifest/`.storybook/main.ts` 中 `@storybook/addon-vitest`、`@storybook/test-runner`；C10 用 `git ls-files -co --exclude-standard -- apps/desktop` 扫一方文件，对 `storybook/test` 按 AST 导入名封禁 `expect`/`fn`/`spyOn`/`mocked`（保留 `userEvent`/`within`/`waitForElementToBeRemoved`）；**C4 不动**；抽取 C9/C10 判定逻辑为纯函数；`flow-context.mjs` 改为从包 manifest 推导 `testTargets`；将 `pnpm storybook:build` 纳入 `check` 或 CI。
3. **同步规则、手册与 `$workloom-guide` 资产**
   - **改动对象**：根 [AGENTS.md](../../../../AGENTS.md)、[apps/AGENTS.md](../../../../apps/AGENTS.md)、[packages/AGENTS.md](../../../../packages/AGENTS.md)、[engineering-and-writing.md](../../../handbook/standards/engineering-and-writing.md)（并入 RFC §6 SOP）、[workloom-guide/SKILL.md](../../../../.agents/skills/workloom-guide/SKILL.md)、[testing-and-verify.md](../../../../.agents/skills/workloom-guide/flows/testing-and-verify.md)（4B 表的 `tdd` 与 `playwright-skill` 限定为仅核心包）、[workloom-test/SKILL.md](../../../../.agents/skills/workloom/workloom-test/SKILL.md)、[frontend-ui.md](../../../../.agents/skills/workloom/workloom-frontend/references/frontend-ui.md) 及对应 guidance 卡片。规则文案统一使用“**desktop 不设自动化断言套件**”。
4. **验证与止损**
   - **验证**：`pnpm flow --json`（验证仅 desktop 变更时零测试目标、有类型目标）、C9/C10 正反演练与回归用例、`pnpm storybook:build`、`pnpm run check && pnpm test`（含 `check:knip`、`guidance validate`、`skills:check`）全绿，并记录 3 次连续 `pnpm test` 耗时中位数。
   - **回退/止损**：若 `check:knip` 报未使用导出、Story 构建退化、快检仍路由 desktop Vitest 或任一核心测试失败，停止合入，绝不用 `skip`/`ignore`/空测试绕过。

### 阶段 2：补强 OpenCode-rune 式按需观测底座与契约归位

紧随阶段 1，在唯一前端观测入口上补齐双语、可组合夹具与元素级观测能力，并将跨端纯逻辑归位 `packages/contracts`：

1. **打通 Storybook 双语维度**
   - **改动对象**：[preview.tsx](../../../../apps/desktop/.storybook/preview.tsx)、[conversation.stories.tsx](../../../../apps/desktop/src/components/workbench/conversation.stories.tsx) 及其他含中文硬编码定位的 `*.stories.tsx`。
   - **动作**：在 `preview.tsx` 的 `globalTypes` 新增 `locale`（`zh-Hans` / `en`，默认 `zh-Hans`），按 `globals.locale` 同步 `useUiStore.localePreference` 与 `<html lang>`；将 `*.stories.tsx` 的 `play` 定位改为语言无关（优先 `#id` / `role` / `i18n.t(...)`）。
   - **验证**：`pnpm storybook:build`，并对关键 Story 分别以 `zh-Hans` 与 `en` 渲染确认无定位失败。
2. **升级 `story-transport.ts` 为可组合 `WorkbenchFixture`**
   - **改动对象**：[story-transport.ts](../../../../apps/desktop/src/stories/workbench/story-transport.ts)（**保留在 `apps/desktop/src/stories/workbench/`**，不建 `testing/`）。
   - **动作**：保留现有 10 个场景预设，补充可组合原语：多实例 Provider 4 态（`ready`/`warning`/`error`/`disabled`）、跨时段与含 `SelectionDivider` 历史、`failNext`（500/未知码/缺码/`AlreadyExists`/`commandConflict`/错回执）、`pushEvent`（可控 SSE）、多步 `attempts` 与只读 `requests` 记录；出口按 `packages/contracts` 真实 `outputSchema` / `errorEnvelopeSchema` / `threadLiveStreamEventSchema` 校验。
   - **验证**：`pnpm run check:fast && pnpm storybook:build`。
3. **升级 `ui:inspect` 并固化按需观测入口 `pnpm ui:verify`**
   - **改动对象**：[scripts/ui-inspect.mjs](../../../../scripts/ui-inspect.mjs)、根 [package.json](../../../../package.json)。
   - **动作**：新增 `--locale zh-Hans|en|both`、`--stories` 批量矩阵、`type`/`select`/`setLocale`/`reload`（保活同 origin/context）动作；输出每步 `requestsDelta`、请求载荷、焦点/输入值保活与 `localStorage` 原值；新增两类元素级只读退化指标（`locale=en` CJK 漏翻初筛配合 `data-i18n-preserve` 排除用户原文；窄屏 `scrollWidth > clientWidth` 截断与单行控件 `getClientRects().length > 1` 意外折行检测）；提供独立按需聚合入口 `pnpm ui:verify`（不进入 `pnpm test` / `check:fast`）。
   - **验证**：运行 `pnpm ui:verify` 对双主题 × 双语 × 窄屏产出聚合 JSON 与截图，确认零工具异常且原值可读。
4. **跨端契约用例归位与生产状态加固（需 4B 授权）**
   - **改动对象**：[conversation-state.ts](../../../../apps/desktop/src/features/thread/conversation-state.ts)、[draft-store.ts](../../../../apps/desktop/src/features/thread/draft-store.ts)、[thread.ts](../../../../packages/contracts/src/runtime/thread.ts)，新增 `packages/contracts/src/runtime/__tests__/thread.test.ts` 及晋升幂等纯函数用例。
   - **动作**：将 `deriveThreadTitle` 边界用例（emoji 代理对、`\u2028`/`\u2029`/单 `\r`、截断去尾空白、空白回退）与晋升幂等协议纯函数（回执匹配、`AlreadyExists`/`commandConflict` 切换保留 `threadId`）归位 `packages/contracts` Vitest；将 `settleDraft` 拆为纯转换函数 `(input, snapshot) → input`（store 写入留边界）。
   - **验证**：`pnpm run check && pnpm test` 与 `pnpm ui:verify` 双主题双语矩阵复核。

### 并行阶段 · #160：Host 确定性核心补强（与 A1/A2 解耦）

按 [Issue #160](https://github.com/cacayue/workloom/issues/160) 独立推进（`.worktrees/host-determinism`），可随时并行合入：
- **时间边界**：直接复用 Effect 内建 `Clock`（`it.effect` 自带 `TestClock`），仅改 `apps/server/src/runtime/runtime-host.ts:22` 取时入口，单次运行核对落库时间等于注入时间且关闭后无残留订阅。
- **SQLite CHECK 约束**：走完整生产迁移，复用 `execution-store.test.ts:402–411` 已有的 `expectCheckFailure` 助手；`release_after_loss` 合法对照必须使用 `possiblyDelivered`；对 `notSent` / `rejected` 逐一破坏单一条件精确命中 `dispatch_evidence`。
- **C19+**：仅在存在真实绕过反例且可机械判定时才新增，合入前核对空闲编号。

## 验收与 Test Selection

| 阶段 | 内环检查 | 合入全量门禁 | 浏览器 / 人工验收 |
| --- | --- | --- | --- |
| 本计划与 RFC 更新 | `pnpm run check:fast` | `pnpm run check && pnpm test` | 相对链接零断链 |
| 阶段 1（直接清退与单一入口切换） | `pnpm run check:fast` + `pnpm flow --json` | `pnpm run check && pnpm test`（含 `storybook:build`） | C9/C10 正反演练 + 3 次 `pnpm test` 预算基线 |
| 阶段 2（观测底座补强与契约归位） | `pnpm run check:fast` + `pnpm storybook:build` | `pnpm run check && pnpm test` | `pnpm ui:verify` 双主题双语矩阵复核 |
| #160（并行） | `pnpm run check:fast` + 定向 server Vitest | `pnpm run check && pnpm test` | 纯核心无浏览器 |

## 坐标与证据

- 总追踪 Issue：[Issue #161](https://github.com/cacayue/workloom/issues/161)
- 上游决策与提案：[ADR 0012](../../../decisions/0012-desktop-verification-without-test-suite.md) · [RFC](../../../rfcs/2026-12-01-testing-and-verification-architecture.md)
- 已合入 PR：[PR #163](https://github.com/cacayue/workloom/pull/163)（`856ae91a`）、[PR #159](https://github.com/cacayue/workloom/pull/159)（`57c24c0d`）
- 并行关联单：[Issue #160](https://github.com/cacayue/workloom/issues/160)
