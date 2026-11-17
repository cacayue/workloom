# 请求职责与接口表达

本参考选择性改编 WG frontend-request-skill 的职责/错误/刷新/取消/上传题纲，以及 backend/shared/api-contract-template 的接口表达结构；[来源和许可](../references/wg-skills-adoption.md)。uniapp-request 归入同一专题，不另建请求执行器。

## 本地请求合同

**项目硬约束**：[前端规范](../../../../docs2/handbook/standards/frontend-standards.md) 与现有客户端持有响应、分页、错误语义。先识别调用路径：生成 SDK / 手写 wrapper → 应用 request-semantics → 共享客户端。手写业务 wrapper 使用相对业务路径，共享客户端已有 `/api` 前缀。

[request-semantics](../../../../src/web/packages/effects/request/src/request-client/request-semantics.ts) 明确 body/data/raw；[response-mode](../../../../src/web/packages/api-client/src/response-mode.ts) 持有生成客户端适配；[Tenant API](../../../../src/web/apps/backoffice-admin/src/views/saas/tenant/api/tenant.ts) 的 getTenantList 用 body，增改用 raw/status。按选定语义消费一次，不能自动多解一层或丢掉 status/header。

[Query factory](../../../../src/web/apps/backoffice-admin/src/api/query-factory.ts) 负责其消费者的 key/source/enabled 等查询机制；查询 key 应体现实际身份、条件与分页合同。新读取型请求遵循规范使用 Query 工厂；原有手动调用仅作当前事实记录，本轮文档整理不改业务实现。

## 题纲与适配

| 观察点 | 开发时具体检查 | 本库未迁入的上游默认 |
| --- | --- | --- |
| 失败反馈 | HTTP、业务拒绝、解析失败分别沿原责任方；页面错误态可恢复；避免重复提示 | code/message/data、showError反向语义、吞掉全部5xx提示 |
| 登录过期 | 并发失败/刷新只有明确 owner；刷新失败终止等待队列并按合同退出；403与401分开 | Storage-only、固定错误码、固定回跳页 |
| 重复操作 | 提交忙态、防止重入；服务端按业务幂等键保障副作用；失败/取消可恢复 | 固定1000ms去重与统一自动重试 |
| 取消与竞态 | 请求结束/卸载释放监听；取消传输与忽略旧响应各自有证据；写请求重试需原合同 | 用统一时间窗假定所有任务幂等 |
| 上传 | 核对文件来源、大小/类型边界、multipart字段、鉴权、返回状态、进度/取消与最终资源地址 | 默认Base64、把临时文件路径当持久化URL |

上传/文件/权限的端差异交 [uni-app 矩阵](../frontend/uniapp.md)；取消与刷新只在有真实消费者时实现，不为了清单新建功能。Web wrapper 与 uni.request 的传输接口不同，沿真实工程适配，不能把 Axios 合同假定为小程序原生合同。

## 接口说明怎样写

沿原 Contract/OpenAPI/DTO 维护源补齐：方法与路径、调用身份和权限、请求字段类型/必填/空值/校验、响应结构、状态与错误、分页排序、并发/幂等、相关生产者和消费者。时间字段明确时区与序列化语义，金额明确单位和精度；未知项留具体 owner/查证位置。

例：Tenant 列表的手写调用是 `GET /saas/tenants`（客户端追加 `/api`），输入 filter/skipCount/maxResultCount，输出 items/totalCount；页面要求 Host 上下文。API 全路径、授权和字段最终仍从当前后端/生成合同核对。不要为此生成第二份 api-contract.md。

验证入口：`pnpm -C src/web verify:api-client-ownership`、`pnpm -C src/web verify:request-query-governance` 及受影响请求测试；变更真实传输/身份再沿原测试标准选集成边界。本轮仅整理知识，未执行网络业务调用。
