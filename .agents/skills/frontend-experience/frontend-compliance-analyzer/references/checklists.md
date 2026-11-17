# Frontend 合规性检查清单

以下清单以 `docs2/handbook/standards/frontend-standards.md` 为主裁决源，并结合现有 verify manifest / package scripts 组织。

---

## 1. UI-CRUD 结构

| 检查项 | 期望行为 | 常见反模式 | 关键证据 / 扫描方法 |
|--------|----------|------------|----------------------|
| views/features 分层 | 页面按 `src/views` + `src/features` 分层，page adapter 不重持有 baseline shell | 单页内同时混写布局、查询、权限、表格、请求 | 读取目标目录结构；对比 `frontend-standards.md` 第 1 节 |
| archetype 收敛 | 仅允许 `ListCrudLayout` / `TreeCrudLayout` 两类受治理 archetype | 新增第三 archetype，或把 page proof surface 提升为 baseline | 搜索 `ListCrudLayout` / `TreeCrudLayout` / page-local wrappers |
| anchor parity | list 对齐 `saas/tenant`，tree 对齐 `product/category` | 任意私有页面被当作新锚点 | 对比 `src/web/apps/backoffice-admin/src/views/saas/tenant/**` 与 `product/category/**` |
| page-local baseline 禁止 | 不在受治理目录新增 query/hero/footer/inline-action page-local wrapper | `*-query-bar`、`*-hero-shell`、`*-pagination-footer` 等页面局部重造 | 对照 `crud-workspace-governance.manifest.json` 中 patterns；grep 目标目录 |
| shared contract discoverability | slot seam、`data-testid` seam、override 边界显式可读 | 扩展方式只藏在示例页源码里 | 读取 shared workspace contract / relevant OpenSpec if referenced |

---

## 2. 请求层与命名

| 检查项 | 期望行为 | 常见反模式 | 关键证据 / 扫描方法 |
|--------|----------|------------|----------------------|
| 统一请求层 | API 走 `requestClient` / generated client | 视图层裸 `fetch` / 直接拼 URL | 搜索 `fetch(`、`axios(`、`requestClient` 使用点 |
| 相对路径约束 | 手写 wrapper 只传业务相对路径，不重复 `/api` | `requestClient.get('/api/...')` 导致双前缀 | 搜索 `'/api/`；核对 `request.ts` baseURL |
| 共享语义入口 | 仅通过 `requestWrapped` / `requestBody` / `requestRaw` 处理响应 | 在业务 API 文件里内联 `responseReturn` | 读 `request-semantics.ts`；grep `responseReturn` |
| Query factory | 读取型请求通过 `createBodyQuery` / `createWrappedQuery` 等 query 工厂收口 | 业务目录直接裸用 `useQuery` 或 generated `use*Query` | 搜索 `useQuery(` / `use.*Query`；比对 `request-query-governance.manifest.json` |
| 命名约束 | 采用“领域 + 动词”命名 | `useList`, `createData`, `fooQuery` 这类无领域名命名 | 审查 composable / api symbol 名称 |
| API ownership | endpoint 前缀与 owner/allowedFiles 对齐 manifest | 未登记路径被多处手写 wrapper 占用 | 读取 `api-client-ownership.manifest.json` |

---

## 3. 交互稳定性

| 检查项 | 期望行为 | 常见反模式 | 关键证据 / 扫描方法 |
|--------|----------|------------|----------------------|
| data-testid | 关键按钮、表单、提交、树节点、切换器带 `data-testid` | 关键交互完全无稳定选择器 | 搜索 `data-testid`；对照 `pnpm -C src/web verify:data-testid` |
| 可诊断错误态 | 错误态提供非敏感诊断信息 | 只有“失败了”这类不可诊断文案 | 读取页面 error state 渲染逻辑 |

---

## 4. Design System & Theme Governance

