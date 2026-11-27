# `apps/desktop` 前端技术栈、设计系统基座与 API 客户端边界方案

所属任务：[Issue #43](https://github.com/cacayue/workloom/issues/43) · 实施计划：[2026-11-26-issue-43-desktop-foundation/PLAN.md](../../dev-plan/archive/2026-11-26-issue-43-desktop-foundation/PLAN.md) · 前置服务对象：[Issue #5](https://github.com/cacayue/workloom/issues/5) 切片 3（普通对话页）

## 背景与现状

当前基线（`issue-5-local-runtime@9accd92`）下，[apps/desktop](../../../apps/desktop/package.json) 仅包含最小 React 19.3 + TypeScript 6.0.3 + Vite 8.3 壳层与单页 Provider 状态诊断面板（[App.tsx](https://github.com/cacayue/workloom/blob/9accd92ace395b3179e6d98485054db6fd300958/apps/desktop/src/App.tsx)）：

- 样式仍以 Vite 初始模板 CSS 为主，未接入 [DESIGN.md](../../../ui-design/DESIGN.md) 与交互原型 [workloom.html](../../../ui-design/workloom.html) 定义的双主题 Token 体系与工作台骨架；
- 未接入路由、查询缓存、统一本地 UI Store 与基础无头交互原语；
- 组件直接裸写 `fetch` 并使用 `as Partial<...>` 类型断言处理后端响应，缺乏统一的错误归一化与边界校验。

直接在此现状上叠加 Issue #5 切片 3 的对话页与后续工作台视图，容易滋生多套样式写法、散落请求逻辑和重复弹窗/下拉实现。本任务单开独立 Issue，先行建立最小但完整可复用的前端基座，并以现有 Provider 状态页作为 100% 真实数据消费者完成验真。

## 范围与 Non-Goals

### 纳入范围

1. **样式、Token 与离线字体基座**
   - 接入 Tailwind CSS v4（`@tailwindcss/vite`）、`class-variance-authority`、`clsx`、`tailwind-merge`、`lucide-react`。
   - 接入离线可变字体 `@fontsource-variable/inter` 与 `@fontsource-variable/jetbrains-mono`，不依赖外网 CDN。
   - 以 [workloom.html](../../../ui-design/workloom.html) 验证过的 Orca Dark（默认）/ T3 Light 双主题语义 Token 为单一命名基准，通过 Tailwind v4 `@theme inline` 映射为语义实用类，并将防闪烁主题初始化脚本迁入 `apps/desktop/index.html`。
   - 同步修正 [DESIGN.md](../../../ui-design/DESIGN.md) 中与 `workloom.html` 漂移的变量名（统一 `--border-hairline`、`--ink-bg` / `--ink-fg` 等）。
   - 启用 `@/* -> ./src/*` 路径别名；新增核心依赖版本统一收口到根 `pnpm-workspace.yaml` 的 `catalog:`。

2. **前端运行时三件套与接口边界**
   - 接入 `@tanstack/react-router`（**代码式路由**，不引入路由代码生成插件）、`@tanstack/react-query`、`zustand`（单一 Store，不引入第二套 Effect Atom React）与 `zod`。
   - `packages/contracts` 严格保持零运行时纯 TS，仅在领域子目录补充 `/healthz` 与 `/api/providers` 响应纯类型契约。
   - `apps/desktop/src/api/` 建立统一 `httpClient`、`ApiClientError`（统一归一化为 [ErrorInfo](../../../packages/contracts/src/shared/error.ts)）、`QueryClient` / `queryKeys` 工厂与 Zod 边界响应校验（通过 TS 类型约束静态锁死 `@workloom/contracts`，防止前后端契约漂移）。

3. **L1 最小 7 原语与 L2 工作台 Dock 壳**
   - `apps/desktop/src/components/ui/` 按 shadcn 风格本地源码封装 `@base-ui/react` + CVA + `tailwind-merge`，本票只落**被真实消费**的 7 个基础原语（零 `knip` 豁免）：
     `button`、`badge`（含 `StatusDot` 呼吸点）、`card`、`dialog`、`tooltip`、`kbd`、`banner`。
   - `apps/desktop/src/components/workbench/` 落地最小工作台 Dock 壳：
     - `44px` 常驻全局图标轨（品牌徽标、当前空间入口、底部主题切换与设置按钮）；
     - `40px` 顶栏（视图标题 + 来自 `/healthz` 的实时 Host 存活指示）；
     - 右侧可折叠/可拖拽 Surface 槽位（`ResizeHandle`，支持 `320px–680px` 拖拽与 `⌘\` 快捷键）；
     - 真实设置弹窗 `SettingsDialog`（基于 Base UI `Dialog`，提供外观主题切换与本机 Host 诊断摘要，零假数据）。

4. **首个真实消费者迁移**
   - 保留既有 [provider-clients.ts](../../../apps/desktop/src/features/providers/provider-clients.ts)，将原单页 Provider 诊断视图迁入 `features/providers/providers-view.tsx` 与右侧 Surface 消费者 `features/providers/provider-detail-surface.tsx`（点击任意 Provider 卡片在右侧 Surface 查看其完整运行时路径、支持模式、Models、SlashCommands、Skills 与诊断消息）。
   - 移除旧模板残留 `App.tsx`、`App.css`、`index.css`。

### 明确不包含（Non-Goals）

- 不包含 Thread 对话流、Unified Composer、左侧 `224px` 线程侧栏、底部终端抽屉、`react-markdown` / Tiptap / CodeMirror 6 / xterm.js。
- 不包含画布分屏 / DOM Inspector、项目与待办、领域知识库、Pull requests 业务视图；不造假数据占位。
- 不修改 `apps/server` 源码与路由（后端 `transport/` 拆分与 WebSocket 仍归 Issue #5）。
- 不预建 `packages/client-runtime`（待存在第二端消费者时再上提）。
- 默认不新增、修改或删除任何测试文件（写测试须另行明确授权）。

## 核心工程决策记录（`grill-with-docs`）

| 编号 | 决策主题 | 已确认结论 |
| --- | --- | --- |
| Q1 | 范围与首个消费者 | 落最小工作台壳 + L1 原语 + API 层，并将现有 Provider 页迁为真实消费者 |
| Q2 | 前端运行时三件套 | 本票一次接入 TanStack Router + TanStack Query + Zustand（单一 Store） |
| Q3 | 接口与服务端边界 | 改动收敛在 `packages/contracts`（纯 TS）与 `apps/desktop/src/api/`；不动 `apps/server`、不预建 `client-runtime` |
| Q4 | Token 基准与原语方式 | 以 `workloom.html` Token 为单一基准并回写对齐 `DESIGN.md`；shadcn 风格本地封装 Base UI |
| Q5 | Issue 与测试边界 | 独立新 Issue（#43），作为 #5 切片 3 前置底座；默认不新增测试文件 |
| Q6 | 路由组织方式 | 代码式路由（`src/router.tsx`），零生成文件噪音 |
| Q7 | 壳层与弹窗消费者 | 含真实 `SettingsDialog`（外观 + Host 诊断），验通 Base UI 焦点陷阱与 `Esc` 回退 |
| Q8 | L1 原语与 L2 Dock 壳 | 冻结 L1 7 原语 + L2 右侧可折叠/可拖拽 Surface 与 `ResizeHandle`；对话框与画布归属 L3 后续业务切片 |
| Q9 | 边界运行时校验 | `apps/desktop` 边界接入 `zod` 并与 `@workloom/contracts` 静态类型锁死；统一 `ApiClientError` -> `ErrorInfo` |
| Q10 | 离线字体与路径别名 | 安装 `@fontsource-variable/inter` 与 `@fontsource-variable/jetbrains-mono` 离线打包，同时启用 `@/*` 路径别名 |
| Q11 | 功能纵切 | components/workbench 是组合根，单向依赖 features/*；特性不得反向引用工作台或互引。不引入 ABP 分层或 domain/、application/、repository/。HostOverview 聚合 host 与 providers，留在工作台；host 只负责健康查询与状态指示。 |
| Q12 | Provider 客户端元数据 | provider-clients.ts 仅保留 driverKind 与 label，后续按需补回。 |
| Q13 | 单向依赖门禁 | scripts/check-repo-conventions.mjs 的 C11 统一解析 @/* 与相对路径后校验允许矩阵，避免 .oxlintrc.json override 覆盖与相对路径绕过。追加原计划切片 5，不另建顶层 ADR。 |

## 目标模块边界

- **共享契约（纯 TS，零运行时）**：`packages/contracts/src/shared/health.ts`、`packages/contracts/src/provider/provider-protocol.ts`
- **样式与工具**：`apps/desktop/src/styles/tokens.css`、`apps/desktop/src/styles/globals.css`、`apps/desktop/src/lib/cn.ts`
- **本地 UI 状态**：`apps/desktop/src/stores/ui-store.ts`（主题、右侧 Surface 开关与宽度）
- **共享传输层**：`apps/desktop/src/api/{http-client,error-message,query-client}.ts`，query-client 仅保留工厂。
- **Host 健康**：`apps/desktop/src/features/host/{api,host-status}.ts(x)`
- **L1 基础原语**：`apps/desktop/src/components/ui/{button,badge,card,dialog,tooltip,kbd,banner}.tsx`
- **L2 工作台壳**：`apps/desktop/src/components/workbench/{workbench-shell,right-surface,host-overview,resize-handle,settings-dialog,not-found-view}.tsx`
- **L3 首个消费特性**：`apps/desktop/src/features/providers/api/{requests,schema,queries}.ts` 与 `apps/desktop/src/features/providers/{provider-clients,provider-format,providers-view,provider-detail-surface}.ts(x)`
- **应用装配**：`apps/desktop/src/router.tsx`、`apps/desktop/src/main.tsx`

## 验收与参考

- 详细切片、验证命令与回退条件见 [实施计划](../../dev-plan/archive/2026-11-26-issue-43-desktop-foundation/PLAN.md)。
- 架构与规范依据：[01 技术栈与构建边界](../../architecture/01-technology-stack.md)、[DESIGN.md](../../../ui-design/DESIGN.md)、[workloom.html](../../../ui-design/workloom.html)、[ServerProvider 契约](../../../packages/contracts/src/provider/server-provider.ts)。
