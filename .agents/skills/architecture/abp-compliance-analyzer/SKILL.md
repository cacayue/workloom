---
name: architecture::abp-compliance-analyzer
description: 分析 ABP 项目或模块是否符合 ABP 框架的 DDD 模式、分层依赖、应用服务、授权、多租户等最佳实践。当用户提及"ABP 合规性分析"、"检查 ABP 代码是否符合规范"、"评估模块"、"审计 ABP 项目"、"ABP 代码审查"、"检查 ABP 架构"、"验证 ABP 实现"或类似要求时**必须**使用此技能。此技能用于扫描代码库并生成详细的合规性分析报告，指出问题及改进建议。
---

# ABP 合规性分析器

分析 ABP 项目或模块是否符合 ABP 框架的最佳实践，包括领域驱动设计（DDD）、分层依赖、应用服务模式、授权、多租户、基础设施等。根据检查清单逐项评估，生成结构化报告。

## 工作流程

### 1. 确定分析范围

询问用户要分析的模块或项目路径。如果用户没有指定，默认分析当前工作区或最近的 ABP 解决方案。

常见分析范围：
- 整个解决方案（Solution）
- 单个模块（如 `src/backend/services/Coffee.Order`）
- 特定层（如仅分析 Domain 层）

### 2. 获取代码结构

列出目标目录下的文件，识别项目结构：
- **Domain.Shared**: 共享领域常量、枚举、领域事件接口
- **Domain**: 实体、聚合根、领域服务、仓储接口
- **Application.Contracts**: DTO、应用服务接口、权限定义
- **Application**: 应用服务实现
- **EntityFrameworkCore**: 仓储实现、DbContext、迁移
- **HttpApi**: 控制器、API 端点
- **Host**: 启动配置、模块配置

### 3. 加载参考文件

分析开始前，读取以下参考文件以获取检查标准：
- `references/checklists.md` - 详细检查清单
- `references/report-template.md` - 报告格式模板

### 4. 逐项分析

针对每个检查维度，执行代码审查：

#### 分析技巧
- 使用 `grep` 或 `ast_grep_search` 定位关键模式（如 `AggregateRoot`、`ApplicationService`）
- 读取核心文件（实体类、应用服务、仓储接口）进行详细审查
- 对比检查清单中的"期望"与"常见反模式"
- 记录发现的问题、不符合项和符合项

#### 7 大检查维度

**维度 1: 架构与依赖**
- 检查项目结构是否遵循分层模板
- 验证依赖方向：Domain → Domain.Shared, Application → Domain + Contracts
- 确认仓储接口在 Domain 层，实现在 EntityFrameworkCore 层
- 检查是否存在循环依赖

**维度 2: 领域模型**
- 实体是否使用 `private set` 并暴露行为方法
- 聚合根是否正确继承 `AggregateRoot<T>`
- 构造函数是否验证输入
- 是否通过 ID 引用其他聚合而非导航属性
- 领域事件是否正确发布

**维度 3: 应用层**
- 应用服务是否继承 `ApplicationService`
- 方法命名是否遵循约定（`GetAsync`、`CreateAsync` 等）
- 是否只返回 DTO，不返回实体
- 更新方法中 ID 是否作为单独参数
- 是否显式调用 `UpdateAsync`

**维度 4: 基础设施**
- EF Core 配置是否正确（`ConfigureByConvention`）
- 是否使用 `IDistributedCache<T>` 进行缓存
- 事件处理器是否正确实现
- 后台作业是否继承 `AsyncBackgroundJob<T>`

**维度 5: 多租户**
- 租户相关实体是否实现 `IMultiTenant`
- 是否避免手动过滤 `TenantId`
- 是否正确使用 `CurrentTenant` 服务

**维度 6: 授权**
- 权限是否定义在 Application.Contracts
- 是否使用 `[Authorize]` 或 `CheckPolicyAsync`
- 是否避免硬编码角色检查

**维度 7: 代码质量**
- 是否使用 `BusinessException` 抛出领域异常
- 是否使用 `IClock.Now` 替代 `DateTime.Now`
- 是否遵循 async/await 模式
- 是否使用 `ITransientDependency` 进行 DI 注册

### 5. 生成报告

