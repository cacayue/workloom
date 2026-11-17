# Definition of Done v1 (DoD v1)

> **Source of Truth** | 创建时间: 2026-03-09 | 最后更新: 2026-10-17

## 适用范围

本标准的交付核对适用于 2026-03-09 起创建的新任务，既有任务可选择迁移。三类分类、Story 模板及 `verify-dod.sh` 适用于产品开发交付，按实际改动选择：

| 实际改动 | 完成检查 |
| --- | --- |
| 普通说明文档、排版、导航 | 核对事实、引用和受影响导航，运行适用的文档检查；复用 Issue/Plan，无需开发分类和 Story 模板 |
| 独立治理、Skill、工具或配置 | 核对规则及消费者，执行已有专项 validator 或相关行为测试；影响产品运行行为时同时执行受影响开发检查 |
| 前端、后端、纵向切片产品开发 | 使用下文三类分类与 Story 模板，执行 `verify-dod.sh` 和当前阶段适用检查；随附文档沿用同一任务 |

选择依据写入原任务记录，说明影响、实际命令和不适用理由。文件扩展名不能代替影响分析；任务含产品实现或行为变更时保留相应门禁。未进入三类开发交付的任务不调用分类脚本，不新增类型、跳过参数或占位证据。安全、数据保护、人工验收及提交/发布要求继续适用。

取舍与演变：[DoD分类适用范围](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/.agents/notes/decisions/engineering/2026-10-18-dod-classification-scope.md)；原修订及批准仍见[2026-10-17 ADR](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/decisions/adr/2026-10-17-dod-applicability.md)。

### 成功标准与交付核对

