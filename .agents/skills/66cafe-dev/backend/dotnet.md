# .NET / ASP.NET Core：请求与依赖

适用：Host 配置、应用服务依赖和请求错误诊断。本轮参考 Product 的 net10.0 工程，不推断全仓版本一致；版本证据见 [项目映射](../shared/project-map.md)。

## 请求管线

**框架机制**：中间件按注册顺序进入，可调用下一项或短路；响应从已进入的链返回。认证建立身份，授权判断该身份能否执行操作。更改顺序会影响错误处理、租户解析和端点身份。

**项目约束**：先读目标 Host 的 Module、ConfigureServices 与 OnApplicationInitialization。保持现有 ABP UoW、认证授权、租户与异常链；业务代码不通过新增中间件绕过它们。入口分别受应用权限与数据所有权约束，客户端隐藏按钮不能替代服务端授权。

**实例**：[ProductHttpApiHostModule](../../../../src/backend/services/Coffee.Product/src/Coffee.Product.HttpApi.Host/ProductHttpApiHostModule.cs) 是查注册与管线的入口；[TenantAppService](../../../../src/backend/host/backoffice-core/saas/backend.SaasService/AppServices/TenantAppService.cs) 展示构造注入、Authorize 和继承扩展。

## DI 生命周期

Transient 每次解析创建；Scoped 在同一 scope 内复用；Singleton 在容器生命周期复用。长生命周期对象捕获 scoped 依赖会延长其使用范围；后台工作需要自己的 scope，不能复用已结束请求的 DbContext 或 HttpContext。

由容器创建的 disposable 由容器管理；手工创建资源由创建方负责。保持现有 ABP 注册模式，先查 DependsOn/服务替换/接口消费者，再新增注册，避免重复实例或把替换服务改成并行服务。

## 配置与日志

配置从 Host 已登记的 provider 组合读取，后加载的同名值可覆盖前值。用已有 Options 类型集中表达相关设置；`IOptions<T>`、`IOptionsSnapshot<T>`、`IOptionsMonitor<T>` 的读取/变更时机不同，依实际生命周期选择，不把运行中可变性默认加入所有配置。

必需设置在适当启动或调用边界验证，缺失时给出明确失败；日志用稳定消息模板和字段记录事件/关联身份，避免拼接整份请求体、密码、验证码、Token、连接串。向用户显示本地化、可诊断的错误；内部异常与安全日志保留原责任方。

**本地例子**：TenantAppService 构造函数接收 `IOptions<AbpDbConnectionOptions>`，它说明 Options 与 DI 的关系；本轮不读取其配置值。异常与 HTTP 映射沿 [应用层规范](../../../../docs2/handbook/standards/backend/framework/common/application-layer.md)，可配置映射需要查当前 Host，不能固定“某业务异常必为403”。

## 验证

检查模块依赖、服务注册和实际消费者；修改生命周期时用相关集成测试验证 scope 隔离/释放，修改配置时验证缺失与合法值。构建通过只证明源码条件，Host 可运行要沿原后端 runnable 与 runtime 标准另验。

官方依据：[中间件](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/middleware/?view=aspnetcore-10.0)、[DI](https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection/overview)、[Options](https://learn.microsoft.com/en-us/dotnet/core/extensions/options)、[日志](https://learn.microsoft.com/en-us/dotnet/core/extensions/logging)。Options/日志细项执行前按目标版本回读；本卡没有迁入 Node/Express 后端模板。
