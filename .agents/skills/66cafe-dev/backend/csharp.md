# C#：类型、空值、集合与生命周期

适用：业务 DTO、领域方法、异步查询与资源操作。先读 [版本和规范](../shared/project-map.md)；以下为语言机制与项目选择，新增语言特性以目标 csproj、SDK 为准。

## 类型与空值

**框架机制**：值类型赋值复制值，引用类型赋值复制引用；`record` 提供值相等语义，嵌套可变成员仍需单独处理。实体身份延续用现有实体模型；仅在业务相等与不变量有实际收益时引入值对象。

`string?` 表达可能为空；nullable 注解参与编译分析，不替代运行时校验。`!` 只压制警告，外部 JSON/数据库/用户输入仍要在信任边界校验。`null`、空字符串、缺字段可能各有业务意义，更新 DTO 尤其不能用默认值抹平它们。

**项目约束**：DTO 在 Application.Contracts，格式校验在应用边界，领域不变量在实体/领域服务；错误沿已有 BusinessException/本地化错误码。不要复制来源中的通用异常到所有业务情形。

**本地示例**：[SpecTemplateAppService](../../../../src/backend/services/Coffee.Product/src/Coffee.Product.Application/Specs/SpecTemplateAppService.cs) 的 `GetByGoodsAsync` 使用 `input.GoodsId is { } goodsId` 收窄可空 ID。它说明可空参数的分支处理，不授予跨租户查询权限。

## 集合与 LINQ

`IEnumerable<T>` 可能延迟执行，重复枚举可能重复工作；`IQueryable<T>` 还受数据库提供方可翻译范围约束。先在服务器完成过滤、排序、分页，再物化结果。只需要一次存在性时选择存在性查询；需要总数和当前页时保持相同过滤源。避免为映射少量返回字段加载整个导航图。

列表按访问模式选择：顺序迭代用现有 List；频繁键查找可用 Dictionary；去重可用 HashSet，比较规则需符合领域。不要为一次循环引入新缓存或全局集合。数据库查询和内存集合的性能、大小写与空值语义需要分别验证。

## 异步、取消与资源

**方法参考**：[async-concurrency](../../quality-assurance/async-concurrency-pattern-recommender/SKILL.md) 的 Core Ideas/Decision Heuristics。I/O 沿调用链 await；取消传给实际 I/O；避免 `.Result`/`.Wait()` 阻塞。有限且相互独立的任务才考虑 WhenAll；共用 DbContext 的操作顺序等待。需要并发时先说明上限、失败传播、顺序与副作用幂等，默认不新增队列框架。

创建且拥有的 `IDisposable` 用 `using`，`IAsyncDisposable` 用 `await using`；退出作用域时释放，包括异常路径。DI 容器管理的依赖按其生命周期释放，不由借用方随意 Dispose。流必须在读取完成后释放，不能返回已退出资源作用域的延迟枚举。

**实例边界**：上述 `GetByGoodsAsync` 的 using 只恢复数据过滤器作用域；实际跨租户能力还依赖 `_ownershipScope.ApplyManagementScope`。不能把 `_dataFilter.Disable()` 作为通用查询模板。

## 性能与验证

采纳 [performance-aware](../../quality-assurance/performance-aware-coding-assistant/SKILL.md) 的“先观察热点再比较”方法；保留输入规模、分配/耗时、取消和结果等价证据。Span、pool、并行和固定阈值均按真实瓶颈再选。

最低验证：目标项目构建＋已有相关测试；覆盖可空/空集合、取消/失败与资源释放的实际改变。分页详见 [场景](../shared/scenarios.md)。本卡不要求修改未受影响业务代码。

来源：[C# nullable](https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/null-safety/nullable-reference-types)、[using](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/statements/using)；项目硬约束见 [Application 层](../../../../docs2/handbook/standards/backend/framework/common/application-layer.md)。其他来源选段/未迁入内容见 [31项清单](../references/knowledge-sources.csv)。
