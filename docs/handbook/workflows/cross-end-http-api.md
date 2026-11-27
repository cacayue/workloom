# 新增或变更跨端 HTTP 接口

从 Host 路由、共享契约或桌面端请求函数接手任务时，先沿同一份报文找齐生产方与消费方，再确定改动范围。

1. **判断是否需要接口。** 从需求中的字段、方法或路径查找已有调用。如果现有响应已经提供所需数据，直接使用它。新增操作若返回同一种数据，可以复用已有响应类型和校验规则。列出复用该报文的路由。
2. **约定报文。** 明确 HTTP 方法、路径、请求参数和成功响应，给出能判断结果对错的示例。说明字段的业务含义，以及缺省、`null`、空列表和错误响应在当前场景的含义。变更已有接口时，核对旧调用方是否仍能处理新报文。
3. **接通契约与 Host。** 在共享契约包对应领域复用或定义纯 TypeScript 类型，核对包入口的导出。在实际路由读取请求并构造响应；外部输入按接口约定解码。构造响应对象时可以用 `satisfies` 或已有返回类型约束检查字段名与类型。核对所有复用同一契约的返回点。
4. **接通直接消费者。** 桌面端在所属 feature 的 API 模块复用或更新 Zod schema，使解析结果满足共享类型；请求函数把方法、路径、schema 交给 `requestJson`。跟到页面或缓存的实际读写处，核对加载、刷新是否得到相同形状。仅交付 Host API 时，从 HTTP 入口验证。
5. **验证并交付。** 运行覆盖改动包的类型检查和已有回归检查。通过实际入口发送约定的请求，用已知输入核对状态、响应字段和业务结果；有页面消费者时读回受影响的交互。报告实际命令、观察结果及未验证处。沿用[测试编写边界](../standards/engineering-and-writing.md#测试编写边界)。

## 现有案例：Provider 列表与刷新

[Host 路由](../../../apps/server/src/main.ts)中，`GET /api/providers` 读取快照，`POST /api/providers/refresh` 重新检测，两者都返回 `{ providers }`。空列表的成功响应为 `{"providers":[]}`。两处共同遵循[列表响应契约](../../../packages/contracts/src/provider/provider-protocol.ts)。当前路由直接构造该对象，尚未用响应类型约束最外层字段名。

桌面端的[两个请求函数](../../../apps/desktop/src/features/providers/api/requests.ts)共用[响应 schema](../../../apps/desktop/src/features/providers/api/schema.ts)。[HTTP 客户端](../../../apps/desktop/src/api/http-client.ts)实际执行校验；[Provider 页面](../../../apps/desktop/src/features/providers/providers-view.tsx)读取查询结果，由[刷新 Hook](../../../apps/desktop/src/features/providers/api/queries.ts)在成功后写回同一列表缓存。调整列表响应时，分别验证首次加载和手动刷新，以覆盖两个生产路径。
