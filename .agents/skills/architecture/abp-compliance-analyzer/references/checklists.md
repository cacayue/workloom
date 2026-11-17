# ABP 合规性检查清单

以下清单基于 ABP 官方文档和最佳实践，按分析维度组织。每个检查项包含期望行为和常见反模式。

---

## 1. 架构与依赖

### 1.1 项目结构

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| 项目结构 | 遵循分层模板：Domain.Shared, Domain, Application.Contracts, Application, EntityFrameworkCore, HttpApi, Host | 缺少某一层，或额外添加了不应该存在的项目 | 检查 .csproj 文件和目录结构 |
| 依赖方向 | Domain 只依赖 Domain.Shared；Application 依赖 Domain 和 Contracts；EntityFrameworkCore 依赖 Domain；HttpApi 只依赖 Contracts；Host 依赖所有 | Application 直接引用 EF Core；Domain 依赖 Application；跨层循环依赖 | 检查 .csproj 中的 `ProjectReference` |
| 模块化 | 正确实现 `AbpModule`，模块间依赖声明清晰 | 模块配置混乱，依赖未声明 | 检查 `*Module.cs` 文件 |

### 1.2 仓储模式

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| 仓储接口 | 仓储接口定义在 Domain 层，实现放在 EntityFrameworkCore 层；仅对聚合根定义仓储，不为子实体定义 | 仓储接口定义在 Application 层；为子实体创建独立仓储 | 检查 `I*Repository.cs` 位置 |
| DbContext 使用 | 应用服务通过 `IRepository<T>` 访问数据，不直接使用 DbContext | 应用服务注入 DbContext 并直接查询 | 搜索 `DbContext` 在 Application 层的使用 |
| 自定义仓储 | 仅在需要复杂查询时定义自定义仓储接口；简单 CRUD 使用泛型 `IRepository<T>` | 为每个实体都创建自定义仓储 | 统计仓储接口数量 vs 实体数量 |

### 1.3 依赖注入

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| DI 注册 | 服务通过 `ITransientDependency` 等标记自动注册 | 手动调用 `AddScoped` 或 `AddTransient` | 检查类是否实现生命周期接口 |
| 构造函数注入 | 通过构造函数注入依赖，不直接 `new` | 在方法中直接实例化服务 | 检查构造函数参数 |

---

## 2. 领域模型

### 2.1 实体封装

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| 属性封装 | 属性使用 `private set`，通过公开方法修改状态；构造函数验证输入 | 所有属性公开且可随意修改（贫血模型） | 检查属性定义 `{ get; set; }` vs `{ get; private set; }` |
| 主构造函数 | 提供带参数的主构造函数（用于创建），并提供 `protected` 无参构造函数供 ORM | 缺少无参构造函数导致 ORM 失败；主构造函数未验证参数 | 检查构造函数数量和访问修饰符 |
| 集合初始化 | 集合属性在构造函数中初始化为空集合 | 未初始化导致 `NullReferenceException` | 检查 `ICollection<T>` 或 `List<T>` 属性 |

### 2.2 聚合根

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| 聚合根识别 | 聚合根继承 `AggregateRoot<T>`，子实体作为集合属性；聚合根作为一致性边界 | 对子实体直接使用 `Entity<T>` 且绕过聚合根修改 | 检查继承关系和集合属性 |
| 跨聚合引用 | 通过 ID 引用其他聚合，不使用导航属性 | 在聚合中添加其他聚合的导航属性 | 检查外键引用（应是 Guid 而非导航属性） |

### 2.3 领域事件

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| 事件发布 | 在聚合根内使用 `AddLocalEvent` / `AddDistributedEvent` 发布事件 | 在应用服务中手动发布事件 | 检查事件发布位置 |
| 事件契约 | 领域事件定义在 Domain.Shared 项目 | 事件定义分散在各层 | 检查 `*Event.cs` 或 `*Eto.cs` 位置 |

### 2.4 领域服务

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| 领域服务 | 使用 `DomainService` 基类，命名以 `Manager` 结尾；处理跨聚合逻辑或需要仓储查询的规则 | 在应用服务中实现复杂领域逻辑 | 检查 `*Manager.cs` 文件 |

