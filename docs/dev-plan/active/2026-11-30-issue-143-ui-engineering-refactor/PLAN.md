---
type: dev-plan
issue: 143
milestone: Governance
track: foundation
code_status: planned
verify_status: not-started
prs: []
created_at: 2026-11-30
updated_at: 2026-11-30
task_type: UI 工程化彻底重构
status: active
---

# #143 UI 工程化彻底重构五票施工计划

[父单 #143](https://github.com/cacayue/workloom/issues/143) · 基线：`milestone/m1.3@56078197`。本施工图仅用于跨面治理编排，不替代各 GitHub Issue 维护任务状态，不直接关闭父单。

---

## 1. 目标、已拍板架构与授权边界

彻底根治 Coding Agent 前端开发中的**上下文稀释、无视设计稿、回退默认样式（AI 味 / 风格漂移）以及设计稿与实现三源分裂**问题。将设计交付单位从“6,970 行单体 HTML 原型 + 散文文档”重构为：

1. **单一可执行设计规范**：全仓仅维护 1 份可手写的 [ui-design/DESIGN.md](../../../../ui-design/DESIGN.md)（正文保留原则、角色、布局与禁区；文件底部新增唯一 `yaml design-tokens` 块定义全部精确色值、字体、圆角与禁用守卫规则），自动编译生成只读的 [apps/desktop/src/styles/tokens.css](../../../../apps/desktop/src/styles/tokens.css) 并驱动静态防漂移规则（C15/C16）。不另建 `contract.json` + `principles.md`。
2. **同构场景与离线评审壳（对齐 [ADR 0005](../../../decisions/0005-code-as-canvas.md)）**：在 `apps/desktop` 引入 Storybook（`@storybook/react-vite` + `@storybook/addon-a11y` + `@storybook/addon-mcp`），预览与生产直接 `import` 同一份 TSX 组件，仅在传输层注入受 `@workloom/contracts` 校验的 fixture；`storybook build` 一键导出零 CDN、零 Host 依赖的离线静态评审包（提供一键回环静态启动器）。若实测 Storybook 上游在 Vite 8.3 / TS 6.0 下存在硬兼容阻塞，无缝切换为借鉴 [opencode 参考说明](../../../../Reference/catalog/agent-runtimes/opencode/README.md)（本地克隆 `Reference/agent-runtimes/opencode/packages/stories`）的轻量 Vite Story Runner（严格保持 `/?id=<story-id>&args=...&globals=theme:dark` URL 兼容协议）。
3. **OpenCode 式 Playwright 双层门禁**：组件/场景层（`test:components`）通过 ~40 行 `mount(storyId, { args, globals: { theme } })` 直连 Storybook 单帧 `/iframe.html?id=...`，不启后端、全并行跑状态回放/键盘焦点/几何布局与固定环境双主题基线；全应用 E2E 层（`test:e2e`）连真实 Host 跑关键路径。两层均从默认单测 `pnpm test` 解耦独立调度。
4. **`Plan → UI → Dev` 技能闭环**：在 [.agents/skills/workloom](../../../../.agents/skills/workloom) 新增 `workloom-ui-design`（管理 0→1 可抛弃草图 + 1→N 组件与同构草稿页生成 + 人工审查签字闸门），升级 `workloom-frontend`（承接已批准 TSX 接线）与 `workloom-guide` 路由（保留小微调逃生阀）。
5. **全面切换与退场**：冻结 `ui-design/workloom.html` 双写，先以 `RightSurface → ProvidersView` 打通首个垂直切片并过故障注入验收，再逐场景原子移交权威，全量落位后正式退役 `workloom.html`（独立的 `ui-design/logic-studio.html` 与 `ui-design/storyboards/` 保持不变）。

### 三条执行纪律

1. **单源防双写**：每个切片独立分支、独立 PR、独立回退。自本计划启动起，新需求不再同时写入 `workloom.html` 与真实 TSX；任一场景迁入同构 Story 并获批后，旧原型该区域只作历史参考。
2. **权限与测试边界**：默认遵循 4A（仅跑已有检查，不增改删测试文件）。[#146](https://github.com/cacayue/workloom/issues/146) 涉及新增 Playwright 测试文件，开工实施前须明确取得 4B 测试编写授权。实施 Agent 无权自行修改或批准受保护的视觉/场景基线。
3. **诚实取证**：未运行、跳过、仅组件 Story 通过与真实 Host E2E 通过分别记录；设计符合性通过不等于真实业务通过。子工作区不修改 `PROGRESS.md` 与 `docs/dev-plan/README.md`，不私启占用主仓端口的 `pnpm dev`。

---

## 2. 执行波次、依赖拓扑与并行窗口

```text
Wave 1（文件零交集，可并行）
  ├── #144 · 1/5 可执行 DESIGN.md 编译管线 + C15/C16 静态门禁
  └── #145 · 2/5 Storybook 评审壳（Vite 8 兼容验测 + 离线包 + a11y/mcp）
            │
            ▼ （#144 与 #145 均合入后解锁）
Wave 2（可并行）
  ├── #146 · 3/5 OpenCode 式 Playwright 双层门禁 + ProvidersView 切片与故障注入
  └── #147 · 4/5 workloom-ui-design 技能 + Plan-UI-Dev 工作流升级
            │
            ▼ （#146 止损线通过 且 #147 合入后解锁）
Wave 3（收官退役）
  └── #148 · 5/5 workloom.html 全量盘点、逐场景原子移交与正式退役
```

- **Wave 1（`#144 ∥ #145`）**：`#144` 聚焦 `ui-design/DESIGN.md`、`scripts/design-tokens.mjs`、`tokens.css` 与 `check-repo-conventions.mjs`；`#145` 聚焦 `apps/desktop/.storybook/`、`apps/desktop/package.json` 与 `components/ui/*.stories.tsx`。两票仅需注意 `pnpm-workspace.yaml` / `apps/desktop/package.json` 不要同时冲突（如并行由 `#145` 独占依赖变更）。
- **Wave 2（`#146 ∥ #147`）**：`#146` 聚焦 Playwright 配置、`ProvidersView` 页面场景与故障注入验收；`#147` 聚焦 `.agents/skills/` 与指引卡，文件零交集可完全并行。
- **Wave 3（`#148`）**：必须在 `#146` 的 4 项故障注入止损线全部通过、且 `#147` 工作流过检后启动。

---

## 3. 五张垂直切片明细

### [#144](https://github.com/cacayue/workloom/issues/144) · 1/5 可执行 `DESIGN.md`（底部 YAML 契约）、`tokens.css` 自动编译与 C15/C16 静态防漂移门禁

- **Wave / Blocked by**：Wave 1 · `None`（Blocking: `#146`、`#147`）
- **close_policy / 测试边界**：`auto-on-merge` · 默认 4A（若需补单测另获 4B 授权）
- **改动对象**：
  - [ui-design/DESIGN.md](../../../../ui-design/DESIGN.md)：保留正文原则/角色/禁区，正文不再手抄冲突数值；底部追加唯一 `yaml design-tokens` 块，修复 §3 字体回退与 `tokens.css` 的既有漂移；
  - 新增 `scripts/design-tokens.mjs` 与根脚本 `pnpm tokens:sync` / `pnpm tokens:check`：校验 schema 与别名无环，幂等生成带只读头的 [apps/desktop/src/styles/tokens.css](../../../../apps/desktop/src/styles/tokens.css)；
  - [scripts/check-repo-conventions.mjs](../../../../scripts/check-repo-conventions.mjs)：接入 `tokens:check` 与新增 **C15**（拦截 `apps/desktop/src/**/*.tsx` 默认 Tailwind 色板类与字面色值）及 **C16**（拦截渐变/重阴影等 §8 禁区），保留既有 C11/C13/C14；
  - 清理 `apps/desktop/src/**/*.tsx` 中被 C15/C16 检出的存量违规。
- **明确不做**：不拆 `contract.json`/`principles.md`；不为局部 `gap`/`margin` 建全局 Token；不装 Storybook/Playwright。
- **验证与预期结果**：
  - `pnpm tokens:sync && pnpm run check && pnpm test` 全绿；
  - 手改 `tokens.css` 后 `pnpm run check:fast` 非零退出；
  - 临时注入 `bg-gray-100` / `text-[#123456]` / `bg-gradient-to-r` 时 `pnpm run check:conventions` 精准报 C15/C16 失败。
- **回退条件**：若生成后的 `tokens.css` 导致既有 C14 对比度或双主题渲染异常，停止并回退对应映射规则，不放宽 C14 阈值。

### [#145](https://github.com/cacayue/workloom/issues/145) · 2/5 接入 Storybook（含 Vite 8 兼容验证、离线评审包与 `addon-a11y` / `addon-mcp`）

- **Wave / Blocked by**：Wave 1 · `None`（Blocking: `#146`、`#147`）
- **close_policy / 测试边界**：`auto-on-merge` · 4A（不改测试文件）
- **改动对象**：
  - `pnpm-workspace.yaml`、`apps/desktop/package.json`、`apps/desktop/.storybook/main.ts` & `preview.tsx`（或兼容失败触发 Plan B 时落地轻量 Vite Story Runner）；
  - 为 `apps/desktop/src/components/ui/` 既有 7 个基础原语（`button`、`badge`、`banner`、`card`、`dialog`、`kbd`、`tooltip`）编写同构 `*.stories.tsx`；
  - 新增 `pnpm storybook:dev`、`pnpm storybook:build` 与一键回环静态预览命令；同步调整 `knip.jsonc` / `tsconfig` / `oxlint` 确保 Story 不污染生产 `vite build`。
- **明确不做**：不安装 Playwright；不修改 `DESIGN.md` / `tokens.css` 编译器；不开发产品内画布 UI。
- **验证与预期结果**：
  - 明确记录 Vite 8.3 / React 19.3 / TS 6.0 实测兼容性结论（通过或触发 Plan B）；
  - 浏览器可切换 Orca Dark / T3 Light 与视口查看 7 个原语及 `addon-a11y` 面板；
  - `storybook build` 离线静态目录在无外网、无 Host 的回环静态托管下完整渲染，零外链字体/图标请求；
  - `addon-mcp`（或等价索引入口）可返回组件与 Story 元数据；
  - `pnpm run check && pnpm test` 全绿，且 `apps/desktop/dist` 不含 Story 代码。
- **回退条件**：若 Storybook 在 Vite 8 / TS 6 下存在上游硬阻塞且无法在 1 个切片内稳定解决，直接按既定 Plan B 切至借鉴 `opencode/packages/stories` 的轻量 Vite Runner，不强行降级主仓 Vite/React/TS 版本。

### [#146](https://github.com/cacayue/workloom/issues/146) · 3/5 搭建 OpenCode 式 Playwright 双层场景门禁并打通 `ProvidersView` 首个垂直切片与故障注入验收

- **Wave / Blocked by**：Wave 2 · `#144`、`#145`（Blocking: `#148`）
- **close_policy / 测试边界**：`human-verify` · **开工实施前须明确确认 4B 测试编写授权**
- **改动对象**：
  - `pnpm-workspace.yaml`、`apps/desktop/package.json`：引入 `@playwright/test` 并拆设 `test:components` 与 `test:e2e` 独立脚本（不并入默认 `pnpm test`）；
  - 新增 ~40 行 Playwright `mount(storyId, { args, globals: { theme } })` fixture 及双层配置（`playwright.components.config.ts` 直连 Storybook 单帧 `/iframe.html?id=...`，CI 对 `storybook build` 静态包运行；`playwright.config.ts` 连真实 Host）；
  - 为 `RightSurface → ProvidersView` 编写同构页面级 Story（复用真实 `providers-view.tsx`、`provider-detail-surface.tsx`、`right-surface.tsx` 与 TanStack Query 缓存，仅在传输层注入受 `@workloom/contracts` 校验的 5 态 fixture：加载中 / 空 / 正常 / 刷新失败保留旧列表 / 重试成功）；
  - 落地 4 类断言（状态回放、纯键盘焦点往返与卡片消失回标题、窄屏无横向溢出、固定环境双主题视觉基线）+ 1 条真实本地 Host 关键路径 E2E 读回。
- **明确不做**：不做全仓页面笛卡尔积截图矩阵；不做 AI 审美打分自动盖章；不删 `workloom.html`。
- **验证与预期结果（含 4 项强制故障注入止损线）**：
  - `pnpm --filter desktop run test:components` 在无 Host 环境下稳定通过；
  - 真实本地 Host 关键路径 E2E 读回通过，并与组件场景结果分别汇报；
  - **故障注入自测 4/4 必须命中拦截**：① 同色硬编码替代语义 Token → C15 拦；② 返回丢焦点 → Playwright 键盘断言拦；③ 刷新失败清空旧列表 → 状态回放断言拦；④ 未批准擅改视觉基线 → 基线保护/审查门禁拦。
- **回退条件**：4 项止损线任一未通过，必须先修复该校验链，**禁止进入 `#148` 扩建或全仓迁移**。

### [#147](https://github.com/cacayue/workloom/issues/147) · 4/5 新增 `workloom-ui-design` 技能并升级 `workloom-frontend` / `workloom-guide` 为 `Plan-UI-Dev` 三步工作流

- **Wave / Blocked by**：Wave 2 · `#144`、`#145`（Blocking: `#148`）
- **close_policy / 测试边界**：`auto-on-merge` · 4A（纯 Skill 与文档更新）
- **改动对象**：
  - 新增 `.agents/skills/workloom/workloom-ui-design/SKILL.md`（+ `references/` 与 `evals/`）：规定 0→1 草图与 1→N 同构 TSX 草稿分治、固定 4 步节拍、强制停在“UI 人工审查签字闸门”，禁止碰 Host/写逻辑/改基线；
  - 升级 [workloom-frontend/SKILL.md](../../../../.agents/skills/workloom/workloom-frontend/SKILL.md) 与 [frontend-ui.md](../../../../.agents/skills/workloom/workloom-frontend/references/frontend-ui.md)：聚焦承接已批准 TSX 接线，交付检查升级为静态 C11–C16 → Playwright `test:components` → 真实 Host 双主题实机验证 + 偏离台账；
  - 新增 `.agents/skills/workloom/guidance/framework/desktop-design-tokens-and-stories.md` 指引卡并绑定 C15/C16；
  - 同步更新 [.agents/skills/workloom/README.md](../../../../.agents/skills/workloom/README.md)、[workloom-guide/SKILL.md](../../../../.agents/skills/workloom-guide/SKILL.md) 及 `flows/*.md`（挂接 `Plan → UI → Dev` 路由与小改动逃生阀，清除过时 `open-pencil` 指针），同步 `SKILLS_INDEX.md` / `CATALOG.md`。
- **明确不做**：不改动业务源码与测试文件；不删除 `workloom.html`。
- **验证与预期结果**：
  - `pnpm guidance validate`、`pnpm run skills:check`、`pnpm run check` 全绿；
  - 人工核对宿主加载路径与技能路由无死链、无规则冲突。
- **回退条件**：若 `skills:check` 或 `guidance validate` 失败，修至全绿再提交，不绕过校验。

### [#148](https://github.com/cacayue/workloom/issues/148) · 5/5 冻结 `workloom.html` 双写、逐场景原子移交为同构 Story 并正式退役单体原型

- **Wave / Blocked by**：Wave 3 · `#146`、`#147`（Blocking: `#143` 总单收口）
- **close_policy / 测试边界**：`human-verify` · 仅增 Story 走 4A，若同步补 Playwright 断言须确认 4B 授权
- **改动对象**：
  - 封存起点盘点：核清 `ui-design/workloom.html` 已批准提交与未提交 WIP，输出 100% 视图/弹窗去向台账（`已有产品同构 Story` / `Design-Only 同构 Story` / `显式取消`）；
  - 逐场景原子迁移并移交权威（已上线工作台壳/侧栏/顶栏/Composer/Surface/设置弹窗 → 生产同构 Story；未上线 PM/KB/PRs/Usage/画布分屏 → 显式 `Design-Only` TSX Story 或取消决定）；
  - 更新 [ui-design/README.md](../../../../ui-design/README.md)、[ui-design/AGENTS.md](../../../../ui-design/AGENTS.md)、Skill 与活跃文档引用（历史验收单保持指向原 commit），删除当前入口的 `ui-design/workloom.html`；
  - 明确保留 `ui-design/logic-studio.html` 与 `ui-design/storyboards/`。
- **明确不做**：不实现未排期模块的后端逻辑；不改动 `logic-studio.html`；不留永久兼容渲染器。
- **验证与预期结果**：
  - 全量盘点台账无遗漏，离线评审包可无网审阅所有保留场景双主题；
  - `ui-design/workloom.html` 已移除且全仓活引用断链为零；
  - `pnpm run check && pnpm test`、`pnpm --filter desktop run test:components`、`pnpm run storyboards:check` 全绿。
- **回退条件**：单场景异常时回退到该场景上一已批准 Revision 并保留证据，**绝不重新开放 `workloom.html` 写入**。

---

## 4. 验证矩阵与总单止损线

| 切片 | 必跑命令与取证 | 停止 / 回退红线 |
| --- | --- | --- |
| `#144` (1/5) | `pnpm tokens:sync`、`pnpm run check`、`pnpm test`；手改 `tokens.css` 阻断演练 + C15/C16 注入演练 | 破坏 C14 对比度或既有变量名则回退映射 |
| `#145` (2/5) | `pnpm storybook:build` + 离线回环预览 + `addon-a11y` / `addon-mcp` 实测 + `pnpm run check && pnpm test` | Vite 8 / TS 6 硬阻塞时立即转 Plan B 轻量 Vite Runner |
| `#146` (3/5) | `pnpm --filter desktop run test:components` + 本地真实 Host 关键路径 E2E + 4 类故障注入日志 | 4 条止损线任一未达标，禁止启动 `#148` |
| `#147` (4/5) | `pnpm guidance validate`、`pnpm run skills:check`、`pnpm run check` | 技能索引或加载路径不一致即阻断 |
| `#148` (5/5) | 全量场景台账核验 + 离线评审包双主题实检 + 全仓断链检索 + `pnpm run check && pnpm test && pnpm run storyboards:check` | 未确认去向的场景不得静默丢弃；严禁重开 `workloom.html` 双写 |

---

## 5. 坐标与证据

- **总单与切片**：[#143](https://github.com/cacayue/workloom/issues/143) · [#144](https://github.com/cacayue/workloom/issues/144) · [#145](https://github.com/cacayue/workloom/issues/145) · [#146](https://github.com/cacayue/workloom/issues/146) · [#147](https://github.com/cacayue/workloom/issues/147) · [#148](https://github.com/cacayue/workloom/issues/148)
- **架构决定与边界**：[ADR 0005](../../../decisions/0005-code-as-canvas.md) · [设计编辑器边界](../../../architecture/03-workbench-and-tools.md#设计编辑器边界) · [Issue 驱动开发](../../../handbook/workflows/issue-driven-development.md) · [计划目录规范](../../README.md)
- **核心设计、前端与检查源码**：
  - [ui-design/DESIGN.md](../../../../ui-design/DESIGN.md) · [ui-design/workloom.html](../../../../ui-design/workloom.html) · [ui-design/AGENTS.md](../../../../ui-design/AGENTS.md)
  - [apps/desktop/src/styles/tokens.css](../../../../apps/desktop/src/styles/tokens.css) · [apps/desktop/src/styles/globals.css](../../../../apps/desktop/src/styles/globals.css)
  - [apps/desktop/src/features/providers/providers-view.tsx](../../../../apps/desktop/src/features/providers/providers-view.tsx) · [apps/desktop/src/components/workbench/right-surface.tsx](../../../../apps/desktop/src/components/workbench/right-surface.tsx)
  - [scripts/check-repo-conventions.mjs](../../../../scripts/check-repo-conventions.mjs)
  - [.agents/skills/workloom/workloom-frontend/SKILL.md](../../../../.agents/skills/workloom/workloom-frontend/SKILL.md) · [.agents/skills/workloom-guide/SKILL.md](../../../../.agents/skills/workloom-guide/SKILL.md)
- **参考工程模式**：[opencode 参考登记](../../../../Reference/catalog/agent-runtimes/opencode/README.md)（本地克隆 `Reference/agent-runtimes/opencode/packages/stories/playwright/README.md`）· [参考项目总索引](../../../../Reference/AGENTS.md)（本地克隆 `Reference/agent-skills/stitch-skills/plugins/stitch-utilities/skills/design-md/SKILL.md`）
