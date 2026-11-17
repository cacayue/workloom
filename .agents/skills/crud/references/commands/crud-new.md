---
description: Generate a new backoffice CRUD page from governed AIDLC context when available, or from a bounded short-task context when no active Initiative exists
agent: hephaestus
---

按受治理上下文生成新 CRUD 页面，不是自由生成。

> 命令层是人类触发入口；页面设计、开发与验收由 `rd-harness-page-ui` 统一管理，实际执行链为 `preflight -> crud-dual-template-governor -> crud-archetype-selector -> rd-harness-page-ui CRUD profile -> crud-page-remediation`。

**Input**
- `$1`: Initiative ID 或短任务标识（例如 `permission-definition-governance-page` / `short-task`）
- `$2`: governed lane 的 Unit ID，或 short-task lane 的 entity/module 标识（例如 `product-goods`）
- `$3`: 目标目录（例如 `src/web/apps/backoffice-admin/src/views/product/goods`）

**Steps**

1. 读取强制上下文：
   - `@docs2/handbook/standards/crud/backoffice-crud-generation-workflow.md`
   - `@src/web/AGENTS.md`
   - `@docs2/handbook/guides/crud-template-adoption.md`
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
     - 必须补读 `$3` 的上级目录、目标页相邻文件与对应 archetype anchor，禁止跳过 bounded evidence 收集

2. 先消费 repo-native preflight verdict（必须）：
   ```bash
   pnpm -C src/web run crud:preflight --path "$3" --mode new --json
   ```
   - 严禁在命令内自行重写 lane 判定逻辑；以 preflight JSON 为唯一 routing truth
   - 若 verdict.lane=`governed`，必须沿 verdict 的 `recommendedCommand` / `relatedActiveInitiatives` 回到 governed lane
   - 若 verdict.lane=`short-task`，才允许继续 bounded short-task generation
   - 若 verdict.lane=`unknown`，只允许返回 verdict 的 `missingFacts`；禁止自由追问

3. 读取参考实现（禁止自由排版）：
   - `@src/web/apps/backoffice-admin/src/views/saas/tenant/components/TenantTable.vue`
   - `@src/web/apps/backoffice-admin/src/views/saas/tenant/composables/useTenantTable.ts`
   - `@src/web/apps/backoffice-admin/src/views/saas/tenant/datas/TableData.ts`
   - 若 `$2` 对应 tree/workbench archetype，补读 `@src/web/apps/backoffice-admin/src/views/product/category/index.vue`

4. 先走 wrapper / router 决策链，再执行生成：
   - 先消费第 2 步的 preflight verdict；lane 由 repo-native verdict 决定，不再手工猜测
   - 再由 `crud-archetype-selector` 基于 active Initiative artifacts，或 short-task 的 target page + anchor 语义判定 list/tree archetype
   - 使用 `rd-harness-page-ui` 建立并校验匹配的 `CRUD/LIST` 或 `CRUD/TREE` 页面 contract，产出 `design_review_context`
   - 由 `crud-page-remediation` 消费 contract，编排 executor、验证与回写证据
   - 只有在 archetype 已明确、target path 已明确时，才允许进入对应 executor
   - `governed` lane 下若稳定 refs 或目标 Unit 不完整，停止生成并要求先补齐 artifacts
   - `short-task` lane 下若目标已超出单页及其直接关联文件，或 IA / 状态 / responsive / a11y / shell parity 仍不清楚，停止生成并升级为受治理 AIDLC Initiative；必要时运行 `/plan-design-review` 做 review-only 补全

5. 生成文件（最小集合）：
   - `$3/index.vue`（Page 壳）
   - `$3/components/${2}Table.vue`
   - `$3/composables/use${2}Table.ts`
   - `$3/datas/TableData.ts`
   - `$3/__tests__/`（组件/组合函数至少各 1）

6. 约束要求：
   - API 调用优先复用现有 `#/api/*`（Orval + vue-query hooks）
   - 权限可见性必须使用 ABP code + `hasAccessByCodes`
   - 三态必须统一（loading/empty/error）
   - `data-testid` 命名必须 `domain-component-action`
   - 新页面只作为 page adapter：可定义业务字段、权限、文案和 data flow，不得重新拥有标题、查询、section、footer 或 inline-action baseline
   - 若 active Initiative 已声明 shared workspace contract，则列表页默认采用 `ListCrudLayout + shared workspace primitives`，不得自由生成新的 page-local shell baseline
   - 若 active Initiative 已引入 `WorkspaceQueryField` / `WorkspaceInlineActions` seam，必须默认消费这些 seam，而不是继续手写 query / inline-actions baseline wrapper
   - `saas/tenant` 与 `product/category` 仅是 list/tree anchor 的回归参考，禁止复制其 page-local wrapper 作为新页面 baseline
   - 若缺失 `shared-workspace-primitive-contract.md`，不得宣称 default entry path 已切换
   - 若页面存在特殊需求，优先通过 shared props / slots / variants 暴露；若仍需 page-level 例外，必须先在 active AIDLC Initiative 或 handbook 显式登记原因、边界与回收路径
   - `short-task` lane 只允许单页、边界明确的生成；若已涉及 shared contract、default-entry、权限模型扩面、API 契约扩面或多页 rollout，必须停止并升级为受治理 AIDLC Initiative
   - 样式与对齐规范：
     * 翻译键路径：使用正确的嵌套路径（如 `page.product.goodsPage.displayName.*`）
     * 主要操作按钮：使用 `type="primary"`（搜索、创建等）
     * 查询栏对齐：确保 `QueryBar` 使用 `items-center` 垂直居中
     * Ant Design 组件：必要时覆盖默认样式（如 `a-space :style="{ marginBottom: 0 }"`）
   - `plan-design-review` 只负责审 Requirements、Workflow Plan 与 Units 的设计完整性；它不是模板生成器，也不替代本命令的执行链

7. 运行门禁并输出证据：
   ```bash
   pnpm -C src/web verify:crud-workspace-governance
   pnpm -C src/web check
   pnpm -C src/web verify:data-testid
   pnpm -C src/web test:unit
   ```

   页面验收：`runtime status` / `service health` → `gstack-browse` → `gstack-qa-only`。记录 `E2E_DEFERRED_BY_REPOSITORY_POLICY`；只有明确授权后才执行 `python tools/dev-cli/dev.py test run`。

8. 回写任务进度：
   - `governed` lane：输出目标 Unit 对应的结构化 AC→Evidence，交由 RD Harness Acceptance 持久化
   - `short-task` lane：输出结构化 AC→Evidence 与 scope / risk
   - 输出 AC→Evidence 映射

**Guardrails**
- 只允许在 `$3` 及必要共享文件范围内改动
- 未声明 accessCodes / 验收门禁时，禁止生成并返回缺失项
- 禁止一次生成多个实体页面
- 若未先经过 wrapper / router 决策链，禁止直接把 `crud-tenant-scaffold` / `crud-category-scaffold` 当作一线入口
- 若生成结果需要新增 `query baseline`、`hero baseline`、`inline action baseline`、`footer baseline` 一类 page-local wrapper、helper class 或 scoped CSS，且未先提升到 shared contract，则 Fail-Closed 停止并报告
- 若 active Initiative 声称 default entry path 已切换，但缺失 shared contract 文档或命令入口同步证据，Fail-Closed 停止并报告
- 若 `governed` lane 缺失稳定 refs、目标 Unit、anchor、AC→Evidence 或 required gates，Fail-Closed 停止并报告
- 若 `short-task` lane 实际已超出单页及其直接关联文件，或需要 shared-contract / multi-page rollout，Fail-Closed 停止并报告
