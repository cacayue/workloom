---
description: Optimize one backoffice functional page through a bounded short-task lane, and escalate to governed CRUD/AIDLC when the scope is no longer page-scoped
agent: hephaestus
---

直接针对一个功能页面做约束内优化，适用于功能页整改、体验收敛、结构拆分与测试补齐；若命中相关 active AIDLC Initiative 或范围已经超出单页，就必须升级为受治理 CRUD / AIDLC 路径。

**Input**
- `$1`: 页面路径（例如 `src/web/apps/backoffice-admin/src/views/order/detail/index.vue`）
- `$2`: 优化目标关键字（可选，例如 `layout` / `state` / `permissions` / `testid` / `performance` / `all`）

**Steps**

1. 先消费 repo-native preflight verdict（必须）：
   ```bash
   pnpm -C src/web run crud:preflight --path "$1" --mode optimize --goal "${2:-}" --json
   ```
   - 严禁在命令内自行重写 lane 判定逻辑；以 preflight JSON 为唯一 routing truth
   - 若 verdict.lane=`governed`：
     - 立即停止当前 lane
     - 输出命中的 `relatedActiveInitiatives`、`reason` 与 `recommendedCommand`
     - 引导回受治理 CRUD lane，不得继续 `/page-optimize`
   - 若 verdict.lane=`short-task`：
     - 才允许进入 bounded remediation
     - 必须显式声明本次 `scope / out-of-scope / 风险`
   - 若 verdict.lane=`unknown`：
     - 只允许返回 verdict 的 `missingFacts`
     - 禁止输出“请重新描述需求”这类自由追问

2. 读取强制上下文：
   - `@src/web/AGENTS.md`
   - `@docs2/handbook/guides/crud-template-adoption.md`
   - `@.agents/skills/rd-harness-auto/page-ui/SKILL.md`
   - 若 `$1` 属于受治理 CRUD 目录，补读 `@docs2/handbook/standards/crud/backoffice-crud-sustainability.md`
   - `@$1`
   - `!` 列出页面同目录结构：`ls -R "$(dirname "$1")"`
   - `!` 在同模块下查找相邻页面：`rg -n "Page|useAccess|data-testid|loading|empty|error" "$(dirname "$1")/.."`

3. 建立参考范式（必须）：
   - 优先读取同模块下一个已稳定页面作为直接参考
   - 若目标页是列表/表格型：补读 `@src/web/apps/backoffice-admin/src/views/saas/tenant/components/TenantTable.vue`
   - 若目标页是树/工作台型：补读 `@src/web/apps/backoffice-admin/src/views/product/category/index.vue`
   - 若涉及路由、权限、API hooks：补读相邻 `composables` / `datas` / `#/api/*` 现有实现

4. 先诊断后优化（必须输出问题清单）：
   - 使用 `rd-harness-page-ui` 选择页面 profile 与 `DELTA` contract，记录本次 Contract IDs、查询事务、动作、状态、响应式断言和证据要求
   - 结构是否散装：是否需要收敛为 `index + components + composables + datas + __tests__`
   - 权限是否缺失：按钮/操作区是否使用 ABP code + `hasAccessByCodes`
   - 三态是否统一：loading / empty / error 是否为统一处理路径
   - 交互是否一致：查询栏、工具栏、表格/表单、抽屉/弹窗是否符合模块现有范式
   - 可测性是否足够：`data-testid` 是否采用 `<domain>-<component>-<action>`
   - 可复用性是否达标：优先复用现有 `#/api/*` hooks、共享组件与组合函数

5. 在第 1 步 verdict=`short-task` 时，才允许在 bounded short-task lane 内直接改造一个页面：
   - 只优化 `$1` 及其直接关联拆分文件
   - 可按需要拆出 `components` / `composables` / `datas` / `__tests__`
   - 保持现有业务语义与路由契约，不做页面级“重设计”
   - 仅在 repo-native preflight verdict=`short-task` 且范围仍是单页时，才允许沿用这条轻量整改 lane
   - 如页面本质为 CRUD，也只能套用 Tenant / Category archetype 的局部规则；不得把本命令当成受治理 CRUD 的旁路入口
   - 若目标页属于受治理 CRUD 页面，页面只作为 page adapter：可定义业务字段、权限、文案和 data flow，不得重新拥有标题、查询、section、footer 或 inline-action baseline
   - 若目标页属于受治理的 list/tree workspace 页面，优先复用 shared workspace primitives 或对应 bridge，避免继续叠加 page-local shell baseline
   - 若目标页已可消费 `WorkspaceQueryField` / `WorkspaceInlineActions` seam，必须优先落到这些 shared seam，而不是继续追加页面私有 query / inline-actions baseline
   - `saas/tenant` 与 `product/category` 仅是 list/tree anchor 的回归参考，禁止复制其 page-local wrapper 作为新的默认实现
   - 若目标页声称切到 shared workspace default entry path，但缺失 contract 文档或命令入口同步证据，必须 fail-closed
   - 若目标页存在特殊需求，优先通过 shared props / slots / variants 暴露；若仍需 page-level 例外，必须先在 active AIDLC Initiative 或 handbook 显式登记原因、边界与回收路径
   - 一旦整改范围扩散到以下任一项，必须停止 `/page-optimize` 并先升级为受治理 AIDLC Initiative：
     - shared workspace primitives / shared seam 变更
     - archetype bridge / default-entry contract 变更
     - 两个及以上受治理页面
     - 权限模型或 API 契约扩面
     - 真实用户路径 / `python tools/dev-cli/dev.py test run` 级义务

6. 运行门禁并输出证据：
   ```bash
   pnpm -C src/web verify:crud-workspace-governance
   pnpm -C src/web check
   pnpm -C src/web verify:data-testid
   pnpm -C src/web test:unit
   ```
   页面验收：`runtime status` / `service health` → `gstack-browse` → `gstack-qa-only`。记录 `E2E_DEFERRED_BY_REPOSITORY_POLICY`；只有明确授权后才执行 `python tools/dev-cli/dev.py test run`。

7. 输出结果（必须结构化）：
   - preflight 结论（是否命中 related active AIDLC Initiative）
   - scope / out-of-scope / 风险
   - 优化前问题列表
   - 改动文件清单
   - 问题 → 修复 → 证据 映射
   - 门禁结果与未完成风险

**Guardrails**
- related-AIDLC preflight 未完成前，禁止开始改单
- 若 repo-native preflight verdict=`governed`，必须停止本 lane 并返回受治理 CRUD lane
- 只允许改动目标页面与其直接关联文件，不得顺手跨模块重构
- bounded lane 只输出结构化 AC→Evidence，不修改受审 AIDLC Unit
- 缺失权限码、API 契约或关键路由上下文时，Fail-Closed 停止并报告
- 若整改范围触及 shared primitives、shared seam、archetype contract、default-entry contract、多页 rollout、权限模型扩面或真实用户路径义务，必须先升级为受治理 AIDLC Initiative
- 若优化需要新增 `query baseline`、`hero baseline`、`inline action baseline`、`footer baseline` 一类 page-local wrapper、helper class 或 scoped CSS，且未先提升到 shared contract，则 Fail-Closed 停止并报告
- 若已经存在明确 AIDLC Unit，或 preflight 已命中 related active AIDLC Initiative / Unit，应优先使用 `/crud-standardize <initiative> <unit> <page-path>`