实施前按根 AGENTS 明确可观察的成功标准、关键假设和影响范围；复杂任务将步骤与验证方式对应，复用现有 Issue 或任务记录。交付时逐项对应成功标准、实际变更和验证证据，列明未验证项、原因及所需信息；证据缺失的条目保持未完成。测试选择、扩大验证与停止条件统一引用 [Testing Standards](https://code.firebytes.com.sg/mafutian/global-operating-system/-/blob/4f5c0f3a3562c0831bc6e4e1297a525be8656766/docs2/handbook/standards/testing-standards.md#%E6%B5%8B%E8%AF%95%E9%80%89%E6%8B%A9%E4%B8%8E%E8%B5%84%E4%BA%A7%E6%B2%BB%E7%90%86)，按当前阶段执行适用门禁。

### 有界 Bug 修复的人工验收交接

局部 Bug 修复按根 AGENTS 的“目标、适用规范条款、现有参考、复现方式”开始；依据明确后直接实施。原问题已复现、修复后同一场景通过、实际 diff 对照规范与参考通过，即报告“修复已验证，待人工验收”并交接。复用现有 Issue/结果记录，无需为该交接新建 Story、测试说明或验收文档。

交接简述：结果、原场景及修复后证据、规范对照、人工验收步骤；受阻时补充未验证项和所需信息。独立问题记录为后续事项。文档仅在改动导致内容失实、用户明确要求或适用治理条款要求时更新。

本交接是当前修复范围的结论；正式任务完成、提交、合并与发布继续按各自适用门禁裁决。测试范围统一按 `testing-standards.md` 的停止与扩大验证规则选择；当前阶段必要检查受阻即报告 BLOCKED 并交接。下文完整交付证据与任务模板在相应交付阶段适用，局部修复交接不自动升级为新功能纵向切片。

## 1. 业务目标

建立证据驱动的完成标准,消除 AI 自主开发中 90% 复现率的"假完成"模式:
- 文件创建即完成 → 要求真实实现
- 测试通过即完成 → 要求完整验证链
- 只做后端仍可推进 → 要求纵向切片完整交付

## 2. 任务类型分类

产品开发交付任务必须明确标注以下三类之一:

### [后端] - Backend Only
**定义**: 仅涉及后端代码变更,无前端集成需求

**适用场景**:
- API 端点实现 (Controller/Service/Repository)
- 领域模型设计 (Entity/Aggregate/Value Object)
- 数据库迁移 (Migration/Seed)
- 后端基础设施 (Middleware/Filter/Exception Handler)

**完成证据要求**:
- 改动文件清单 (所有修改的 .cs 文件及路径)
- 验证命令: `dotnet build src/backend/backend.Master.slnx`
- 测试结果: 单元测试 + 集成测试通过
- 可选: Swagger API 文档截图

### [前端] - Frontend Only
**定义**: 仅涉及前端代码变更,无后端 API 依赖或使用现有 API

**适用场景**:
- UI 组件开发 (Component/Composable)
- 页面布局实现 (Page/Layout)
- 状态管理 (Store/Pinia)
- 前端工具函数 (Utils/Helpers)

**完成证据要求**:
- 改动文件清单 (所有修改的 .ts/.vue 文件及路径)
- 验证命令: 按 `testing-standards.md` 选择 Focused/Affected 测试；提交前或高风险改动追加 `pnpm -C src/web check` + `pnpm -C src/web test:unit`
- 测试结果: 单元测试通过
- 可选: UI 截图或 Storybook 链接

### [纵向切片] - Vertical Slice
**定义**: 前后端完整用户流程,从 UI 交互到数据持久化的端到端实现

**适用场景**:
- 新增业务功能 (用户注册、订单创建、数据导出)
- 跨层修改 (UI + API + Database)
- 用户可感知的完整流程

**完成证据要求** (全部必须):
1. **改动文件清单**: 前端文件 (src/web/) + 后端文件 (src/backend/)
2. **验证命令**:
   - 后端: `dotnet build src/backend/backend.Master.slnx`
   - 前端: 按 `testing-standards.md` 选择 Focused/Affected 测试；提交前或高风险改动执行 `pnpm -C src/web check` + `pnpm -C src/web test:unit`
   - 浏览器验收: 测试标准选定的浏览器确定性交互取证 + `gstack-qa-only` 范围化 QA 报告
3. **测试结果**: 单元测试 + 集成测试通过；浏览器验收报告为 `PASS` 且开放发现为 `0`
4. **真实用户路径证据**:
   - 测试标准选定的浏览器截图序列，覆盖认证页、关键操作和最终状态
   - `gstack-qa-only` 报告与截图目录
   - E2E 状态: `E2E_DEFERRED_BY_REPOSITORY_POLICY`

**真实用户路径证据路径规范**:
- 参见 `testing-standards.md` 的浏览器验收证据规范
- Browse 证据目录: `test-reports/manual/{task-id}/browse/`
- QA 报告: `test-reports/gstack/qa-report-{target}-{date}.md`
- QA 截图目录: `test-reports/gstack/screenshots/`

## 3. 禁止模式 (Anti-Patterns)

以下模式将被机械校验脚本自动检测并拒绝:

### 3.1 空类占位 (Empty Class Placeholder)

**定义**: 创建空类/接口/抽象类,无任何实际实现

**反例 1 - 空类**:
```csharp
// ❌ 禁止: 空类占位
public class TenantService
{
    // 无任何方法或属性
}
```

**反例 2 - 仅空构造函数**:
```csharp
// ❌ 禁止: 仅空构造函数
public class TenantRepository
{
    public TenantRepository()
    {
    }
}
```

**正例 1 - 有实际实现**:
```csharp
// ✅ 允许: 有实际方法实现
public class TenantService
{
    private readonly ITenantRepository _repository;

    public TenantService(ITenantRepository repository)
    {
        _repository = repository;
    }

    public async Task<Tenant> GetByIdAsync(Guid id)
    {
        return await _repository.FindAsync(id);
    }
}
```

**正例 2 - 抽象基类 (豁免)**:
```csharp
// ✅ 允许: 抽象基类 (设计模式需要)
public abstract class BaseEntity
{
    public Guid Id { get; set; }
    public DateTime CreatedAt { get; set; }
}
```

**检测策略**: `grep -r "public class.*{[[:space:]]*}" src/backend/ --include="*.cs"` (排除 abstract class 和 interface)

### 3.2 测试通过即完成 (Test Pass as Done)

**定义**: 仅基于单元测试通过即认为纵向切片完成,缺少集成测试或浏览器验收证据

**反例 - 纵向切片仅有单元测试**:
```markdown
## 完成证据

### 测试结果
- ✅ TenantServiceTests.cs 通过 (10/10)
- ✅ TenantRepositoryTests.cs 通过 (8/8)

### 验证命令
dotnet test src/backend/tests/Coffee.Domain.Tests
```

**正例 - 纵向切片包含完整验证链**:
```markdown
## 完成证据

### 测试结果
- ✅ 单元测试: TenantServiceTests.cs 通过 (10/10)
- ✅ 集成测试: TenantApiTests.cs 通过 (5/5)
- ✅ 浏览器取证: `gstack-browse` 已覆盖登录、创建与最终状态
- ✅ QA 报告: `gstack-qa-only` 为 PASS，开放发现为 0
- E2E 状态: `E2E_DEFERRED_BY_REPOSITORY_POLICY`

### 验证命令
- 后端: `dotnet build src/backend/backend.Master.slnx`
- 前端: `pnpm -C src/web check`
- 浏览器验收: `gstack-browse` + 同页 CDP + `gstack-qa-only`

### 真实用户路径证据
- Browse 截图: `test-reports/manual/tenant-crud/browse/`
- QA 报告: `test-reports/gstack/qa-report-localhost-2026-09-07.md`
```

**检测策略**: 检查纵向切片任务文件是否包含测试标准选定的实际 driver、`gstack-qa-only` 与浏览器证据路径

### 3.3 只做后端仍可推进 (Backend Only for Vertical Slice)

**定义**: 纵向切片任务仅交付后端实现,无前端集成,无法形成完整用户流程

**反例 - 纵向切片缺少前端交付**:
```markdown
## 任务类型
[纵向切片] - Tenant CRUD 功能

## 改动文件清单
- src/backend/Coffee.Domain/Tenants/TenantService.cs
- src/backend/Coffee.Application/Tenants/TenantAppService.cs
- src/backend/Coffee.HttpApi/Controllers/TenantController.cs

## 验证命令
dotnet build src/backend/backend.Master.slnx
```

**正例 - 纵向切片包含前后端完整交付**:
```markdown
## 任务类型
[纵向切片] - Tenant CRUD 功能

## 改动文件清单

### 后端
- src/backend/Coffee.Domain/Tenants/TenantService.cs
- src/backend/Coffee.Application/Tenants/TenantAppService.cs
- src/backend/Coffee.HttpApi/Controllers/TenantController.cs

### 前端
- src/web/apps/admin/src/views/tenant/TenantList.vue
- src/web/apps/admin/src/views/tenant/TenantForm.vue
- src/web/apps/admin/src/api/tenant.ts

## 验证命令
- 后端: `dotnet build src/backend/backend.Master.slnx`
- 前端: `pnpm -C src/web check`
- 浏览器验收: `gstack-browse` + 同页 CDP + `gstack-qa-only`

## 真实用户路径证据
- Browse 截图: `test-reports/manual/tenant-crud/browse/`
- QA 报告: `test-reports/gstack/qa-report-localhost-2026-09-07.md`
```

**检测策略**: 检查纵向切片任务文件是否包含 `src/web/` 路径

## 4. 完成证据要求

所有任务必须提供以下证据:

### 4.1 改动文件清单
列出所有修改、新增、删除的文件及路径

**格式**:
```markdown
## 改动文件清单

### 新增
- src/backend/Coffee.Domain/Tenants/Tenant.cs
- src/backend/Coffee.Domain/Tenants/ITenantRepository.cs

### 修改
- src/backend/Coffee.EntityFrameworkCore/CoffeeDbContext.cs

### 删除
- src/backend/Coffee.Domain/Tenants/TenantOld.cs
```

### 4.2 验证命令
提供可直接执行的验证命令,证明变更可构建、可测试

**后端验证命令**:
```bash
dotnet build src/backend/backend.Master.slnx
dotnet test src/backend/tests/Coffee.Domain.Tests
```

**前端验证命令**:
```bash
pnpm -C src/web check
pnpm -C src/web test:unit
```

**纵向切片验证命令**:
```bash
dotnet build src/backend/backend.Master.slnx
pnpm -C src/web check
# 运行态准备后，执行测试标准选定的浏览器 + gstack-qa-only 浏览器验收
```

### 4.3 测试结果
提供测试执行输出或报告路径

**格式**:
```markdown
## 测试结果

### 单元测试
- ✅ TenantServiceTests.cs 通过 (10/10)
- ✅ TenantRepositoryTests.cs 通过 (8/8)

### 集成测试
- ✅ TenantApiTests.cs 通过 (5/5)

### 浏览器验收 (纵向切片必须)
- ✅ `gstack-browse`：登录、创建、最终状态均有截图与控制台/网络证据
- ✅ `gstack-qa-only`：报告 PASS，开放发现 0
- E2E 状态：`E2E_DEFERRED_BY_REPOSITORY_POLICY`
```

### 4.4 真实用户路径证据 (纵向切片必须)

纵向切片任务必须同时提供以下证据:

**确定性浏览器取证**
- Driver: Codex 默认 `gstack-browse` + 同页 CDP；自带 `codex-browser-cdp` 须用户明确选择
- 截图目录: `test-reports/manual/{task-id}/browse/`
- 覆盖: 认证身份、关键操作、控制台、网络与最终状态
- 使用 `codex-browser-cdp` 时，记录 `same_tab=true`、操作前采集证据、`health_complete=true`、`health_truncated=false`，并提供 console/network/runtime 三类证据。

**范围化 QA 报告**
- Driver: `gstack-qa-only`
- 报告路径: `test-reports/gstack/qa-report-{target}-{date}.md`
- 截图目录: `test-reports/gstack/screenshots/`
- 通过口径: `PASS` 且开放发现为 `0`

DoD 脚本只检查任务文本中的 driver、字段和值及证据路径是否完整；证据内容、artifact 可读性与 QA 结论仍由浏览器取证和人工审查确认。

## 5. 验证流程

### 5.1 手动验证步骤

1. **确定适用检查**: 按上表区分普通文档、独立治理与产品开发；产品开发任务包含 `[后端]` / `[前端]` / `[纵向切片]` 标记
2. **检查改动文件清单**: 必须列出所有变更文件
3. **执行验证命令**: 运行任务文件中提供的验证命令
4. **检查测试结果**: 确认所有测试通过
5. **检查真实用户路径证据** (纵向切片): 确认测试标准选定的浏览器与 `gstack-qa-only` 证据存在

### 5.2 自动化验证脚本

对适用三类分类的产品开发任务，使用机械校验脚本检查文本合规性；其他任务按上表执行专项检查。脚本通过仅证明其检查项:

```bash
src/web/scripts/verify-dod.sh <task-file>
```

**脚本功能**:
- 检查任务类型标注
- 检查纵向切片前端交付 (src/web/ 路径)
- 检查纵向切片浏览器验收证据 (测试标准选定的浏览器、`gstack-qa-only` 与证据路径)
- 检查禁止模式 (空类占位)

**退出码**:
- `0`: 验证通过
- `1`: 验证失败 (输出具体错误信息)

**使用示例**:
```bash
# 验证单个任务文件
src/web/scripts/verify-dod.sh docs2/corpus/07-stories/governance/epic-GOVERNANCE-AI-DEV/story-gov-001-dod-v1.md

# 批量验证目录下所有任务
src/web/scripts/verify-dod.sh docs2/corpus/07-stories/governance/epic-GOVERNANCE-AI-DEV/

# 验证 CI 强制范围（created_at >= 2026-03-09；仅 completed/done 任务执行完整 DoD）
# 其他生命周期状态会记录为 deferred，不要求提前具备最终浏览器验收证据。
src/web/scripts/verify-dod.sh --exclude-archive --dod-v1-scope docs2/corpus/07-stories/

# Dry-run 模式 (仅输出检查结果,不退出)
src/web/scripts/verify-dod.sh --dry-run <task-file>

# 跳过特定检查
src/web/scripts/verify-dod.sh --skip-checks=empty-class <task-file>
```

## 6. 边界案例处理

### 6.1 文档类任务
按本标准“适用范围”选择。纯说明内容执行文档检查；可执行 Storybook 示例按前端行为验证；治理和 Skill 文本按规则与消费者验证。普通文档无需等待新增任务类型。

### 6.2 性能优化类任务
- **归类**: 后端性能优化 → `[后端]`
- **归类**: 前端性能优化 → `[前端]`
- **证据要求**: 提供性能测试报告 (基准测试结果、优化前后对比)

### 6.3 基础设施类任务
按实际影响选择专项测试及发布前置；改变前后端运行行为时按受影响层执行开发检查（如后端 Docker 镜像优化 → `[后端]`）。独立工程治理复用原任务记录，无需等待新增分类。

## 7. 已知未完成项 (Known Incomplete Items)

任务可标注已知未完成项,但必须说明原因和后续计划:

**格式**:
```markdown
## 已知未完成项

- [ ] Tenant 删除功能的软删除逻辑 (依赖 ABP 框架升级,计划 Phase 1 完成)
- [ ] Tenant 列表的分页性能优化 (当前数据量 < 1000,暂不阻塞,计划 Phase 2 优化)
```

**原则**:
- 已知未完成项不应影响核心功能
- 必须提供后续计划或 workaround
- 不得用于规避 DoD 要求 (如"E2E 测试待补充"不可接受)

## 8. 审计要求

所有任务文件必须包含以下审计字段:

```yaml
---
created_at: 2026-03-09
created_by: AI Agent / Human Name
last_updated_at: 2026-03-09
last_updated_by: AI Agent / Human Name
---
```

## 9. 迁移指南

### 9.1 现有任务迁移 (可选)

现有任务可选择性迁移到 DoD v1:

1. 在任务文件开头添加任务类型标注
2. 补充完成证据章节
3. 运行 `verify-dod.sh` 验证合规性

### 9.2 新任务创建 (强制)

新产品开发任务必须使用标准模板；普通文档与独立治理按[适用范围](#适用范围)复用原Issue/Plan:

```bash
# 使用任务模板创建新任务
cp docs2/handbook/workflows/w1-dod-v2/templates/task.v1.md docs2/corpus/07-stories/<epic>/<story-id>.md
```

## 10. 参考文档

- **任务模板**: `docs2/handbook/workflows/w1-dod-v2/templates/task.v1.md`
- **测试标准**: `docs2/handbook/standards/testing-standards.md`
- **验证脚本**: `src/web/scripts/verify-dod.sh`
- **审计报告**: `docs/Verify/audits/ai/06-root-cause-summary.md`
- **治理宪法**: `CONSTITUTION.md`
- **执行入口**: `AGENTS.md`

---

**变更日志**:
- 2026-03-09: 初始版本创建 (Phase 0)

## 11. 维护计划

### 11.1 维护责任人

**主要责任人**: 项目架构师 / Tech Lead
**协作责任人**: QA Lead / DevOps Engineer

**职责分工**:
- **架构师**: DoD 标准演进、边界案例裁决、豁免审批
- **QA Lead**: 验证脚本维护、测试标准对齐、审计报告分析
- **DevOps**: CI/CD 集成、自动化流程优化、监控告警配置

### 11.2 更新周期

**定期审查**: 每季度一次（每 3 个月）
**触发条件**:
- 审计报告发现 CRITICAL 级别问题
- 连续 3 次任务验证失败率 > 30%
- 新技术栈引入（如新框架、新测试工具）
- 团队反馈 DoD 标准不适用或过于严格

**审查内容**:
1. 禁止模式检测规则有效性（误报率 < 20%）
2. 任务类型分类是否覆盖所有场景
3. 完成证据要求是否可执行
4. 豁免机制使用情况（豁免率 < 10%）
5. CI/CD 集成效果（自动化覆盖率 > 80%）

### 11.3 版本管理

**版本号规则**: `vMAJOR.MINOR.PATCH`
- **MAJOR**: 任务类型分类变更、核心证据要求变更
- **MINOR**: 新增边界案例、优化检测规则
- **PATCH**: 文档修正、示例更新

**当前版本**: v1.0.0 (2026-03-09)

**版本兼容性**:
- 向后兼容：新版本不应使已通过验证的任务失败
- 废弃通知：重大变更需提前 1 个月通知
- 迁移指南：每次 MAJOR 版本更新必须提供迁移指南

### 11.4 反馈机制

**反馈渠道**:
1. GitLab Issue: 标签 `dod-v1-feedback`
2. 团队会议: 每月 DoD 回顾会议
3. 审计报告: AI 审计发现的改进建议

**处理流程**:
1. 收集反馈 → 分类（bug / 改进建议 / 新需求）
2. 评估影响 → 优先级排序（CRITICAL / WARNING / SUGGESTION）
3. 实施改进 → 更新文档 + 验证脚本 + CI/CD
4. 通知团队 → 发布变更日志 + 培训材料

**响应时间承诺**:
- CRITICAL 问题: 48 小时内响应，1 周内修复
- WARNING 问题: 1 周内响应，1 个月内修复
- SUGGESTION: 1 个月内响应，下一季度审查时处理

### 11.5 监控指标

**关键指标**:
1. **验证通过率**: 目标 > 90%
2. **误报率**: 目标 < 20%
3. **豁免率**: 目标 < 10%
4. **平均修复时间**: 目标 < 2 小时
5. **CI/CD 集成覆盖率**: 目标 > 80%

**监控方式**:
- GitLab CI/CD 审计日志分析
- 每月生成 DoD 合规性报告
- 季度审查会议回顾趋势

**告警阈值**:
- 验证通过率 < 80%: 发送告警邮件
- 误报率 > 30%: 触发紧急审查
- 豁免率 > 15%: 评估标准是否过严