使用 `references/report-template.md` 模板生成 Markdown 报告，包含：
- 项目基本信息（名称、日期、分析范围）
- 总体评价（合格/基本合格/需整改）
- 各维度分析表格及问题描述
- 问题清单与改进建议（按优先级分类）
- 结论与下一步建议

### 6. 输出报告

将报告呈现给用户，可保存为文件或直接显示。建议保存路径：
- `.crud-audit-results/abp-compliance-report-{模块名}-{日期}.md`
- 或用户指定的路径

## 检查清单速查

### 关键检查点摘要

| 维度 | 关键检查点 | 快速验证命令/模式 |
|------|-----------|------------------|
| 架构 | Domain 仅依赖 Domain.Shared | `grep -r "ProjectReference" *.csproj` |
| 领域 | 实体属性使用 private set | `ast_grep_search` for `public string Name { get; set; }` |
| 应用 | 应用服务继承 ApplicationService | `class.*:.*ApplicationService` |
| 仓储 | 使用 IRepository<T> 而非 DbContext | 检查是否注入 `DbContext` |
| 多租户 | 实现 IMultiTenant | `class.*:.*IMultiTenant` |
| 授权 | 使用 [Authorize] 属性 | `\[Authorize.*\]` |

## 注意事项

- **不适用项**：如果某些检查项不适用于当前模块（例如未启用多租户），在报告中注明"N/A"（不适用）。
- **缺失文件**：如果无法确定某些项（如未提供某些文件），在报告中指出"需要补充"。
- **基于证据**：分析结果必须基于实际代码，避免臆测。引用具体文件路径和行号。
- **建设性反馈**：不仅指出问题，还提供改进示例或引用 ABP 文档。
- **范围调整**：如果用户提供了具体的分析需求（如只关注领域模型），可调整分析范围。

## 报告优先级定义

- **🔴 高优先级**：影响可维护性、安全性、性能的严重问题（如错误使用 DbContext、违反聚合边界）
- **🟡 中优先级**：不符合最佳实践，但可后续优化（如命名不规范、缺少验证）
- **🟢 低优先级**：可选的改进建议（如代码风格、文档注释）

## 示例输出

分析完成后，报告应包含如下内容：

```markdown
# ABP 项目合规性分析报告

**项目名称**: Coffee.Order 模块  
**分析日期**: 2025-03-26  
**分析范围**: 完整模块（Domain + Application + EF Core）

## 总体评价
基本合格。项目整体遵循 ABP DDD 模式，但在仓储使用和实体封装上存在 3 处需要改进的问题。

## 1. 架构与依赖
| 检查项 | 状态 | 说明 |
|--------|------|------|
| 项目结构遵循分层模板 | ✅ | 正确分层：Domain, Application, EF Core |
| 依赖方向正确 | ✅ | Domain 仅引用 Domain.Shared |
| 仓储接口定义在 Domain 层 | ✅ | IOrderRepository 位置正确 |
| 应用服务使用 IRepository | ❌ | OrderAppService.cs:42 直接注入 DbContext |

## 2. 领域模型
| 检查项 | 状态 | 说明 |
|--------|------|------|
| 实体封装 | ⚠️ | Order.cs:15 Name 属性为 public set，应为 private |
| 聚合根正确使用 | ✅ | Order 继承 AggregateRoot<Guid> |
| 领域事件 | ✅ | 使用 AddLocalEvent 发布 OrderCreatedEvent |

## 问题清单与改进建议

### 🔴 高优先级
1. **修复 Application 层直接使用 DbContext**（OrderAppService.cs:42）
   - 问题：违反分层原则，应通过仓储接口访问数据
   - 建议：注入 `IRepository<Order>` 或使用自定义 `IOrderRepository`

### 🟡 中优先级
2. **完善实体属性封装**（Order.cs:15）
   - 问题：Name 属性可直接修改，破坏封装性
   - 建议：改为 `public string Name { get; private set; }`，提供 `ChangeName()` 方法

## 结论
该模块整体架构合理，建议优先修复高优先级问题以符合 ABP 最佳实践。
```

## 扩展与集成

- 可结合 `architecture::arch-review-abp` skill 进行更深入的架构审查
- 可与静态代码分析工具（如 Roslyn 分析器）配合使用
- 分析结果可用于指导重构或代码审查清单
