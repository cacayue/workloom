# 新增或变更跨端 HTTP 接口

1. 沿字段、方法、路径找全复用路由和消费者。已有数据直接用；明确请求、成功示例、缺省、null、空列表及错误语义，确认旧端可读。
2. 领域内复用 oRPC + Zod，核根导出与 Host 实际解码和各返回点。桌面经共享客户端按 outputSchema 校验；feature 封装请求及 Query/Mutation，追到缓存和页面。
3. 类型与回归覆盖直接双方；从 HTTP 实发已知请求，核状态、报文与业务结果。有页面再查加载与刷新。

## 现有案例：Provider 列表与刷新

[Host 路由](../../../apps/server/src/transport/http/routers.ts)对应[三个入口](../../../packages/contracts/src/provider/providers-contract.ts)：`GET /api/providers` 读快照，`POST /api/providers/refresh` 全量检测，`POST /api/providers/refresh-instance` 按 `instanceId` 检测。共用[列表响应契约](../../../packages/contracts/src/provider/provider-protocol.ts)：`providers` 必有，`drivers` 可选。

桌面端的[列表查询](../../../apps/desktop/src/features/providers/api/queries.ts)复用 [oRPC 客户端](../../../apps/desktop/src/api/orpc-client.ts)，由契约校验响应。
