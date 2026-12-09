# 应用源码

新增或调整桌面端组件时，按[桌面端组件开发与样式归属](../ui-design/DESIGN.md#65-桌面端组件开发与样式归属)确定组件位置、样式变体与主题变量的维护位置；涉及交互控件、色彩或焦点时，先读[桌面无障碍指引](../.agents/skills/workloom/guidance/framework/desktop-accessibility.md)（`pnpm guidance retrieve desktop-accessibility`）。

当前 `projects.*` 服务本机单用户：Host 只监听回环地址，项目写请求统一经过 `guardWrite` 的跨站检查。项目 ID 用于定位记录，不代表调用者身份；共享 Host 前需另行设计主体与项目授权。

Server 位于 server/，仅监听回环地址。修改后从仓库根目录运行 `pnpm run check`（约定、Lint、Knip、类型检查、应用与 Storybook 构建）和 `pnpm test`（核心 Vitest 套件）；dist/ 为构建产物，不提交。

按 [ADR 0012](../docs/decisions/0012-desktop-verification-without-test-suite.md)，desktop 不设自动化断言套件。页面用同构 Story 表达状态，用 `pnpm ui:inspect` 离屏观测，再在真实 Host 路由读回结果；缺陷修复也走 4A。

Server 默认只运行已有核心测试；按[测试编写边界](../docs/handbook/standards/engineering-and-writing.md#测试编写边界)获得明确授权后，测试统一使用 Vitest，禁止引入 `node:test`。`apps/server` 中的 Effect 测试使用 `@effect/vitest`（纯内存与虚拟时钟用 `it.effect`，真实子进程或真实墙钟等待用 `it.live`）。

编写或修改源码时，遵循 [工程与写作规范 · 代码注释](../docs/handbook/standards/engineering-and-writing.md#代码注释)（默认不写冗余注释，保留必要契约与约束，改代码时同步核对受影响的旧注释）。

新增 HTTP/WS 契约先查 `pnpm guidance retrieve protocol-contract-boundaries`；禁止在 `apps/desktop/src/features/` 复刻后端响应 Schema，禁止在 `apps/server` 对同一配置保留 `zod` 与 `effect/Schema` 双轨校验。
