---
description: Standardize one backoffice CRUD page through governed AIDLC context when available, or through a bounded short-task lane when no active Initiative exists
agent: hephaestus
---

按受治理上下文改造一个存量 CRUD 页面，输出门禁证据。

> 命令层是人类触发入口；页面设计、开发与验收由 `rd-harness-page-ui` 统一管理，实际执行链为 `preflight -> crud-dual-template-governor -> crud-archetype-selector -> rd-harness-page-ui CRUD profile -> crud-page-remediation`。

**Input**
- `$1`: Initiative ID 或短任务标识（例如 `permission-definition-governance-page` / `short-task`）
- `$2`: Unit ID、任务描述关键字，或 short-task objective（例如 `goods` / `table-state-fix`）
- `$3`: 页面路径（例如 `src/web/apps/backoffice-admin/src/views/product/goods/index.vue`）

**Steps**

1. 读取任务上下文（必须）：
   - `@docs2/handbook/standards/crud/backoffice-crud-generation-workflow.md`
   - `@.agents/skills/rd-harness-auto/page-ui/SKILL.md`
   - `@.agents/skills/crud/crud-dual-template-governor/SKILL.md`
   - `@.agents/skills/crud/crud-archetype-selector/SKILL.md`
   - `@.agents/skills/crud/crud-tenant-scaffold/SKILL.md`
   - `@.agents/skills/crud/crud-category-scaffold/SKILL.md`
   - `@.agents/skills/crud/references/crud-ui-best-practices.md`（UI 规范参考）
   - 若 `$1` 对应 active AIDLC Initiative：
     - `@.gos/rd/aidlc-docs/manifest.json`
     - `@.gos/rd/aidlc-docs/initiatives/$1/initiative.json`
     - 解析并读取 `requirementsRef`、`workflowPlanRef`、`unitRefs`、`auditRef`、`stateRef`
   - 若不存在 active AIDLC Initiative：
     - 将本次请求视为 `short-task` lane
     - 必须读取 `@$3` 以及直接关联文件，作为 bounded evidence

2. 先消费 repo-native preflight verdict（必须）：
   ```bash
   pnpm -C src/web run crud:preflight --path "$3" --mode standardize --goal "$2" --json
   ```
   - 严禁在命令内自行重写 lane 判定逻辑；以 preflight JSON 为唯一 routing truth
   - 若 verdict.lane=`governed`，沿 verdict 的 `recommendedCommand` / `relatedActiveInitiatives` 继续 governed lane
   - 若 verdict.lane=`short-task`，才允许继续 bounded short-task standardization
   - 若 verdict.lane=`unknown`，只允许返回 verdict 的 `missingFacts`；禁止自由追问

3. 读取范式参考（必须）：
   - `@src/web/AGENTS.md`
   - `@docs2/handbook/guides/crud-template-adoption.md`
   - `@src/web/apps/backoffice-admin/src/views/saas/tenant/components/TenantTable.vue`
   - `@src/web/apps/backoffice-admin/src/views/saas/tenant/composables/useTenantTable.ts`
   - `@src/web/apps/backoffice-admin/src/views/saas/tenant/datas/TableData.ts`
   - 若 `$3` 属于 tree/workbench archetype，补读 `@src/web/apps/backoffice-admin/src/views/product/category/index.vue`
   - `@$3`

4. 先走 wrapper / router 决策链，再执行改单：
   - 先消费第 2 步的 preflight verdict；lane 由 repo-native verdict 决定，不再手工猜测
   - 再由 `crud-archetype-selector` 基于 active Initiative artifacts，或 short-task 的 target page + anchor 语义判定 list/tree archetype
   - 使用 `rd-harness-page-ui` 建立并校验匹配的 `CRUD/LIST` 或 `CRUD/TREE` 页面 contract，产出 `design_review_context`
   - 由 `crud-page-remediation` 消费 contract，编排 executor、验证与回写证据
   - `governed` lane 下若稳定 refs 或目标 Unit 不完整，停止改单并要求先补齐 artifacts
   - `short-task` lane 下若工作已超出单页及其直接关联文件，或 IA / 状态 / responsive / a11y / shell parity 仍不清楚，停止改单并升级为受治理 AIDLC Initiative；必要时运行 `/plan-design-review` 做 review-only 补全

