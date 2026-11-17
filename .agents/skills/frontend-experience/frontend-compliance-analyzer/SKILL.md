---
name: frontend-compliance-analyzer
description: 分析 `src/web/**` 是否符合本仓库前端治理规范，包括 CRUD workspace 结构、请求层与命名、`data-testid` 稳定性、Design System / Theme contract、Shared Shell / Sidebar contract 与现有 verify 门禁衔接。当用户提及“前端合规性扫描”“前端规范审计”“检查 Vue/Vben 前端是否符合规范”“生成前端治理报告”“扫描 src/web 是否违规”“前端 architecture review / compliance report”或类似需求时，应优先使用此技能。
---

# Frontend 合规性分析器

针对 `src/web/**` 执行证据化前端治理审查，输出结构化 Markdown 报告。优先以 handbook 中的 **Source of Truth** 文档为裁决依据，再用现有 verify manifest、脚本和关键实现文件补强证据。

## 何时使用

- 用户要“扫描前端规范是否落地”
- 用户要“检查某个前端页面/模块是否符合 handbook”
- 用户要“生成前端治理/合规报告”
- 用户要“审计 request/query/data-testid/design token/sidebar contract”

## 工作流程

### 1. 确定分析范围

优先分析用户给定路径；若未指定，则默认分析 `src/web` 或其下具体 app / package / view 目录。

常见分析范围：
- 整个前端 monorepo（`src/web`）
- 单个应用（如 `src/web/apps/backoffice-admin`）
- 单个治理目录（如 `src/web/apps/backoffice-admin/src/views/saas/tenant`）
- 单个共享层（如 `src/web/packages/@core/ui-kit/layout-ui`）

### 2. 加载治理依据

先确认治理来源的权重：

1. **最高优先级：Source of Truth**
   - `docs2/doc-map.yml`
   - `docs2/handbook/standards/frontend-standards.md`
   - `docs2/handbook/standards/testing-standards.md`
2. **次级：执行化衍生规则**
   - `src/web/AGENTS.md`
3. **证据层：脚本 / manifest / 关键实现**
   - `src/web/package.json`
   - `src/web/scripts/api-client-ownership.manifest.json`
   - `src/web/scripts/request-query-governance.manifest.json`
   - `src/web/scripts/crud-workspace-governance.manifest.json`
   - `src/web/apps/backoffice-admin/src/api/request.ts`
   - `src/web/apps/backoffice-admin/src/api/query-factory.ts`
   - `src/web/packages/@core/base/design/src/design-tokens/*.css`
   - `src/web/packages/@core/preferences/src/config.ts`
   - `src/web/packages/@core/ui-kit/layout-ui/src/vben-layout.vue`

如果 SoT 与衍生文档冲突，以 SoT 为准，并在报告中明确说明。

### 3. 读取本技能参考文件

分析前读取：
- `references/checklists.md`
- `references/report-template.md`

### 4. 逐维度扫描

按以下维度审查：

1. UI-CRUD 结构
2. 请求层与命名
3. 交互稳定性（`data-testid` / error state）
4. Design System & Theme Governance
5. Shared Shell & Sidebar Contract
6. 门禁、验证与证据覆盖

### 5. 扫描方法

- 用 `grep` / `ast_grep_search` 定位模式与反模式
- 读取 SoT 中列出的证据文件，不要只看页面表层
- 优先复用现有 verify manifest 与脚本，而不是重新发明规则
- 报告所有结论都要回指到**具体文件路径**；能给行号时给行号
- 若某项无法确认，明确写“需要补充证据”，禁止臆测

### 6. 输出报告

按 `references/report-template.md` 输出完整 Markdown，默认建议保存到：

- `docs/18-Verify/frontend-report/frontend-compliance-report-{target}-{timestamp}.md`

## 分析重点

### A. UI-CRUD 结构

- 页面是否遵循 `src/views + src/features` 分层
- list/tree 是否仍落在受治理 archetype 内
- 是否把 page-local wrapper 误当成 shared baseline
- 是否对齐 tenant/category anchor page contract

### B. 请求层与命名

- 是否通过 `requestClient` / generated client / query factory
- 是否错误写成 `'/api/...'`
- 是否在业务文件中内联 `responseReturn`
- 是否越过 query factory 直接裸用 `useQuery`

### C. 交互稳定性

- 关键按钮、输入、提交流是否带 `data-testid`
- 错误态是否包含可诊断但不敏感的信息

### D. Design System & Theme Governance

- token 是否只从 `@vben-core/design` 出发
- 是否在 app/page 层自造 token
- 是否硬编码 hex 颜色
- Tailwind / AntDV 是否走共享桥接而非 app 分叉
- 是否引入第二套 dark mode 机制

### E. Shared Shell & Sidebar Contract

- 是否修改共享包默认值而不是 app 临时覆盖
- sidebar / header / content width 是否符合共享 contract
- 是否破坏 `.dark + data-theme` 主题运行时机制

### F. 门禁、验证与证据覆盖

- `src/web/package.json` 中的 verify/test/build 是否覆盖当前结论
- 当前问题是否已有 manifest / verify script 可以直接捕获
- 若没有现成门禁，报告中要指出“缺失的自动化检查位”

## 输出要求

- 报告语言：简体中文
- 输出必须是最终 Markdown 报告正文
- 不要输出解释性前言、代码围栏或闲聊
- 每个结论都要尽量给出路径；可选时附行号
- 对 metadata（扫描文件数、耗时、版本）若无包装器直接证据，统一写“需要补充证据”

## 注意事项

- `src/web/AGENTS.md` 是**衍生导航/执行文档**，不是最终裁决源
- `docs/18-Verify/**`、`docs/90-postmortems/**` 只能作为辅助诊断材料
- 若用户只关心单一维度，可裁剪分析范围，但仍要说明未覆盖维度

## 示例输出片段

```markdown
# Frontend 项目合规性分析报告

**项目名称**: backoffice-admin tenant workspace
**分析日期**: 2026-03-26
**分析范围**: src/web/apps/backoffice-admin/src/views/saas/tenant
**分析工具**: frontend-compliance-analyzer

## 总体评价
**综合评价**: ⚠️ 基本合格

## 2. 请求层与命名
| 检查项 | 状态 | 位置/文件 | 说明 |
|--------|------|-----------|------|
| 业务 wrapper 仅传相对路径 | ❌ | apps/backoffice-admin/src/views/foo/api/bar.ts:14 | 发现 `'/api/...'` 重复前缀 |
```
