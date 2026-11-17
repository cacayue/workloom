# Frontend Standards（Source of Truth）

适用范围：`src/web/**`。

涉及用户可见文案、菜单/路由或语言切换时，必须同时遵循[多语言开发与交付规范](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/localization-development-standard.md)。

> **编码风格规范**：本文档关注项目特定约束（CRUD 结构、请求层、交互稳定性）。
> 通用编码规范（代码组织、TypeScript、Vue 最佳实践、工具链）请参考：
> - 📖 [Anthony Fu 编码规范](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/antfu-coding-standards.md)
> - 🔧 Skill: `skill(name="antfu")`

## Modern Web Guidance

项目技能入口：`.agents/skills/modern-web-guidance/SKILL.md`。来源为 [GoogleChrome/modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance)，安装与版本记录见 [Skills Index](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/skills/SKILLS_INDEX.md#modern-web-guidance-%E5%AE%89%E8%A3%852026-11-12)。

### 开发时遵循

- HTML/CSS、Web UI、浏览器端 JavaScript、可访问性或性能实现前，先读取技能，用通用英文能力词检索，再读取匹配指南；在原任务证据记录 guide ID、采纳项与兼容处理。纯后端、工具配置和文案修改无需查询。
- 继续优先复用 `@vben/common-ui` 与现有共享组件；原生 dialog/popover 建议应在合适的共享实现层评估，保持调用契约。禁止为采用指南直接替换整套组件、增加依赖、使用 any 绕过类型或放宽 build.target。
- 浏览器支持以目标应用的现有配置、运行容器与业务合同为准；当前共享 Browserslist 位于 `src/web/.browserslistrc`。Baseline Widely available 用作指南默认筛选，仍需核对目标浏览器与 WebView；不自动启用 volatile features 或 origin trials。
- 遵守现有测试选择、可访问性与真实页面验收要求。指南缺失时记录缺口并查官方资料；查询失败不得记为已遵循。
- `legacy-scan` 只用于获准的旧代码扫描/现代化任务，并限定目录；普通功能开发不自动扫描全库或改造无关代码。

### 项目命令与更新

要求 Node.js >= 22。在仓库根执行以下命令，固定 CLI 版本并关闭遥测；查询仅包含通用能力词，不包含业务数据、私有代码或凭据。

```bash
DISABLE_TELEMETRY=1 DO_NOT_TRACK=1 npx --yes modern-web-guidance@1.0.0 search "light dismiss dialog"
DISABLE_TELEMETRY=1 DO_NOT_TRACK=1 npx --yes modern-web-guidance@1.0.0 retrieve "light-dismiss-a-dialog"
```

首次接入命令为 `DISABLE_TELEMETRY=1 DO_NOT_TRACK=1 npx --yes modern-web-guidance@1.0.0 install --agent codex --yes`。安装器会从官方 GitHub 获取技能；CLI 版本与技能 revision 分别记录，固定 CLI 不代表固定技能内容。技能安装在共享 `.agents/skills/`，本次不修改全局配置。

日常查询使用上述固定版本命令，覆盖上游示例中的 `@latest`；升级走现有 skill-govern / external-skill-updater 流程，审查差量、保留本节适配并刷新清单与索引。禁止开发任务自行更新技能。新会话需确认宿主发现该 Skill；磁盘安装与静态校验分别留证。

## 1) UI-CRUD 结构

- 必须：页面按 `src/views` + `src/features` 分层；标准列表页与标准树页都需要具备稳定 workspace 布局。标准列表页遵循 `hero/search(form)/table/pagination`，标准树页遵循 `hero/search(form)/tree/workbench`；只有在页面确有真实二级上下文时，才可在共享 CRUD shell 中额外扩展 `tabs`，且仍属于既有 archetype 的受控变体。
- 必须：关键交互组件优先复用 `@vben/common-ui` 与项目共享组件。
- 必须：共享结构扩展仅限可复用骨架位（例如 `ListCrudLayout` 的 `hero` / 可选 `tabs`），不得把单页 proof surface 默认推广为新的 CRUD 模板。
- 必须：`src/web/apps/backoffice-admin/src/views/saas/tenant/**` 与 `src/web/apps/backoffice-admin/src/views/product/category/**` 是当前 workspace 结构的主标准页，分别代表 list archetype 与 tree archetype。
- 必须：`src/web/apps/backoffice-admin/src/views/feature-management/definitions/features/**` 仅可作为历史 proof surface / 交互参考，不再作为当前 W3 的主标准页或主验收页。

Backoffice 弹窗、抽屉与详情页遵循[容器与交互规范](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/frontend-modal-governance.md)，实现参考见[三张参考卡](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/guides/frontend-surface-reference.md)。采用前明确借用结构、业务差异和证据状态。

**rd-harness UI / Page UI 交接。** 新页面或显著布局变更先确定所属 Surface、页面骨架和关键状态，再实现批准的设计。已有页面的明确缺陷沿 Page UI 的 `diagnose → preview → apply → verify` 处理。将参考实现（路径或组件）、复用部分、业务差异、用户操作后的可观察结果写入既有设计交接或修复记录。例如商品 SKU 抽屉可借用已有编辑容器；保存成功后，原商品列表对应行应显示新值。后续阶段沿用[前端行为的阶段交接](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/testing-standards.md#%E5%89%8D%E7%AB%AF%E8%A1%8C%E4%B8%BA%E7%9A%84%E9%98%B6%E6%AE%B5%E4%BA%A4%E6%8E%A5)。

### 1.1) 分析工作台页面（Analytical Workspace）

- 必须：只读、聚合、可筛选、可比较、可下钻的经营分析页面使用独立的 Analytical Workspace 范式，不强行套用 `ListCrudLayout` 或 `TreeCrudLayout`。
- 必须：页面内容遵循 `PageHeader / FilterBar / KpiBand / TrendPanel 或 BreakdownPanel / DataMatrix / ExceptionQueue 或 DetailInspector` 的结构；页面可以按业务视角省略不适用区块。
- 必须：页面只负责读取、比较、展示和只读下钻；设备控制、退款执行、财务事实修改等写入动作进入独立操作工作流。
- 必须：应用级 sidebar、topbar、一级菜单和全局路由由 App Layout 负责，分析页面只交付内容区。
- 必须：KPI、图表、排行、矩阵和异常队列使用同一个已提交查询快照，并展示时间范围、时区、币种/单位、数据状态和更新时间。
- 必须：图表提供同值数据表、可读明细列表或完整 tooltip；状态表达同时使用文字与视觉标识，禁止只依赖颜色。
- 必须：页面明确区分 `loading`、`ready`、`empty`、`partial`、`stale`、`unknown` 和 `error`；`0`、`--`、`N/A` 与 `Unknown` 遵循分析页面规范中的语义。
- 必须：页面级测试 seam 使用稳定 `data-testid`，覆盖页面根节点、筛选栏、核心 KPI、图表、矩阵、异常队列、检查器和各数据状态。

完整的页面结构、查询快照、指标元数据、图表、状态、下钻和桌面验收规则见：
[`frontend-analytics-page-governance.md`](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/frontend-analytics-page-governance.md)。

✅ 正例：
```ts
// src/web/apps/backoffice-admin/src/views/.../index.vue
// 使用统一的 QueryForm + DataTable + 分页状态
```

❌ 反例：
```ts
// 单页内混写请求、状态、表格渲染、权限判断，且无可复用层
```

验证：
```bash
pnpm -C src/web check
pnpm -C src/web verify:data-testid
```

### 搜索、筛选与分页合同

适用于四个 Web 应用的业务列表、树、分析矩阵，以及弹窗、抽屉和下拉选择器。依据：用户于 2026-11-06 确认的[后端搜索治理任务 #457](https://github.com/66cafe/66cafe_development/issues/457)。既有页面按任务清单迁移，本文生效不代表迁移已完成。

- 搜索与用户业务筛选必须由后端执行，包括关键字、名称/编码、状态、分类、作用域、维度和组合条件。前端负责提交条件与展示结果。
- 禁止取前 N 条、当前页、缓存或循环拉取的数据，再用 `filter` / `includes` / `filterOption` 实现搜索；禁止请求失败后静默回退到本地搜索。静态选项需要可搜索交互时也遵循后端搜索合同。
- 后端在已授权租户和数据范围内先过滤，再计数、稳定排序和分页。`totalCount` 与返回项使用同一查询条件；禁止用当前页长度充当总量。原有完整树/集合接口须明确完整性，新增分页接口保持既有调用契约。
- 远程选择器传递关键字并禁用组件的本地二次过滤；选中项回显独立保留。树搜索由后端返回匹配节点及允许查看的祖先上下文，前端只负责组树与展开。
- 查询、重置和翻页使用同一已提交条件快照；条件变化重置页码。旧请求不能覆盖新条件结果；失败保留可诊断错误态。
- 展示转换、勾选状态、合并去重和编辑中的未保存数据处理可留在前端；这些处理不能承担搜索结果集裁剪或替代后端权限校验。
- 接口缺少条件或分页能力时，先补后端合同及消费者；记录依赖，禁止以固定上限本地过滤宣称完成。新增或复用 CRUD 模板时须核对真实查询链，参考页既有行为不自动构成例外。

回归按 [Testing Standards 的后端搜索检查](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/testing-standards.md#%E5%90%8E%E7%AB%AF%E6%90%9C%E7%B4%A2%E5%9B%9E%E5%BD%92)执行；历史方案中的本地搜索约定需在原任务记录被替代范围，保留历史原文。

### 设置页分组与间距

适用于新增设置项和本次改动涉及的设置组；已有页面保持未涉及分组的交互。

- **先归组，再放字段。** 多主题设置页以用户可独立完成的配置任务为组。已有合适主题时把字段放入该组；新主题复用同页标准折叠面板，首次进入默认收起。独立的单主题编辑页可直接展示表单。多主题页面需要常驻表单或默认展开时，在页面方案中记录用户任务和理由。
- **标题用于浏览，展开用于编辑。** 标题行的箭头、字号、行高、对齐和键盘操作沿用标准组件。可选摘要显示已保存状态；首次配置显示「尚未配置」，有改动时单独标记草稿。收起再展开保留输入；只读与权限状态沿用现有合同。
- **操作跟随保存范围。** 独立保存的设置组将保存、重置放在组内；统一保存的页面保留页面级操作。校验失败时展开错误所在组，并将焦点移至首个需要修正的字段。
- **同级间距归父容器，内部留白归组件。** 同列面板沿用所在区域的间距尺度，每条边界只由一层提供间距。租户设置页沿用 16 px；嵌套容器分别排列自己的直接子项，避免叠加子项外边距。折叠、展开或因权限隐藏一组后，可见相邻组保持同一间距。
- **在组合页面验收。** 检查首次进入、展开编辑、收起重开时的标题、草稿和相邻边界；涉及权限或统一保存时，加验隐藏组或跨组错误定位。记录真实页面与状态；组件测试与页面视觉验收分别记录。

## 2) 请求层与命名

- 必须：API 请求走统一请求层（`requestClient`/生成 client），禁止在视图层直接拼接裸 fetch。
- 必须：共享 `requestClient` 已统一持有 `/api` baseURL；手写业务 API wrapper 只能传相对业务路径（如 `/identity/users`、`/feature-management/definitions`），禁止再写 `'/api/...'`，否则会发成 `/api/api/...`。
- 必须：手写 wrapper 只能通过共享语义入口消费响应，固定为 `requestWrapped`、`requestBody`、`requestRaw` 三类；业务 API 文件禁止内联 `responseReturn`。
- 必须：generated client 的特殊响应语义统一登记在共享 `src/web/packages/api-client/src/response-mode.ts`；四应用的 `generated-client-response-mode.manifest.ts` 仅作兼容导出，禁止在 `request.ts` 堆 URL 分支。
- 必须：读取型请求统一走 Query 工厂（如 `createBodyQuery`、`createWrappedQuery`），禁止业务目录直接裸用 `useQuery`。
- 必须：首批治理目录中的视图层禁止直接调用 generated `use*Query`，应改由模块级 composable + Query 工厂收口。
- 必须：命名遵循“领域 + 动词”（如 `useTenantListQuery`、`createStoreDevice`）。

✅ 正例：
```ts
const { data } = await requestClient.get('/app/tenants')
```

❌ 反例：
```ts
const { data } = await requestClient.get('/api/app/tenants')
// 共享 baseURL 已经是 '/api'，这里会请求成 '/api/api/app/tenants'
```

证据：
- `src/web/apps/backoffice-admin/src/api/request.ts`
- `src/web/apps/backoffice-admin/src/api/request-semantics.ts`
- `src/web/apps/backoffice-admin/src/api/query-factory.ts`
- `src/web/packages/api-client/src/response-mode.ts`
- `src/web/apps/backoffice-admin/src/api/generated-client-response-mode.manifest.ts`
- `src/web/apps/touch-console/src/api/generated-client-response-mode.manifest.ts`
- `src/web/apps/ops-console/src/api/generated-client-response-mode.manifest.ts`
- `src/web/apps/hq-governance/src/api/generated-client-response-mode.manifest.ts`
- `src/web/apps/backoffice-admin/src/api/request-semantics.ts`
- `src/web/apps/touch-console/src/api/request-semantics.ts`
- `src/web/apps/ops-console/src/api/request.ts`
- `src/web/apps/hq-governance/src/api/request.ts`
- `src/web/scripts/lib/api-client-ownership.mjs`
- `src/web/scripts/api-client-ownership.manifest.json`
- `src/web/scripts/request-query-governance.manifest.json`
- [前缀与响应语义经验](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/notes/lessons/frontend-api/2026-10-18-api-prefix-and-response-ownership.md)（原事件与验证由正文引用）

验证：
```bash
pnpm -C src/web check
pnpm -C src/web verify:api-client-ownership
pnpm -C src/web verify:request-query-governance
pnpm -C src/web test:unit
```

## 3) 交互稳定性

- 必须：关键控件配置 `data-testid`，用于稳定自动化测试。
- 必须：错误态展示可诊断信息（非敏感）。
- 必须：失败提示使用后端返回的业务原因、字段校验、状态或 HTTP status；兜底文案表达“服务未返回错误详情”。代码与测试中的失败文案应保持可诊断，避免无业务原因、无字段、无状态的空泛句式。

✅ 正例：
```vue
<button data-testid="tenant-create-submit">创建</button>
```

❌ 反例：
```vue
<button>提交</button>
```

验证：
```bash
pnpm -C src/web verify:data-testid
```

## 4) Design System & Theme Governance

### Token Ownership

- 必须：设计 tokens 的单一事实源为 `@vben-core/design` 包级（`src/web/packages/@core/base/design/src/design-tokens/`），而非 app/page 层。
- 必须：新增 token 时同步评估三层映射面：`@vben-core/design`（CSS Variables）→ `@vben/tailwind-config`（Tailwind theme）→ `useAntdDesignTokens()`（AntDV token bridge）。
- 必须：Token 命名采用语义化（`--primary`、`--background`、`--foreground`、`--border`、`--radius` 等），禁止页面级临时变量（如 `--btnGold66`）。

✅ 正例：
```css
/* src/web/packages/@core/base/design/src/design-tokens/default.css */
:root {
  --primary: 0 100% 25%;
  --background: 0 0% 100%;
  --foreground: 210 6% 21%;
}
```

❌ 反例：
```css
/* src/web/apps/backoffice-admin/src/views/tenant/styles.css */
:root {
  --tenant-card-bg: #f5f5f5; /* 禁止：app 级自造 token */
}
```

证据：
- `src/web/packages/@core/base/design/src/design-tokens/default.css`
- `src/web/packages/@core/base/design/src/design-tokens/dark.css`
- `src/web/packages/stores/src/modules/theme.ts`

验证：
```bash
# 检查是否有 app 级自造 token
rg -n "^\s*--[a-z]" src/web/apps --type css | grep -v "node_modules"
```

### Layering (CSS vars → Tailwind → AntDV → apps)

- 必须：Tailwind 主题语义色通过 `@vben/tailwind-config` 复用 CSS Variables 映射（`hsl(var(--xxx))`），禁止在 `apps/*/tailwind.config.mjs` 中重复定义 tokens。
- 必须：AntDV 优先通过 `useAntdDesignTokens()` + `ConfigProvider` 消费 CSS Variables；当前为**部分映射**（非全量同源），覆盖 `colorPrimary`、`colorError`、`colorBorder`、`borderRadius` 等核心 token。
- 必须：所有 app 统一从 `bootstrap.ts` 装配 `@vben/styles` 与 `@vben/styles/antd`，禁止逐 app 分叉样式入口。
- 必须：组件消费 tokens（CSS Variables / Tailwind utility classes / AntDV token），不得硬编码主题色（如 `#D4A76A`、`#290000`）。

✅ 正例：
```ts
// src/web/internal/tailwind-config/src/index.ts
export default {
  theme: {
    extend: {
      colors: {
        primary: 'hsl(var(--primary))', // 引用 CSS var
      },
    },
  },
};
```

❌ 反例：
```ts
// src/web/apps/backoffice-admin/tailwind.config.mjs
export default {
  theme: {
    extend: {
      colors: {
        primary: '#D4A76A', // 禁止：硬编码主题色
      },
    },
  },
};
```

证据：
- `src/web/internal/tailwind-config/src/index.ts`
- `src/web/packages/effects/hooks/src/use-design-tokens.ts`
- `src/web/apps/backoffice-admin/src/bootstrap.ts`
- `src/web/apps/hq-governance/src/bootstrap.ts`
- `src/web/apps/ops-console/src/bootstrap.ts`
- `src/web/apps/touch-console/src/bootstrap.ts`

验证：
```bash
# 检查是否有硬编码主题色
rg -n "#[0-9A-Fa-f]{6}" src/web/apps --type vue --type ts | grep -v "node_modules"
# 检查 apps 是否重复定义 tokens
rg -n "theme.*extend.*colors" src/web/apps/*/tailwind.config.mjs
```

### Theme Contract (.dark / data-theme)

- 必须：深色模式由 `html.dark` class 控制（在 `dark.css` 中定义 `.dark { ... }` 覆盖）。
- 必须：主题预设由 `html[data-theme="..."]` 控制，允许与 `.dark` 组合（如 `.dark[data-theme="custom"]` 覆盖优先级最高）。
- 必须：`zIndexPopupBase = 2000` 属当前 AntDV 主题桥接固定约束，不可随意修改。

✅ 正例：
```css
/* src/web/packages/@core/base/design/src/design-tokens/dark.css */
.dark {
  --background: 222.34deg 10.43% 12.27%;
  --foreground: 0 0% 95%;
}

.dark[data-theme='custom'] {
  --primary: 46 65% 52%; /* 深色 + custom 主题组合 */
}
```

❌ 反例：
```css
/* 禁止：新增第二套暗黑机制 */
.night-mode {
  --background: #000;
}
```

证据：
- `src/web/packages/@core/base/design/src/design-tokens/dark.css`
- `src/web/packages/effects/hooks/src/use-design-tokens.ts`（zIndexPopupBase 固定值）

验证：
```bash
# 检查深色模式定义
rg -n "^\.dark" src/web/packages/@core/base/design/src/design-tokens/dark.css
# 检查主题预设定义
rg -n "data-theme=" src/web/packages/@core/base/design/src/design-tokens/
```

### Change Policy & Anti-patterns

**变更政策**：
- 新 token 进入标准前需同步评估 design / tailwind / AntDV 映射面，确保三层一致性。
- 优先复用现有语义 token 名称；若确需新增变量，必须同时更新 `default.css`、`dark.css`、Tailwind theme.extend（如需）、`useAntdDesignTokens`（如需）。

**反模式清单**：
- ❌ 在页面/组件中直接写 hex 主题色（必须回到 CSS vars）
- ❌ 在 `apps/*/tailwind.config.mjs` 中复制 tokens（应转发到 `@vben/tailwind-config`）
- ❌ 全局覆盖 AntDV 样式（优先 `ConfigProvider` theme.token，CSS 覆盖必须限定作用域）
- ❌ 避免大量 Tailwind arbitrary values（必要时应进入共享 `tailwind-config`）
- ❌ 新增第二套暗黑机制（只用 `html.dark`）

证据：
- `src/web/packages/styles/src/antd/index.css`（AntDV CSS 覆盖限定作用域示例）

验证：
```bash
# 检查硬编码色值
rg -n "#[0-9A-Fa-f]{6}" src/web/apps --type vue --type ts | grep -v "node_modules"
# 检查全局 AntDV 覆盖
rg -n "\.ant-" src/web/packages/styles --type css | grep -v "scoped"
```

### Verification & Evidence

**设计系统完整性验证**：
```bash
# 前端检查
pnpm -C src/web check
pnpm -C src/web test:unit

# Token 一致性检查
rg -n "--primary|--background|--foreground" src/web/packages/@core/base/design/src/design-tokens/

# 主题运行时验证（手动）
# 1. 启动 dev server: pnpm -C src/web dev:backoffice
# 2. 浏览器控制台切换主题: document.documentElement.classList.toggle('dark')
# 3. 检查 CSS Variables 是否正确应用
```

**证据文件清单**：
- Design Tokens: `src/web/packages/@core/base/design/src/design-tokens/default.css`, `dark.css`
- Tailwind Config: `src/web/internal/tailwind-config/src/index.ts`
- AntDV Bridge: `src/web/packages/effects/hooks/src/use-design-tokens.ts`
- Theme Store: `src/web/packages/stores/src/modules/theme.ts`
- App Assembly: `src/web/apps/*/src/bootstrap.ts`（4 个 app）
- AntDV Overrides: `src/web/packages/styles/src/antd/index.css`

## 5) Shared Shell & Sidebar Contract

- 必须：sidebar / topbar / content shell 的默认 contract 落在共享包层，而不是 app 层覆写。当前 SoT 落点包括 `src/web/packages/@core/preferences/src/config.ts`、`src/web/packages/@core/preferences/src/preferences.ts`、`src/web/packages/@core/composables/src/use-is-mobile.ts`、`src/web/packages/@core/ui-kit/layout-ui/src/vben-layout.vue`。
- 必须：共享默认值对齐为 sidebar 展开宽度 `264px`、折叠宽度 `88px`、topbar 高度 `72px`、content compact width `2240px`。
- 必须：shared shell 的结构级切换在 `<=980px` 触发，作为 sidebar drawer / shell 收敛的统一断点；更细粒度的 `<=720px` 页面紧凑规则属于下游 workspace/页面切片，不在本条 shared shell contract 内硬编码。
- 必须：继续复用 `.dark` + `data-theme` 作为唯一主题运行时机制；shared shell sync 不得引入第二套 theme hook。
- 必须：优先修改共享包默认值，不得在 `src/web/apps/*/src/preferences.ts` 里写一次性 sidebar / header / content width 覆盖来规避共享 contract。
- 必须：在 sidebar contract 中补入视觉锚点：品牌表面、active state、留白/缩进、图标密度、折叠态观感。对于 `sidebar-ia-governance` 的 apply 版本，这些条目既属于 shared shell contract，也允许在 `backoffice-admin` 的左侧导航编排中落成 repo-native 表面。
- 必须：明确写出“视觉迁移不自动推导为默认首页切换 / 根路由改写”；但在已批准的 `sidebar-ia-governance` apply 范围内，允许对 `backoffice-admin` 做 sidebar route regrouping。
- 必须：shared shell contract 允许同步 sidebar 的 active / collapsed state 语义与可折叠行为；active-state 至少要求展开与折叠态共享同一激活导航来源与高亮语义；collapsed-state 至少要求共享壳层只收敛宽度、标题可见性与 drawer 行为。若执行 `sidebar-ia-governance` 的 backoffice rollout，可通过 route wrapper / redirect / activePath 等手段收口一级菜单分组，但不得借机重写默认 landing page。
- 必须：在交付边界中加入反例说明：shared shell 视觉收口不是静态 demo DOM 同构，也不是完成 route taxonomy 重写或默认 landing page 迁移的前置条件。
- 必须：若补充截图或人工视觉对比说明，只接受 repo-native runtime 作为主证据；外部静态 demo 或 `localhost:3000` 污染页只能记为诊断材料，不得作为完成证明。
- 必须：本条 shared shell contract 默认覆盖 handbook / derived docs / shared runtime synchronization；当 `sidebar-ia-governance` 进入 apply 阶段时，还包含 `backoffice-admin` 的 sidebar regrouping / branding rollout，但仍不包含默认首页切换、完整 `Feature Definitions Workspace` 页面级落地、`default.css` / `dark.css` token 修改，亦不扩展 `src/web/scripts/request-query-governance.manifest.json`。
- 必须：`index.md`、`doc-map.yml`、`doc-inventory.md` 的 handbook discoverability routing 不属于本条 change，相关收口由 `handbook-routing-sync` 承接；workspace shell 的 `tabs / hero / filters / overlay / toast` 细化与 `<=720px` 紧凑布局由 `workspace-structure-governance` 承接。

✅ 正例：
```ts
// src/web/packages/@core/preferences/src/config.ts
sidebar: {
  collapseWidth: 88,
  mixedWidth: 88,
  width: 264,
},
header: {
  height: 72,
},
app: {
  contentCompact: 'compact',
  contentCompactWidth: 2240,
}
```

❌ 反例：
```ts
// src/web/apps/backoffice-admin/src/preferences.ts
export const overridesPreferences = defineOverridesPreferences({
  sidebar: { width: 264 }, // 禁止：app 层临时分叉 shared shell
})
```

证据：
- `src/web/packages/@core/preferences/src/config.ts`
- `src/web/packages/@core/preferences/src/preferences.ts`
- `src/web/packages/@core/composables/src/use-is-mobile.ts`
- `src/web/packages/@core/ui-kit/layout-ui/src/vben-layout.vue`
- `src/web/packages/@core/ui-kit/layout-ui/src/components/layout-sidebar.vue`

验证：
```bash
pnpm -C src/web check
pnpm -C src/web test:unit
pnpm -C src/web build
```