5. 仅实现一个任务（`$2` 对应条目），并执行：
   - 结构收敛：`index + components + composables + datas + __tests__`
   - 权限收敛：ABP code + `hasAccessByCodes`
   - 三态收敛：loading/empty/error 统一路径
   - `data-testid`：`<domain>-<component>-<action>`
   - 页面只作为 page adapter：可承载业务字段、权限、文案和 data flow，不得重新拥有标题、查询、section、footer 或 inline-action baseline
   - 若 active Initiative 的 refs 已声明 shared workspace contract，则默认结构必须优先落到 `ListCrudLayout + shared workspace primitives` 或 tree bridge，而不是继续复制 page-local shell
   - 若 active Initiative 的 refs 已引入 `WorkspaceQueryField` / `WorkspaceInlineActions` seam，必须优先消费这些 seam，而不是继续追加页面私有 query / inline-actions baseline
   - `saas/tenant` 与 `product/category` 只作为 list/tree anchor 的回归与语义参考，禁止复制其 page-local wrapper 作为新的默认实现
   - 若缺失 `shared-workspace-primitive-contract.md`，不得宣称 default entry path 已切换
   - 若页面出现特殊需求，优先新增 shared props / slots / variants；若仍需 page-level 例外，必须先在 active AIDLC Initiative 或 handbook 显式登记原因、边界与回收路径
   - `short-task` lane 只允许单页整改；若已涉及 shared contract、default-entry、权限模型扩面、API 契约扩面或多页 rollout，必须停止并升级为受治理 AIDLC Initiative
   - 样式收敛：
     * 翻译键路径正确（避免 `page.product.goods.*` 应为 `page.product.goodsPage.*`）
     * 主要操作按钮使用 `type="primary"`
     * 查询栏垂直居中（`QueryBar` 使用 `items-center`）
     * Ant Design 组件样式覆盖（如 `a-space` 负边距问题）
   - `plan-design-review` 只负责审 Requirements、Workflow Plan 与 Units 的设计完整性；它不是模板生成器，也不替代本命令的执行链

6. 运行门禁并输出 AC→Evidence：
   ```bash
   pnpm -C src/web verify:crud-workspace-governance
   pnpm -C src/web check
   pnpm -C src/web verify:data-testid
   pnpm -C src/web test:unit
   ```
   页面验收：`runtime status` / `service health` → `gstack-browse` → `gstack-qa-only`。记录 `E2E_DEFERRED_BY_REPOSITORY_POLICY`；只有明确授权后才执行 `python tools/dev-cli/dev.py test run`。

7. 更新任务进度（仅本条）：
   - `governed` lane：输出目标 Unit 对应的结构化 AC→Evidence，交由 RD Harness Acceptance 持久化
   - `short-task` lane：输出结构化 AC→Evidence 与 scope / risk

**Guardrails**
- 只允许改动 `backoffice-admin` 相关页面与其拆分文件
- 一次只做一个任务，不得顺手改无关页面
- 若未先经过 wrapper / router 决策链，禁止直接把 `crud-tenant-scaffold` / `crud-category-scaffold` 当作一线入口
- 缺失 `accessCodes` 或 AC 定义时，Fail-Closed 停止并报告
- 若引入 `query baseline`、`hero baseline`、`inline action baseline`、`footer baseline` 一类 page-local wrapper、helper class 或 scoped CSS，且未先提升到 shared contract，则 Fail-Closed 停止并报告
- 若 active Initiative 声明 default entry path 已切换，但缺失 shared contract 文档或 `.agents/skills/crud/references/commands/*.md` 同步证据，Fail-Closed 停止并报告
- 若 `governed` lane 缺失稳定 refs、目标 Unit、anchor、AC→Evidence 或 required gates，Fail-Closed 停止并报告
- 若 `short-task` lane 实际已超出单页及其直接关联文件，或需要 shared-contract / multi-page rollout，Fail-Closed 停止并报告
