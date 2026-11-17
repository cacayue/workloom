---
description: Audit backoffice-admin CRUD pages against standardized rules in governed AIDLC lane (read-only)
agent: prometheus
subtask: true
---

审查 `backoffice-admin` 的 CRUD 页面一致性，不修改代码。

该命令是 read-only 的 governed 审查入口，不承担 `short-task` lane 的直接整改或旁路路由职责。

**Input**
- `$1` (optional): Initiative ID（例如：`permission-definition-governance-page`）

**Steps**

1. 选择 Initiative：
   - 若提供 `$1`，直接使用
   - 否则运行：
   ```bash
   node -e 'const m=require("./.gos/rd/aidlc-docs/manifest.json"); console.log(m.initiatives.map(x=>x.initiativeId).join("\n"))'
   ```
   并从 `relatedActiveInitiatives` 选择目标 Initiative。
   - 若当前不存在可用 active Initiative，Fail-Closed 停止，并提示改走 bounded short-task lane 的匹配入口

2. 读取 Initiative 上下文：
   注入并阅读：
   - `@.gos/rd/aidlc-docs/manifest.json`
   - `@.gos/rd/aidlc-docs/initiatives/$1/initiative.json`
   - 解析并读取 `requirementsRef`、`workflowPlanRef`、`unitRefs`、`auditRef`、`stateRef`
   - `@.agents/skills/crud/references/crud-ui-best-practices.md`（UI 规范参考）

3. 只审查 `src/web/apps/backoffice-admin/src/views/**`：
   - 范式一致性（Page + TenantTable 组件化拆分）
   - 权限 gating（ABP code + `hasAccessByCodes`）
   - 三态一致性（loading/empty/error）
   - `data-testid` 命名与覆盖
   - 测试准备度（__tests__/Vitest）
   - 样式与对齐：
     * 翻译键路径正确性（`page.*.displayName.*` 等）
     * 按钮样式一致性（主要操作使用 `type="primary"`）
     * 查询栏对齐（`QueryBar` 使用 `items-center`）
     * Ant Design 组件样式覆盖（如 `a-space` 的 `marginBottom`）

4. 输出报告（不改代码）：
   - 全量页面分级（高/中/低）
   - Top5 漂移页面与原因
   - 对应改造任务建议（映射到 Unit）
   - AC→Evidence 建议模板
   - 若报告发现当前问题更适合作为 bounded short-task 而非 active task 执行，明确标注“可转 short-task lane”，但不在本命令内直接修改代码

**Guardrails**
- Read-only：禁止 write/edit
- 禁止扩展到 backoffice-admin 之外
- 结论必须引用具体文件路径
- 不得把 `/crud-audit` 当成 short-task lane 的替代入口