---

## 3. 应用层

### 3.1 应用服务

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| 基类使用 | 继承 `ApplicationService`，实现接口；方法返回 DTO，不返回实体 | 返回实体；包含业务逻辑 | 检查 `class *AppService : ApplicationService` |
| 方法命名 | 遵循约定：`GetAsync`, `CreateAsync`, `UpdateAsync`, `DeleteAsync` 等 | 命名混乱（如 `GetBookAsync` 重复实体名） | 检查方法命名模式 |
| 批量操作 | 批量操作方法命名清晰（如 `GetListAsync`） | 混淆单数和批量操作 | 检查 `List` 后缀使用 |

### 3.2 DTO 设计

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| DTO 位置 | DTO 定义在 Application.Contracts 项目；输入 DTO 包含验证；输出 DTO 不含敏感信息 | DTO 放在 Application 项目；输出包含实体内部字段 | 检查 `*Dto.cs` 文件位置 |
| 对象映射 | 使用 Mapperly 或 AutoMapper 进行映射；在应用服务中注入映射器 | 手动赋值每个属性 | 检查 `IMapper` 或 `[Mapper]` 使用 |
| 输入验证 | 使用数据注解或 FluentValidation 验证输入；复杂验证可使用 `IValidatableObject` | 在应用服务中手动检查并抛出异常 | 检查 `[Required]`、`[StringLength]` 等注解 |

### 3.3 应用服务实现

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| 更新模式 | 调用 `UpdateAsync` 显式保存修改，不依赖 EF Core 自动跟踪 | 假设自动跟踪生效 | 检查 `await Repository.UpdateAsync` |
| 异常处理 | 抛出 `BusinessException`、`UserFriendlyException` 或 `EntityNotFoundException` | 抛出原始 `Exception` 或 `InvalidOperationException` | 检查 `throw new` 语句 |
| 时间处理 | 使用 `IClock.Now` 而非 `DateTime.Now` | 直接使用 `DateTime.Now` | 搜索 `DateTime.Now` |

---

## 4. 基础设施

### 4.1 EF Core 配置

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| 约定配置 | 在 `OnModelCreating` 中使用 `builder.ConfigureByConvention()` 和 Fluent API；配置表名、索引、长度等 | 遗漏约定配置；不使用 `HasMaxLength` 等 | 检查 `*DbContext.cs` 配置 |
| 迁移管理 | 使用 DbMigrator 项目应用迁移，而非直接 `update-database` | 仅用 EF Core 命令行，不利用种子数据 | 检查 Migrations 目录和 DbMigrator 项目 |
| 实体配置 | 为每个实体创建 `IEntityTypeConfiguration<T>` | 所有配置写在 `OnModelCreating` 中导致臃肿 | 检查 `*Configuration.cs` 文件 |

### 4.2 缓存

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| 分布式缓存 | 使用 `IDistributedCache<T>` 进行类型化缓存；设置过期时间 | 直接使用 `IDistributedCache` 手动序列化 | 检查缓存接口使用 |

### 4.3 事件处理

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| 本地事件 | 实现 `ILocalEventHandler<T>` 处理同一事务内事件 | 在事件处理中执行长时间操作 | 检查 `ILocalEventHandler` 实现 |
| 分布式事件 | 实现 `IDistributedEventHandler<T>` 处理跨模块/跨服务事件；ETO 定义在 Domain.Shared | 在同一事务中发送分布式事件（应使用 `AddDistributedEvent`） | 检查 `IDistributedEventHandler` 实现 |

### 4.4 后台作业

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| 后台作业 | 继承 `AsyncBackgroundJob<T>`，通过 `IBackgroundJobManager` 入队 | 在请求线程中执行耗时操作 | 检查 `AsyncBackgroundJob` 继承 |

---

