---
type: dev-plan
issue: 43
milestone: M1.1
track: foundation
code_status: merged
verify_status: verified
prs: [44]
updated_at: 2026-11-27
created_at: 2026-11-26
task_type: 前端基座接入
status: archived
---

# `apps/desktop` 前端技术栈、设计系统基座与 API 客户端边界实施计划

所属 [Issue #43](https://github.com/cacayue/workloom/issues/43) · 方案正文：[proposal.md](../../../work-items/issue-43/proposal.md)。

## 目标与授权

- **目标**：在 `apps/desktop` 落地 Tailwind CSS v4 双主题 Token 与离线字体、TanStack Router（代码式）+ TanStack Query + Zustand + Zod 前端运行时基座、L1 最小 7 个 Base UI 原语、L2 工作台 Dock 壳（44px 图标轨 + 40px 顶栏 + 可折叠/可拖拽右侧 Surface + 真实设置弹窗）及规范化 API 客户端层，并将现有 Provider 状态页迁移为首个真实消费者。
- **当前授权边界**：
  - 已授权：创建 Issue #43、建立独立 worktree、落盘方案与计划文档。
  - 待后续明确授权：实际源码/依赖实施、提交（commit）、推送（push）、PR/合并。
  - **测试红线**：默认不新增、修改或删除任何测试文件；只运行既有回归套件 `pnpm test` 与全仓门禁 `pnpm run check`。

## 起点与实现边界

- **工作区基线**：基于本地 `issue-5-local-runtime`（`9accd92ace395b3179e6d98485054db6fd300958`）创建的独立分支 `issue-43-desktop-foundation`（worktree：`.worktrees/issue-43`）。选择 `issue-5-local-runtime` 而非 `dev`（`923e3ee`）的原因：`apps/desktop` 初始脚手架、`/api/providers` 后端端点、[DESIGN.md](../../../../ui-design/DESIGN.md) 与 [workloom.html](https://github.com/cacayue/workloom/blob/9accd92ace395b3179e6d98485054db6fd300958/ui-design/workloom.html) 均在 `issue-5-local-runtime` 上，尚未并入 `dev`。
- **关键约束**：
  - 根门禁 `pnpm run check` 包含 `check:conventions`、`oxlint`、`knip`、`typecheck`、`build`、`guidance validate`。
  - [packages/contracts/src/index.ts](../../../../packages/contracts/src/index.ts) 保持零运行时纯 TS，新增文件必须置于领域子目录且使用 `kebab-case` 命名（[check-repo-conventions.mjs](../../../../scripts/check-repo-conventions.mjs) C7/C8）。
  - [.oxlintrc.json](../../../../.oxlintrc.json) 禁止 `apps/desktop/src/**` 导入 `node:*`、`@effect/platform-node`、`apps/server` 及 `@workloom/provider-core`。
  - [knip.jsonc](../../../../knip.jsonc) 不为 `apps/desktop` 添加孤儿文件或未使用依赖豁免；每个接入的包与 L1 原语必须在同一或紧接的切片中被真实页面消费。
  - 不改动 `apps/server`；不预建 `packages/client-runtime`。

## 垂直切片与依赖关系（5 切片）

```mermaid
flowchart LR
  S01["切片 1: 依赖、Token 与离线字体"] --> S03["切片 3: L1 原语与 L2 Dock 壳"]
  S02["切片 2: 契约与 API / Query 层"] --> S03
  S03 --> S04["切片 4: Provider 页迁移与联调验收"]
  S04 --> S05["切片 5: 功能纵切与 C11 门禁"]
```

### 切片 1：依赖接入、Token 体系与离线字体基座

- **改动对象**：
  - [pnpm-workspace.yaml](../../../../pnpm-workspace.yaml)（`catalog:` 收口 Tailwind v4、Base UI、CVA、clsx、tailwind-merge、Lucide、TanStack Router/Query、Zustand、Zod、Fontsource 版本）
  - [apps/desktop/package.json](../../../../apps/desktop/package.json)、[apps/desktop/vite.config.ts](../../../../apps/desktop/vite.config.ts)（启用 `@tailwindcss/vite` 与 `@/*` 别名）、[apps/desktop/tsconfig.app.json](../../../../apps/desktop/tsconfig.app.json)（配置 `paths: { "@/*": ["./src/*"] }`）
  - [apps/desktop/index.html](../../../../apps/desktop/index.html)（迁移 `workloom-theme` 防闪烁脚本与标题）
  - 新建 `apps/desktop/src/styles/tokens.css`（完整对齐 [workloom.html](https://github.com/cacayue/workloom/blob/9accd92ace395b3179e6d98485054db6fd300958/ui-design/workloom.html) 双主题变量 + `@theme inline`）、`apps/desktop/src/styles/globals.css`（引入 `@fontsource-variable/inter`、`@fontsource-variable/jetbrains-mono`、焦点环与滚动条）、`apps/desktop/src/lib/cn.ts`
  - 同步更新 [ui-design/DESIGN.md](../../../../ui-design/DESIGN.md)（对齐 `--border-hairline`、`--ink-bg` / `--ink-fg` 命名，消除与原型漂移）
- **验证命令**：
  - `pnpm install && pnpm --filter desktop typecheck && pnpm --filter desktop build`
- **预期结果**：构建产物内包含离线字体资源与双主题 CSS 变量，无外网字体请求；`DESIGN.md` 与 `tokens.css` 变量名一致。
- **回退条件**：若 Tailwind v4 与 Vite 8 插件或 `@fontsource-variable` 存在构建冲突，立即停止并记录精确报错版本，不私自回退为 Tailwind v3 或外网 CDN。

### 切片 2：契约补充与前端 API / Query 层

- **改动对象**：
  - `packages/contracts/src/shared/health.ts`（`HealthStatusResponse`）
  - `packages/contracts/src/provider/provider-protocol.ts`（`ProvidersListResponse`）
  - [packages/contracts/src/index.ts](../../../../packages/contracts/src/index.ts)（导出上述纯类型）
  - `apps/desktop/src/api/http-client.ts`（统一 `fetch`、`AbortSignal`、`ApiClientError` -> [ErrorInfo](../../../../packages/contracts/src/shared/error.ts)）
  - `apps/desktop/src/api/query-client.ts`（`QueryClient` 实例与 `queryKeys` 工厂）
  - `apps/desktop/src/api/schemas/health.ts`、`apps/desktop/src/api/schemas/providers.ts`（Zod 边界校验，使用 TS 类型约束静态对齐 `@workloom/contracts`）
  - `apps/desktop/src/api/health.ts`、`apps/desktop/src/api/providers.ts`
- **验证命令**：
  - `pnpm run check:conventions && pnpm --filter @workloom/contracts typecheck && pnpm --filter desktop typecheck`
- **预期结果**：`contracts` 零运行时依赖约束（C7/C8）全绿；`apps/desktop` 边界校验在契约字段变动时可由 TS 静态捕获；异常响应与网络中断统一转为 `ApiClientError(ErrorInfo)`。
- **回退条件**：若 `ServerProvider` 深层可选字段导致 Zod 严格校验误拒真实 Host 报文，对照 `apps/server/src/providers/` 实际返回结构收敛 Schema，不得退回 `as` 强转。

### 切片 3：L1 最小 7 原语与 L2 工作台 Dock 壳

- **改动对象**：
  - `apps/desktop/src/stores/ui-store.ts`（Zustand：theme 持久化与 DOM `data-theme` 同步、右侧 Surface 展开态与宽度 `320px–680px` 钳制）
  - `apps/desktop/src/components/ui/`：`button.tsx`、`badge.tsx`、`card.tsx`、`dialog.tsx`、`tooltip.tsx`、`kbd.tsx`、`banner.tsx`（全部基于 `@base-ui/react` + CVA + `cn`，严守 [DESIGN.md §8](../../../../ui-design/DESIGN.md#8-视觉禁区anti-patterns--non-goals)）
  - `apps/desktop/src/components/workbench/resize-handle.tsx`、`workbench-shell.tsx`（44px 图标轨 + 40px 顶栏 + 主区 + 右侧 Surface 槽位 + `⌘\` 快捷键）、`settings-dialog.tsx`（外观切换 + 实时 Host 诊断摘要）
  - `apps/desktop/src/router.tsx`（TanStack Router 代码式路由）、`apps/desktop/src/main.tsx`（挂载 `QueryClientProvider` + `RouterProvider`）
- **验证命令**：
  - `pnpm --filter desktop typecheck && pnpm --filter desktop build`
- **预期结果**：路由与壳层编译通过；所有纯图标按钮具备 `aria-label` 与 Tooltip；`SettingsDialog` 真实消费 `Dialog` 与 `Button`/`Kbd`。
- **回退条件**：若 Base UI 某个组件版本 API 与 React 19 类型不兼容，先查 `Reference/catalog/agent-skills/base-ui/` 离线说明并记录问题，不混入第二套组件库。

### 切片 4：Provider 状态页迁移、残留清理与全量验收

- **改动对象**：
  - `apps/desktop/src/features/providers/providers-view.tsx`（消费 `useQuery` / `useMutation`、L1 `Card`/`Badge`/`Button`/`Banner`，支持点选卡片切换右侧 Surface 目标）
  - `apps/desktop/src/features/providers/provider-detail-surface.tsx`（在右侧 Surface 展示选中 Provider 的运行时路径、支持模式、Models、SlashCommands、Skills 与诊断消息）
  - 删除旧模板残留：apps/desktop/src/App.tsx、apps/desktop/src/App.css、apps/desktop/src/index.css
- **验证命令**：
  - `pnpm run check && pnpm test`
  - 启动本机开发服务（`pnpm run dev`）进行真实浏览器验收
- **预期结果**：
  - `pnpm run check`（`check:conventions`、`oxlint`、`knip` 零孤儿、`typecheck`、`build`、`guidance validate`）全部通过；
  - 既有 `pnpm test` 回归全绿；
  - 浏览器验收项全部满足（见下方 Test Selection）。
- **回退条件**：若 `knip` 报未引用导出或未消费依赖，先排查是否引入了未落地消费者的预建代码并清理，不向 `knip.jsonc` 塞临时豁免。

### 切片 5：桌面端按功能纵切、破除目录循环与 C11 单向依赖门禁

按以下顺序实施，每个检查点连同调用方独立验证、独立回退。桌面端路径相对 `apps/desktop/src/`。

1. **S5.1｜只移归属，不改行为。** 将 `api/health.ts`、`api/schemas/health.ts` 与 `healthQueryOptions` 合并至 `features/host/api.ts`。将 `api/providers.ts` 与 `api/schemas/providers.ts` 分别移至 `features/providers/api/requests.ts` 与同目录的 `schema.ts`；将 `providersQueryOptions` 与 `queryKeys.providers` 移至同目录的 `queries.ts`。更新调用方，删除 `api/query-options.ts` 与空的 `api/schemas/`；`api/query-client.ts` 仅保留 `createQueryClient()`。运行 `pnpm --filter desktop typecheck` 与 `pnpm exec knip`，要求 apps/desktop 与 packages/* 零问题；apps/server 基线遗留 6 条不阻断本票。
2. **S5.2｜打破目录循环。** 纯 `/healthz` 指示移至 `features/host/host-status.tsx`；跨特性聚合的 HostOverview 留在 `components/workbench/host-overview.tsx`。新增 `components/workbench/right-surface.tsx` 组合右侧概览与详情，保留独立订阅，避免拖拽导致整壳重渲染。空态保留“点选左侧实例查看完整能力。”；选中实例消失时回落概览。`provider-detail-surface.tsx` 只接收 `provider` 与 `onBack` props，不依赖 `useUiStore`、`useQuery` 或 `components/workbench`。运行 `pnpm run lint && pnpm run typecheck && pnpm run build`。
3. **S5.3｜收口 Provider 特性。** 将 `providers-view.tsx` 的刷新时序判断移入 `features/providers/api/queries.ts` 的 `useRefreshProviders()`；`features/providers/provider-clients.ts` 仅保留 `driverKind` 与 `label`。运行 `pnpm run lint && pnpm run typecheck && pnpm run build`。
4. **S5.4｜固定方向并同步规范。** 在仓库根的 `scripts/check-repo-conventions.mjs` 增加 C11。共享 `api/**` 不引用 UI、特性或工作台；`components/ui/**` 不引用 API、特性或工作台；`features/X/**` 可消费自身模块、共享 API 和 UI 原语，不得引用工作台或其他特性。统一解析导入目标，分别临时注入 `@/*` 与相对路径的违规导入，确认 C11 拒绝后撤销。同步仓库根的 `docs/handbook/workflows/cross-end-http-api.md`、`ui-design/DESIGN.md` §6.5 和 `.agents/skills/workloom/workloom-frontend/SKILL.md` 的路径与边界。运行 `pnpm run check:conventions && pnpm run lint && pnpm run typecheck && pnpm run build && pnpm guidance validate && pnpm test`，并用 `pnpm exec knip` 确认 apps/desktop 与 packages/* 零问题。

## Test Selection 与验收证据

- **测试文件边界**：本任务**未授权**新增或修改任何测试文件，继续遵守默认规则。
- **静态与构建门禁**：`pnpm run check` 与 `pnpm test`（回归基线）。
- **真实浏览器人工 / 预览验收清单**（切片 4 完成后逐项取证记录）：
  1. **双主题与离线字体**：Orca Dark / T3 Light 切换生效、刷新无首屏闪烁且持久化；离线环境字体正常加载无 CDN 请求。
  2. **Dock 壳层交互**：`⌘\` 与顶栏按钮折叠/展开右侧 Surface；拖拽 `ResizeHandle` 在 `320px–680px` 间平滑调整宽度。
  3. **Base UI 弹窗与无障碍**：点击左下角设置按钮打开 `SettingsDialog`，键盘 Tab 焦点留在弹窗内，`Esc` 关闭后焦点准确回到触发按钮；图标轨按钮悬浮可见 Tooltip 且有可读 `aria-label`。
  4. **真实数据与异常态**：正常拉取 `/healthz` 与 `/api/providers`；点击「重新检测」防重入并刷新数据；点选不同 Provider 卡片右侧 Surface 同步切换详情；停止 Host 时展示统一 `ErrorInfo` 错误横幅且页面不崩溃；窄屏下无横向溢出。

## 坐标与证据

- GitHub Issue：[https://github.com/cacayue/workloom/issues/43](https://github.com/cacayue/workloom/issues/43)
- 方案正文：[docs/work-items/issue-43/proposal.md](../../../work-items/issue-43/proposal.md)
- Worktree 路径：`/home/cacayue/Workspaces/MyAgent/.worktrees/issue-43`
- 分支与基线：`issue-43-desktop-foundation`（起自 `issue-5-local-runtime@9accd92ace395b3179e6d98485054db6fd300958`）
- 本计划不预填执行结果为通过；实际验证输出与 commit SHA 将在实施后回写 Issue #43 评论。