| 检查项 | 期望行为 | 常见反模式 | 关键证据 / 扫描方法 |
|--------|----------|------------|----------------------|
| token 单一事实源 | token 只从 `@vben-core/design` 包级定义 | app/page 自造 token | 搜索 `^\s*--[a-z]` 于 `src/web/apps/**/*.css` |
| 语义命名 | token 用语义名（`--primary` 等） | `--btnGold66` 等页面特定变量 | 检查新增 token 名称 |
| Tailwind 桥接 | `@vben/tailwind-config` 引用 CSS vars | app 级 `tailwind.config.mjs` 重复定义 colors | 读取 `src/web/internal/tailwind-config/src/index.ts`；搜索 `theme.*extend.*colors` |
| AntDV 桥接 | 优先 `useAntdDesignTokens()` + `ConfigProvider` | 全局 `.ant-*` 覆盖或直接写死主题 token | 读取 `use-design-tokens.ts` 与 `styles/src/antd/index.css` |
| 无硬编码主题色 | 组件消费 tokens，不直写 hex | `#D4A76A`、`#290000` 等硬编码 | 搜索 `#[0-9A-Fa-f]{6}` 于 app 代码 |
| 唯一 dark 机制 | 只用 `.dark + data-theme` | `.night-mode` / 第二套暗黑 hook | 搜索 `.dark`、`data-theme`、额外 dark class |

---

## 5. Shared Shell & Sidebar Contract

| 检查项 | 期望行为 | 常见反模式 | 关键证据 / 扫描方法 |
|--------|----------|------------|----------------------|
| shared default ownership | 默认值定义在共享包层 | app 层 `preferences.ts` 临时覆写 sidebar/header/content width | 读取 `@core/preferences/src/config.ts` 与 app overrides |
| shell 默认值 | width=264, collapse=88, header=72, compact=2240 | 任意分叉这些默认值 | 检查 config.ts 常量 |
| 断点契约 | shared shell 结构切换统一在 `<=980px` | app 内私自重定义 shared shell breakpoint | 读取 `use-is-mobile.ts` / layout code |
| active/collapsed state contract | 展开/折叠态共享激活来源与高亮语义 | 折叠态另起一套 active 逻辑 | 审查 `layout-sidebar.vue` / route wrapper |
| 主题机制复用 | shell 不引入第二套主题运行时 | sidebar rollout 顺手改写主题 hook | 搜索 shell 相关 theme hook |

---

## 6. 门禁、验证与证据覆盖

| 检查项 | 期望行为 | 常见反模式 | 关键证据 / 扫描方法 |
|--------|----------|------------|----------------------|
| package scripts 对齐 | `check` 串联 verify:api-client-ownership / verify:request-query-governance / verify:crud-workspace-governance | 文档宣称有门禁，但 package scripts 未接入 | 读取 `src/web/package.json` |
| manifest 覆盖 | 高风险规则已有 manifest 支撑自动化校验 | SoT 有规则，但没有任何自动化落点 | 对照 3 个 manifest 与相应 verify 脚本 |
| 证据闭环 | 结论能回指 SoT + manifest + 实现文件 + 命令 | 报告只引用文档，不引用实现和门禁 | 逐条核对报告引用来源 |
| 自动化缺口识别 | 明确指出哪些规则尚未被 verify 命令覆盖 | 把“当前没扫描”误说成“已经合规” | 根据现有 scripts 列出 gap |

---

## 优先级建议

### 🔴 高优先级
1. 视图层裸 `fetch` / 重复 `/api` 前缀 / 绕过 request semantics
2. 受治理 CRUD 目录重建 query/hero/footer/inline-action baseline
3. app/page 自造 design token 或硬编码主题色
4. app 层分叉 shared shell 默认值 / 引入第二套 dark mechanism
5. 关键用户路径缺失 `data-testid`

### 🟡 中优先级
1. composable / query 命名不清晰
2. verify manifest 未覆盖新增高风险目录
3. AntDV 样式通过全局覆盖而非 token bridge 收口

### 🟢 低优先级
1. 文案、注释、辅助诊断信息不完整
2. 证据文件引用不够集中但不影响行为正确性

---

## AST / 文本扫描提示

```yaml
# 重复 /api 前缀
rule:
  pattern: requestClient.$METHOD('/api/$PATH')

# 页面层裸 useQuery
rule:
  pattern: useQuery($$$)

# app 级 token 定义
rule:
  pattern: --$TOKEN: $VALUE;

# 硬编码 hex 色值
rule:
  pattern: '#$HEX'
```