## 5. 多租户

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| 多租户实体 | 实现 `IMultiTenant`，属性 `TenantId` 可为空 | 未实现接口导致数据泄露 | 检查 `IMultiTenant` 实现 |
| 自动过滤 | ABP 自动过滤查询，无需手动添加 `Where(t => t.TenantId == ...)` | 手动添加租户过滤，破坏通用性 | 搜索 `TenantId` 在 Where 中的使用 |
| 租户上下文 | 使用 `ICurrentTenant` 获取当前租户；使用 `CurrentTenant.Change()` 临时切换 | 硬编码租户 ID 或假设租户始终存在 | 检查 `CurrentTenant` 使用 |
| 租户解析 | 配置租户解析方式（域名、请求头等），ABP 自动处理 | 手动从请求中提取租户 | 检查 `TenantResolve` 配置 |

---

## 6. 授权

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| 权限定义 | 权限定义在 Application.Contracts 项目，使用 `PermissionDefinitionProvider` | 权限定义分散在多个项目或未注册 | 检查 `PermissionDefinitionProvider` |
| 权限使用 | 使用 `[Authorize]` 属性或 `CheckPolicyAsync` 方法 | 使用 `if (CurrentUser.IsInRole("Admin"))` 硬编码角色 | 检查 `[Authorize]` 和 `CheckPolicyAsync` |
| 所有权验证 | 在应用服务中验证当前用户是否拥有资源（如 CreatorId == CurrentUser.Id） | 依赖前端传递用户 ID 或忽略检查 | 检查所有权验证逻辑 |
| 多租户权限 | 定义权限时指定 `multiTenancySide`，控制租户/宿主可用性 | 所有权限对宿主和租户都开放 | 检查 `SetMultiTenancySide` |

---

## 7. 代码质量与通用实践

| 检查项 | 期望行为 | 常见反模式 | 扫描方法 |
|--------|----------|------------|----------|
| 异常本地化 | 抛出 `BusinessException` 时使用错误码，并通过 `AbpExceptionLocalizationOptions` 映射本地化字符串 | 硬编码错误消息 | 检查异常消息是否使用 `L["..."]` |
| 异步模式 | 方法命名 `Async` 后缀，避免 `.Result` 和 `.Wait()` | 同步调用异步方法导致死锁 | 搜索 `.Result` 和 `.Wait()` |
| 日志记录 | 使用基类 `Logger` 属性或注入 `ILogger<T>`；在关键操作记录日志 | 不记录错误或过度日志 | 检查 `Logger.` 使用 |
| 本地化 | 用户界面文本使用 `L["Key"]` 或注入 `IStringLocalizer` | 硬编码字符串 | 检查字符串硬编码 |
| 基类属性 | 利用基类提供的 `GuidGenerator`、`Clock`、`CurrentUser` 等属性，避免重复注入 | 手动注入已存在于基类的服务 | 检查 `CurrentUser` 等属性使用 |
| 审计字段 | 审计实体正确继承 `AuditedEntity` 或 `FullAuditedEntity` | 未使用审计基类导致审计字段缺失 | 检查继承链 |

---

## 检查优先级

### 🔴 高优先级（必须修复）
1. 违反分层依赖（如 Domain 依赖 Application）
2. 应用服务直接使用 DbContext
3. 实体属性完全开放（public set）
4. 未实现 IMultiTenant 导致数据泄露
5. 同步调用异步方法（.Result/.Wait()）
6. 硬编码权限检查而非使用策略

### 🟡 中优先级（建议修复）
1. 命名不规范（如方法名不遵循约定）
2. DTO 位置不正确
3. 缺少输入验证
4. 未使用领域事件发布业务变化
5. 手动租户过滤而非依赖自动过滤

### 🟢 低优先级（可选改进）
1. 代码注释不完善
2. 日志记录不够详细
3. 缺少配置类分离
4. 集合属性未初始化（有空引用风险但未发生）

---

## AST-Grep 扫描模式参考

```yaml
# 贫血模型检测
rule:
  pattern: public $TYPE $NAME { get; set; }
  inside:
    class:
      extends: AggregateRoot<$T>

# DbContext 在应用层使用
rule:
  pattern: $CONTEXT.DbSet<$ENTITY>
  inside:
    class:
      extends: ApplicationService

# 缺少异步后缀
rule:
  pattern: public Task<$T> $NAME($ARGS)
  constraints:
    NAME:
      regex: "^(?!.*Async$)"

# 同步等待异步
rule:
  pattern: $EXPR.Result
```
