# ADR 0015：可执行设计契约、离线同构 Storybook 与极简离屏视觉闭环

日期：2026-12-01。所属任务：[Issue #143](https://github.com/cacayue/workloom/issues/143)（子单：[144](https://github.com/cacayue/workloom/issues/144) · [145](https://github.com/cacayue/workloom/issues/145) · [146](https://github.com/cacayue/workloom/issues/146) · [147](https://github.com/cacayue/workloom/issues/147) · [148](https://github.com/cacayue/workloom/issues/148)，[PR #157](https://github.com/cacayue/workloom/pull/157)）。
状态：已接受并已合入（已合入 `milestone/m1.3` 并验收归档，详见[五票施工计划](../dev-plan/archive/2026-11-30-issue-143-ui-engineering-refactor/PLAN.md)）。

本决定**细化并修订（Amends）**[ADR 0005](0005-code-as-canvas.md)，明确 Workloom 前端设计交付与评审的真实工程落地形态，并与 [ADR 0012](0012-desktop-verification-without-test-suite.md) 共同构成桌面端 4A 视觉防线。

## 决定与范围

1. **单一可执行设计规范与 Token 编译管线（#144）**
   - 全仓仅维护 1 份可手写的 [ui-design/DESIGN.md](../../ui-design/DESIGN.md)（正文承载设计原则、角色、布局与禁区；底部唯一 `yaml design-tokens` 块定义双主题精确色值与尺寸令牌）。
   - 由 [scripts/design-tokens.mjs](../../scripts/design-tokens.mjs)（`pnpm tokens:sync` / `pnpm tokens:check`）编译生成只读 [apps/desktop/src/styles/tokens.css](../../apps/desktop/src/styles/tokens.css)，并配套静态护栏 **C15/C16**（阻断硬编码颜色与令牌漂移）、**C17**（Dialog 预设尺寸护栏）与 **C18**（生产 TSX 单文件行数棘轮）。

2. **退役单体工作台 HTML 原型，迁入离线同构 Storybook（#145, #148）**
   - 正式退役 6,900+ 行的单体 `ui-design/workloom.html`，消除“HTML 原型 + 散文文档 + 真实 TSX”三源分裂。
   - `apps/desktop` 接入标准 Storybook（`@storybook/react-vite` + `@storybook/addon-a11y` + `@storybook/addon-mcp`），预览与生产直接 `import` 同一份 TSX 组件，通过 `pnpm storybook:build && pnpm storybook:preview` 生成零 CDN 离线静态评审包，并纳入 `pnpm run check`。
   - 交互逻辑演进动画剧本独立保留在 `ui-design/logic-studio.html` 与 `ui-design/storyboards/`，与 UI 组件评审解耦。

3. **极简离屏视觉观测与 `Plan → UI → Dev` 签字闭环（#146, #147）**
   - 借鉴 `opencode-rune` 路线，提供无断言 DSL 的离屏视觉观测工具 [scripts/ui-inspect.mjs](../../scripts/ui-inspect.mjs)（`pnpm ui:inspect` / `pnpm ui:verify`），直连 Storybook 单帧或本地实页，输出双主题/双语 PNG 截图、紧凑 ARIA 树、几何溢出与状态读回（落盘 `.local/`，不入 git，不演化为 Playwright `.spec.ts` 断言套件）。
   - 在 `.agents/skills/workloom/` 建立 `workloom-ui-design` 技能，固化“0→1 可抛弃草图 → 1→N 同构 Story 评审与人工签字 → 业务接线”流程。

## 真实备选对比

| 维度 | 备选 A：继续维护单体 `workloom.html` + 手工对齐 CSS | 备选 B：引入全套视觉回归 Diff / Playwright 断言套件 | 选定方案（ADR 0015） |
| --- | --- | --- | --- |
| 设计与代码一致性 | 长期三源分裂，Agent 极易忽略或抄偏样式 | 存在像素噪声与脆弱定位器维护负担 | 单一 `DESIGN.md` 编译令牌 + 同构 TSX Story 彻底消除双写 |
| 评审与观测效率 | 离线可打开但脱离真实组件逻辑 | CI 耗时高、维护双套交互 | 离线 Storybook + `ui:inspect` 按需出图/出树，零断言包袱 |
| 工程约束力 | 依赖人工肉眼排查 AI 味与样式漂移 | 事后截图告警，无法阻断源头违规 | C15–C18 静态护栏在提交前直接阻断违规 |

## 原因、代价与重议条件

- **原因**：单体 HTML 原型在功能增多后迅速成为维护黑洞且无法被生产 TSX 复用；将设计令牌编译化、组件评审同构化、视觉观测工具化后，人与 Agent 看到的始终是同一套生产组件。
- **代价**：
  - 需持续维护 Storybook 构建兼容性与 `WorkbenchFixture` 契约同步；
  - 0→1 探索期仍需借助可抛弃草图或设计稿，不能指望 Storybook 替代早期发散构思。
- **重议条件**：
  - 若未来 M4.1 视觉画布需要双向可视化编辑能力，可在独立 ADR 中讨论画布与源码的 AST 同步机制，但仍须坚持目标仓库源码为唯一事实源（不回退到独立静态 HTML 原型）。
