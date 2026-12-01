---
type: dev-plan
issue: 143
milestone: Governance
track: foundation
code_status: merged
verify_status: verified
prs: [157]
created_at: 2026-11-30
updated_at: 2026-11-30
task_type: UI 工程化彻底重构
status: archived
---

# #143 UI 工程化彻底重构五票施工计划

[父单 #143](https://github.com/cacayue/workloom/issues/143) · 基线：`milestone/m1.3@56078197`。本施工图仅用于跨面治理编排，不替代各 GitHub Issue 维护任务状态，不直接关闭父单。

> **路线修订（2026-11-30）**：结合 `Reference/agent-runtimes/opencode-rune` 实证，**#146 改走 `opencode-rune` 极简无测试路线**——全流程严守 4A，不新增 Playwright `.spec.ts` 断言套件或 golden snapshot，改为 **强静态护栏（C11–C18） + Headless 视觉眼睛 CLI（`pnpm ui:inspect --snap/--tree/--script`） + 同构页面级 Story**。

---

## 1. 目标、已拍板架构与授权边界

彻底根治 Coding Agent 前端开发中的**上下文稀释、无视设计稿、回退默认样式（AI 味 / 风格漂移）以及设计稿与实现三源分裂**问题。将设计交付单位从“6,970 行单体 HTML 原型 + 散文文档”重构为：

1. **单一可执行设计规范（已完成 `#144` · `214b733b`）**：全仓仅维护 1 份可手写的 [ui-design/DESIGN.md](../../../../ui-design/DESIGN.md)（正文保留原则、角色、布局与禁区；底部唯一 `yaml design-tokens` 块定义精确数值与守卫规则），自动编译生成只读 [apps/desktop/src/styles/tokens.css](../../../../apps/desktop/src/styles/tokens.css) 并驱动 C15/C16 静态防漂移门禁。
2. **同构场景与离线评审壳（已完成 `#145` · `66b412fe`，对齐 [ADR 0005](../../../decisions/0005-code-as-canvas.md)）**：`apps/desktop` 接入标准 Storybook `10.6.9`（`@storybook/react-vite` + `@storybook/addon-a11y` + `@storybook/addon-mcp`），零降级兼容 Vite 8.3 / React 19.3 / TS 6.0，预览与生产直接 `import` 同一份 TSX 组件，`pnpm storybook:build && pnpm storybook:preview` 一键导出并托管零 CDN 离线静态评审包。
3. **`opencode-rune` 式极简无测试视觉闭环（`#146`）**：
   - **Headless 视觉眼睛（`pnpm ui:inspect`）**：借鉴 `opencode-rune` 的 `--snap` / `--tree` / `--script`，基于轻封装无头浏览器工具直连 Storybook 单帧 `/iframe.html?id=...`（或本地实页 URL），离屏输出 PNG 截图、紧凑 ARIA/元素树、溢出与焦点几何体检以及脚本交互回放报告（输出到 `.local/`，不入 git，不写 `.spec.ts` 断言测试或 golden snapshot）；
   - **强静态护栏升级（C17 / C18）**：借鉴 `opencode-rune` 的 `dialog-size.mjs` 与 `file-size.mjs`，新增 **C17（Dialog 预设尺寸硬护栏）** 与 **C18（生产 TSX 单文件 ≤ 400 行棘轮）**；
   - **显式状态机 + 首个垂直切片**：落地 `RightSurface → ProvidersView` 同构页面级 Story（5 态受契约校验 fixture），用 `pnpm ui:inspect` 实机出图、出树、跑键盘往返脚本，并做 C15/C16/C17 静态故障注入验证。
4. **`Plan → UI → Dev` 技能闭环（已完成 `#147` · `2c088ffe`，随 `#146` 同步对齐 `ui:inspect`）**：在 [.agents/skills/workloom](../../../../.agents/skills/workloom) 新增 `workloom-ui-design`（0→1 可抛弃草图 + 1→N 组件与同构草稿页生成 + 人工审查签字闸门），升级 `workloom-frontend` 与 `workloom-guide` 路由（保留小微调逃生阀）。
5. **全面切换与退场（`#148`，已本地实施）**：单体工作台原型已删除；现行入口与全部场景去向见下方 #148 台账（独立的 `ui-design/logic-studio.html` 与 `ui-design/storyboards/` 保持不变）。

### 三条执行纪律

1. **单源防双写**：每个切片独立提交、可独立回退。自本计划启动起，新需求不再同时写入 `workloom.html` 与真实 TSX；任一场景迁入同构 Story 并获批后，旧原型该区域只作历史参考。
2. **全程严守 4A（零测试编写）**：本重构全 5 票不新增、不修改、不删除任何 `*.test.*` / `*.spec.*` 文件；只运行已有 `pnpm run check && pnpm test` 确保既有 20 文件 / 150 测试零回归。Story 与 `ui:inspect` 是“让人和 Agent 看见真实应用”的工具，不转化为脆弱的测试断言套件。
3. **诚实取证**：未运行、跳过、仅组件 Story 观测（`ui:inspect`）与真实 Host 实页核验分别记录；设计符合性通过不等于真实业务通过。子工作区不修改 `PROGRESS.md` 与 `docs/dev-plan/README.md`，不私启占用主仓端口的 `pnpm dev`。

---

## 2. 执行波次、依赖拓扑与当前进度

```text
Wave 1（已完成）
  ├── [x] #144 · 1/5 可执行 DESIGN.md 编译管线 + C15/C16 静态门禁（214b733b）
  └── [x] #145 · 2/5 Storybook 10.6.9 评审壳 + 离线包 + a11y/mcp（66b412fe）
            │
            ▼
Wave 2（已完成）
  ├── [x] #147 · 4/5 workloom-ui-design 技能 + Plan-UI-Dev 工作流（2c088ffe）
  └── [x] #146 · 3/5 opencode-rune 路线：ui:inspect 视觉眼睛 + C17/C18 护栏 + ProvidersView 切片
            │
            ▼ （#146 止损线通过后解锁）
Wave 3（本地实施完成；人工验收独立）
  └── [x] #148 · 5/5 workloom.html 全量盘点、逐场景原子移交与正式退役
```

---

## 3. 五张垂直切片明细

### [#144](https://github.com/cacayue/workloom/issues/144) · 1/5 可执行 `DESIGN.md`（底部 YAML 契约）、`tokens.css` 自动编译与 C15/C16 静态防漂移门禁

- **状态 / Commit**：已完成本地提交 `214b733b`（Wave 1 · 4A · `auto-on-merge`）
- **已完成事实**：`ui-design/DESIGN.md` 底部落地唯一 `yaml design-tokens` 块，新增 `scripts/design-tokens.mjs` 与 `tokens:sync`/`tokens:check`，落地 C15/C16 并在负向演练中全部拦截，`pnpm run check && pnpm test` 全绿（20 文件 / 150 测试）。

### [#145](https://github.com/cacayue/workloom/issues/145) · 2/5 接入 Storybook（含 Vite 8 兼容验证、离线评审包与 `addon-a11y` / `addon-mcp`）

- **状态 / Commit**：已完成本地提交 `66b412fe`（Wave 1 · 4A · `auto-on-merge`）
- **已完成事实**：标准 Storybook `10.6.9` 在 Vite 8.3 / React 19.3 / TS 6.0 零降级全通过（免 Plan B）；7 个基础原语 17 个 Story 完成 34 次禁外网双主题渲染，a11y 0 违规，`addon-mcp` 就绪，生产 `dist` 零 Story 泄漏。

### [#147](https://github.com/cacayue/workloom/issues/147) · 4/5 新增 `workloom-ui-design` 技能并升级 `workloom-frontend` / `workloom-guide` 为 `Plan-UI-Dev` 三步工作流

- **状态 / Commit**：已完成本地提交 `2c088ffe`（Wave 2 · 4A · `auto-on-merge`）
- **已完成事实**：新增 `workloom-ui-design` 与 `desktop-design-tokens-and-stories` 指引卡，升级 `workloom-frontend` 与 `workloom-guide`，`pnpm guidance validate`（16 卡）、`pnpm run skills:check`（66 入口 / 0 断链）全绿。注：随 `#146` 路线调整，在 `#146` 内将技能文档中对 `test:components` 的引用同步改为 `pnpm ui:inspect` 与 C17/C18。

### [#146](https://github.com/cacayue/workloom/issues/146) · 3/5 `opencode-rune` 无测试路线：Headless 视觉眼睛（`ui:inspect`）、C17/C18 强护栏与 `ProvidersView` 首个垂直切片

- **实际交付**：`00cc63b9`。5 个 Provider 场景在双主题、两种宽度下验证，另有键盘返回、实例移除和重试回放。证据：`.local/issue-146/`。
- **Wave / Blocked by**：Wave 2 · `#144`、`#145`（Blocking: `#148`）
- **close_policy / 测试边界**：`human-verify` · **全程 4A（零测试编写：禁止新增、修改或删除任何 `*.test.*` / `*.spec.*` 文件）**
- **改动对象**：
  1. **强静态护栏升级（借鉴 `opencode-rune/scripts/guardrails/`）**：
     - 升级 [apps/desktop/src/components/ui/dialog.tsx](../../../../apps/desktop/src/components/ui/dialog.tsx) 提供受控 `size?: "sm" | "md" | "lg"` 预设（默认 `"sm"` 保持现有 `min(440px, 92vw)`，同步更新 `dialog.stories.tsx`）；
     - 在 [scripts/check-repo-conventions.mjs](../../../../scripts/check-repo-conventions.mjs) 新增 **C17（Dialog 预设尺寸硬护栏）**：禁止在 `apps/desktop/src/`（除 `components/ui/dialog.tsx` 外）绕过 `Dialog` 预设直接导入 `@base-ui/react/dialog` 或在 `Dialog` 调用处注入自定义宽高覆盖类；
     - 新增 **C18（生产 TSX 文件体积棘轮）**：限制 `apps/desktop/src/**/*.tsx`（排除 `*.stories.tsx`）单文件不超过 **400 行**（当前最大文件 `conversation-stream.tsx` 为 384 行，0 存量违规），防止 AI 生成巨石组件。
  2. **Headless 视觉眼睛 CLI（`scripts/ui-inspect.mjs` + `pnpm ui:inspect`，借鉴 `opencode-rune` `--snap` / `--tree` / `--script`）**：
     - 使用轻量无头浏览器工具能力（复用本机 Chromium / Playwright 驱动库，仅作 CLI 观测工具，**绝不引入 `@playwright/test` 测试套件、绝不写 `.spec.ts`**）；
     - 支持直接指向 Storybook 单帧（`--story <story-id>`，自动对接本地已运行或临时静态托管的 `storybook-static`）或本地实页 URL（`--url <http://127.0.0.1:...>`）；
     - 支持 3 种观测模式（可组合）：
       - `--snap`：在指定视口（默认 `1440x900` / `400x900` / `390x844`）与 `dark`/`light` 双主题下等待 `document.fonts.ready` 后离屏保存 PNG 至 `.local/ui-inspect/`（已忽略，不入 git）；
       - `--tree`：输出紧凑 ARIA/元素树 + 几何健康体检（横向溢出 `scrollWidth > clientWidth`、当前 `activeElement` 焦点与 `outline-style`、console/pageerror 统计）；
       - `--script <json-or-steps>`：顺序回放用户操作（如 `click`、`press:Tab`、`press:Enter`、`press:Escape`），每步后输出焦点目标与关键树快照。
  3. **首个垂直切片：`RightSurface → ProvidersView` 同构页面级 Story**：
     - 新增 `apps/desktop/src/features/providers/providers-surface.stories.tsx`（或同目录 Story），复用真实 `providers-view.tsx`、`provider-detail-surface.tsx`、`right-surface.tsx` 与 TanStack Query 缓存，仅在传输层注入受 `@workloom/contracts` 校验的 5 态 fixture（首次加载中 / 空列表 / 正常列表 / 已有列表刷新失败保留旧数据 + 危险横幅 / 重试成功）；
     - 用 `pnpm ui:inspect` 对 `ProvidersView` 5 态 + 双主题 + 窄屏 + 键盘进入详情与返回脚本跑出真实 `--snap` / `--tree` / `--script` 证据（产物留存 `.local/issue-146/`）。
  4. **同步修订 `#147` 技能与指引卡引用**：
     - 将 `workloom-ui-design`、`workloom-frontend`、`workloom-guide`、`desktop-design-tokens-and-stories.md` 中对 `test:components` 的占位引用全部更新为 `pnpm ui:inspect`（`--snap`/`--tree`/`--script`）与 C17/C18 护栏，运行 `pnpm guidance validate && pnpm run skills:check`。
- **明确不做**：不新增、修改或删除任何 `*.test.*` / `*.spec.*` 文件；不建 golden snapshot 像素回归库；不写 Playwright 测试框架配置；不删 `workloom.html`。
- **验证与预期结果（含静态 + 视觉眼睛止损线）**：
  - 静态故障注入演练（演练后还原）：① 注入 `bg-gray-100` → C15 拦；② 绕过 `Dialog` 预设或私写弹窗宽高 → C17 拦；③ 超 400 行生产 TSX → C18 拦；
  - `pnpm ui:inspect` 实机回放证据：对 `ProvidersView` 产出的 `--snap` PNG（Dark + Light + 窄屏）、`--tree`（零横向溢出、零 console/pageerror）与 `--script`（键盘进详情再返回，输出焦点准确回到原卡片；刷新失败态树中仍保留旧列表项与 `alert` 横幅）；
  - `pnpm storybook:build && pnpm run check && pnpm test` 全绿（既有 20 文件 / 150 测试原样通过）。
- **回退条件**：若 `ui:inspect` 无法在无外网环境下稳定离屏渲染 `storybook-static` 或 C17/C18 误伤既有合法组件，先修该链再推进 `#148`。

### [#148](https://github.com/cacayue/workloom/issues/148) · 5/5 冻结 `workloom.html` 双写、逐场景原子移交为同构 Story 并正式退役单体原型

- **实施状态**：5/5 切片均已本地实施。#148 的设计签字与真实 Host 业务验收由人类另行判定。
- **封存基线**：[#25 结项记录](https://github.com/cacayue/workloom/issues/25)对应 [`cbd897a0` 的单体稿](https://github.com/cacayue/workloom/blob/cbd897a03d48af282fa8e4933451bfaa13f87457/ui-design/workloom.html)。该文件最后一次内容提交为 `1b6df531`；#148 起点 `00cc63b9` 与结项版本文件无差量，工作区无原型 WIP。

#### 四个主视图及全部弹层的去向

下表按原型中的页面、嵌套工作区与弹层归并。Storybook 的目录与场景名是定位入口；同一控件的可切换状态不重复计数。未上线部分只读写当前 Story 的内存示例。

| 旧稿位置／审阅对象 | 去向（Storybook 目录 → 场景） |
| --- | --- |
| Thread：品牌与图标轨、顶栏项目徽章、侧栏折叠、历史导航、窄屏抽屉 | 生产 `Workbench/Workspace` → Grouped Sidebar、Sidebar Collapsed。顶栏按当前生产契约展示面包屑；旧稿辅助对象标签见 Design-Only/Thread Tools |
| 侧栏：分组／平铺、草稿、运行指示、工作集、收尾、搜索与空态 | 生产 `Workbench/Workspace` → Grouped Sidebar、Flat Sidebar、Settled Drawer、Search No Results、Empty Sidebar；钉选和过滤用真实侧栏 |
| Composer：上下文、模型与推理、权限、发送／停止 | 生产 `Features/Conversation` → Empty、Ready To Send、Model And Reasoning、Permission Picker、Project Picker、Worktree Picker、Streaming Timeline |
| 对话：Markdown、代码、工具／思考时间线、权限卡、问答必填、已响应、失败后保留输入重试 | 生产 `Features/Conversation` → Streaming Timeline、Approval、Required Input、Responded、Answer Submitted、Failed Retry；响应后原卡从流中移除 |
| 面板开关、拖拽与键盘调宽、Provider 清单／详情；工作台设置、主题、Host、404 | 生产 `Workbench/Workspace` → Surface Open、Keyboard Resize、Settings Open、Not Found；`Workbench/Host Diagnostics` → Healthy、Degraded、Disconnected、Reconnected；沿用 `Workbench/Providers Surface` 五态 |
| PM：项目切换、槽位筛选、大目标→推进项、添加目标、派发（复用／新建）、跨项目待决策和待验收卡、规则 Diff／回滚 | `Design-Only/PM` → Goals And Inbox、Dispatch Agent |
| KB：224px 上下文栏、项目／全局范围、Worktree 与只读 HEAD、FTS5 检索界面、三级领域树／文件目录、断链诊断、领域概览、文档预览／源码／Diff、出链／反链／线程 | `Design-Only/Knowledge Base` → Domain、Document、Diff、Experience。搜索使用旧稿的文档、别名、路径与正文 |
| PR：Authored／Others、搜索、筛选、排序、检查与审查 | `Design-Only/Pull Requests` → List、Checks And Review |
| 画布：上下／左右分屏、组件库、移动预览、退款默认／超额／提交中、组件画廊、实页设计预览、属性、批注、Revision、门禁和转入研发 | `Design-Only/Canvas Split` → Prototype、Component Gallery、Live Page、Comments、Handoff Ready |
| 对话未来工具：已采用上下文、下一步动作、结构化决策／验收、侧面工具入口、UI/UX、文件 Diff、关联知识、终端、子 Agent、底部终端 | `Design-Only/Thread Tools` → Launcher、Decision And Evidence、Preview、File Diff、Knowledge、Terminal、Agent Split、Bottom Terminal |
| 输入扩展：@ 文件、$ 技能、/ 命令、[[ 文档、附件与胶囊、语音／速度切换、创建 Worktree | `Design-Only/Composer Extras` → Files、Skills、Commands、Document Links、Attachments、New Worktree |
| 全局浮层：Usage 费用／Tokens／额度、Cmd+K 搜索与键盘选择、未上线设置（通知、提供方与扩展快捷键） | `Design-Only/Modals` → Usage Cost、Usage Tokens、Usage Limits、Command Palette、Preferences；已上线设置使用生产 SettingsDialog |

#### 离线验收

- 新增 **26** 个生产 Story（Workspace 10、Conversation 12、Host Diagnostics 4），**32** 个 Design-Only Story（PM 2、KB 4、PR 2、Canvas 5、Modals 5、Composer Extras 6、Thread Tools 8）。原有基础组件 19 个、Provider 5 个，当前共 **82** 个。
- `pnpm ui:inspect --snap --tree` 逐个检查全部 82 个场景 × Orca Dark / T3 Light × 1440×900 / 390×844：328 组截图与树，均无横向溢出、console/pageerror 或被拦外链。五条交互另跑双主题：面板键盘调宽／关闭、失败重发、派发 Agent、画布门禁与交接、命令面板快捷键。证据位于 `.local/issue-148/final/` 与 `.local/issue-148/interactions/`。
- 桌面生产包与离线评审包分别构建；生产 JS 的模块清单未包含 Storybook、Story 或仅供评审的视图，生产 CSS 排除 Story 与设计目录。现行入口为[离线评审说明](../../../../ui-design/README.md)与[设计规范](../../../../ui-design/DESIGN.md)。
- 全量门禁：Storybook build、9 个剧本、16 张指引卡、66 个技能入口及全仓 check 通过；既有 20 文件 / 150 项测试通过。
- 独立的 Logic Studio 与剧本保持原样。剧本 README 第 3 行仍链接已删除的单体稿；修复这一行导航须解除该文件的保护。历史 #43 材料仅将原型链接固定到该票基线。
- 单一场景需要回退时，使用 Git 中该场景上一批准 Revision；不重新开放单体稿写入。

---

## 4. 验证矩阵与总单止损线

| 切片 | 必跑命令与取证 | 停止 / 回退红线 |
| --- | --- | --- |
| `#144` (1/5) | ✅ 已验：`pnpm tokens:sync`、`pnpm run check && pnpm test` + C15/C16 演练 | 破坏 C14 对比度或既有变量名则回退 |
| `#145` (2/5) | ✅ 已验：`pnpm storybook:build` + 离线双主题 34 次渲染 + a11y/mcp + `check && test` | 生产 `dist` 泄漏 Story 即阻断 |
| `#147` (4/5) | ✅ 已验：`pnpm guidance validate`、`pnpm run skills:check`、`pnpm run check && pnpm test` | 技能索引或加载路径不一致即阻断 |
| `#146` (3/5) | `pnpm storybook:build`、`pnpm ui:inspect`（`--snap`/`--tree`/`--script` 实证）、C15/C17/C18 负向演练、`pnpm run check && pnpm test` | 静态护栏漏拦或离屏视觉眼睛不可用，禁止启动 `#148` |
| `#148` (5/5) | 全量场景台账 + `pnpm ui:inspect` 双主题全量观测 + 断链检索 + `pnpm storybook:build && pnpm run check && pnpm test && pnpm run storyboards:check` | 未确认去向的场景不得静默丢弃；严禁重开 `workloom.html` 双写 |

---

## 5. 坐标与证据

- **总单与切片**：[#143](https://github.com/cacayue/workloom/issues/143) · [#144](https://github.com/cacayue/workloom/issues/144)（`214b733b`）· [#145](https://github.com/cacayue/workloom/issues/145)（`66b412fe`）· [#147](https://github.com/cacayue/workloom/issues/147)（`2c088ffe`）· [#146](https://github.com/cacayue/workloom/issues/146) · [#148](https://github.com/cacayue/workloom/issues/148)
- **架构决定与边界**：[ADR 0005](../../../decisions/0005-code-as-canvas.md) · [设计编辑器边界](../../../architecture/03-workbench-and-tools.md#设计编辑器边界) · [Issue 驱动开发](../../../handbook/workflows/issue-driven-development.md) · [计划目录规范](../../README.md)
- **核心设计、前端与检查源码**：
  - [ui-design/DESIGN.md](../../../../ui-design/DESIGN.md) · [Storybook 离线评审入口](../../../../ui-design/README.md) · [ui-design/AGENTS.md](../../../../ui-design/AGENTS.md)
  - [apps/desktop/src/styles/tokens.css](../../../../apps/desktop/src/styles/tokens.css) · [apps/desktop/src/components/ui/dialog.tsx](../../../../apps/desktop/src/components/ui/dialog.tsx)
  - [apps/desktop/src/features/providers/providers-view.tsx](../../../../apps/desktop/src/features/providers/providers-view.tsx) · [apps/desktop/src/components/workbench/right-surface.tsx](../../../../apps/desktop/src/components/workbench/right-surface.tsx)
  - [scripts/check-repo-conventions.mjs](../../../../scripts/check-repo-conventions.mjs) · [scripts/design-tokens.mjs](../../../../scripts/design-tokens.mjs)
  - [.agents/skills/workloom/workloom-ui-design/SKILL.md](../../../../.agents/skills/workloom/workloom-ui-design/SKILL.md) · [.agents/skills/workloom/workloom-frontend/SKILL.md](../../../../.agents/skills/workloom/workloom-frontend/SKILL.md)
- **参考工程模式**：[opencode 参考登记](../../../../Reference/catalog/agent-runtimes/opencode/README.md)（本地 `Reference/agent-runtimes/opencode-rune` 的 `--snap`/`--tree`/`--script` 与 `scripts/guardrails/`）· [参考项目总索引](../../../../Reference/AGENTS.md)
