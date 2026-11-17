# 三个开发场景的实际路径

以下为源码消费路径，链接绑定当前仓库；本库整理未执行产品测试。实施任务先恢复原 Issue、目标目录指令与 [Testing Standards](../../../../docs2/handbook/standards/testing-standards.md)。命令从仓库根执行，具体范围随实际 diff 选择。

## 后端分页查询

**请求**：为商品规格模板列表增加筛选并返回总数。

知识：[C#集合/空值](../backend/csharp.md) → [ABP分页](../backend/abp-efcore.md)。规范：[Application](../../../../docs2/handbook/standards/backend/framework/common/application-layer.md)、[EF](../../../../docs2/handbook/standards/backend/framework/data/ef-core.md)。

实现：[SpecTemplateAppService.GetByGoodsAsync](../../../../src/backend/services/Coffee.Product/src/Coffee.Product.Application/Specs/SpecTemplateAppService.cs)；对应 [测试](../../../../src/backend/services/Coffee.Product/test/Coffee.Product.EntityFrameworkCore.Tests/Specs/SpecTemplateAppService_Tests.cs) 的 Keyword 与 Database_Query_Shape 用例。检查权限/所有权→过滤→同源Count→排序/分页→DTO，保留真实合同行为。该方法的关闭过滤器与管理范围是一组专用实现，不能拆开照抄；新排序仍需唯一性检查。

```bash
dotnet build src/backend/services/Coffee.Product/src/Coffee.Product.Application/Coffee.Product.Application.csproj --no-restore
dotnet test src/backend/services/Coffee.Product/test/Coffee.Product.EntityFrameworkCore.Tests/Coffee.Product.EntityFrameworkCore.Tests.csproj --no-restore --filter 'FullyQualifiedName~SpecTemplateAppService_Tests'
```

先核对测试工程依赖与现有 assets，再运行；缺恢复产物不自动下载依赖。空结果、匹配总数/页内容、相同排序值、身份范围按实际改动选用例。数据库提供方行为与该测试边界分列。

## 前端搜索列表

**请求**：让租户列表搜索后从第一页开始，翻页保持已提交筛选。

知识：[TS查询模型](../frontend/typescript.md) → [Vue状态](../frontend/vue.md) → [AntDV列表](../frontend/ant-design-vue.md)。规范：[搜索筛选分页合同](../../../../docs2/handbook/standards/frontend-standards.md#搜索筛选与分页合同)。CRUD修改先读 [原链](../references/task-routing.md#crud)。

生产链：[TenantTable](../../../../src/web/apps/backoffice-admin/src/views/saas/tenant/components/TenantTable.vue) → [useTenantTable.fetchList](../../../../src/web/apps/backoffice-admin/src/views/saas/tenant/composables/useTenantTable.ts) → [getTenantList](../../../../src/web/apps/backoffice-admin/src/views/saas/tenant/api/tenant.ts)。规范要求输入草稿/已提交条件/页码分开；当前 Tenant 翻页读取即时 searchFormState.filter，尚不能证明快照隔离。后端得到 filter/skipCount/maxResultCount；响应 items/totalCount 直接消费。Tenant 是 Host 专属实例，其他页使用自己的权限/租户合同。草稿/提交分离另参考 [useBindingTable.onSearch/onReset](../../../../src/web/apps/backoffice-admin/src/views/device/binding/composables/useBindingTable.ts) 与其 [回归](../../../../src/web/apps/backoffice-admin/src/views/device/binding/composables/__tests__/useBindingTable.test.ts)；仅参考该状态边界，Binding 的全量读取/本地分页与直接 useQuery 不作为新分页模板。

```bash
pnpm -C src/web exec vitest run --dom apps/backoffice-admin/src/views/saas/tenant/components/__tests__/TenantTable.test.ts apps/backoffice-admin/src/views/saas/tenant/composables/__tests__/useTenantTable.test.ts
```

复验输入但未提交、提交回第一页、翻页保留条件、重置、空结果/错误及旧请求返回的实际合同。请求层改动再选 ownership/query gate，CRUD收尾继续保留原 Required checks。

## 表单弹窗提交

**请求**：租户编辑表单校验成功才提交，服务端失败可恢复。

知识：[TS字段语义](../frontend/typescript.md) → [AntDV Form/Modal](../frontend/ant-design-vue.md)。规范：同上前端与 [多语言](../../../../docs2/handbook/standards/localization-development-standard.md)。

生产链：[TenantModal.handleOk](../../../../src/web/apps/backoffice-admin/src/views/saas/tenant/components/TenantModal.vue) → [TenantTable.onModalSaved](../../../../src/web/apps/backoffice-admin/src/views/saas/tenant/components/TenantTable.vue) → [useTenantModal.handleSubmit](../../../../src/web/apps/backoffice-admin/src/views/saas/tenant/composables/useTenantModal.ts)。等待校验后发 saved 快照，父层处理真实响应/关闭/刷新；保留并发戳及不可变字段。事件名只表示前端提交意图，成功状态以服务端结果为准。

```bash
pnpm -C src/web exec vitest run --dom apps/backoffice-admin/src/views/saas/tenant/components/__tests__/TenantModal.test.ts apps/backoffice-admin/src/views/saas/tenant/composables/__tests__/useTenantModal.test.ts
```

复验校验失败不提交、忙态重复点击、服务端拒绝、成功关闭/刷新和再次打开。焦点、真实输入/弹层与浏览器证据按原页面合同另验，替身测试无法代替它们。
