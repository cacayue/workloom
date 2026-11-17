# ABP / EF Core：分页与领域边界

适用：应用服务、DTO、Repository、分页读取和实体建模。规范正文由 [后端规范](../../../../docs2/handbook/standards/backend/index.md) 持有；本卡给开发选择与真实实例。

## 应用层与查询

**项目硬约束**：Application.Contracts 持有 DTO/接口，Application 协调权限和用例，Domain 持有不变量，EF 层持有持久化实现。AppService 通过 Repository 抽象访问数据，返回 DTO；HttpApi 依赖 Contracts。详细范围见 [依赖规则](../../../../docs2/handbook/standards/backend/framework/common/dependency-rules.md) 与 [应用层](../../../../docs2/handbook/standards/backend/framework/common/application-layer.md)。

**分页步骤**：先确定身份/租户所有权和输入校验，再在同一过滤查询上计算 totalCount；对结果应用确定性排序、Skip/Take，物化并映射 DTO。响应沿实际 PagedResultDto（items/totalCount），参数沿 skipCount/maxResultCount。不要导入上游 page/pageSize 或另造 code/message/data 信封。

排序需能唯一定位结果次序；相同业务排序值需唯一键打破平局。offset 翻页期间数据变化仍可能移动页边界；是否采用游标由原 API 合同和消费者决定。查询规模大时检查索引、投影与生成 SQL，保持目标提供方的翻译语义。

**实例**：[SpecTemplateAppService.GetByGoodsAsync](../../../../src/backend/services/Coffee.Product/src/Coffee.Product.Application/Specs/SpecTemplateAppService.cs) 展示 goods/状态/关键字过滤、CountAsync、排序和数据库分页。它采用专门的 management ownership scope；`_dataFilter.Disable()` 与该所有权检查配套，禁止通用复制。现有排序示例也不能代替对新查询唯一性的判断。

[SpecTemplateAppService_Tests](../../../../src/backend/services/Coffee.Product/test/Coffee.Product.EntityFrameworkCore.Tests/Specs/SpecTemplateAppService_Tests.cs) 的 `Query_Should_Filter_By_Goods_Display_Name_Keyword` 与 `Query_Should_Page_In_Database_Query_Shape` 是相关验证起点。命令见 [三个场景](../shared/scenarios.md)。

## EF 与领域选择

读取按需 AsNoTracking、投影/Include，避免 N+1；通过现有 DbContext/Repository 配置维护租户、软删和审计语义。不要并发使用同一 DbContext。Entity 配置与迁移沿 [EF 规范](../../../../docs2/handbook/standards/backend/framework/data/ef-core.md)。

**方法参考**：聚合围绕必须原子成立的不变量划边界，页面需要一起展示的数据可用查询组合；实体具有跨属性变化的身份，值对象按属性相等并保护有效状态。引入包装类型前核对序列化、数据库映射、调用方和收益。来源为 [aggregate](../../architecture/aggregate-design-assistant/SKILL.md) 与 [value-object](../../architecture/value-object-entity-converter/SKILL.md) 的 Core Ideas/Guardrails；不复制生成脚本。

迁移设计核对旧/新应用兼容、回填、锁与恢复条件；执行继续沿 EF 工程和原环境授权。ECC 的 Prisma/Drizzle/Django 命令、Supabase RLS、主键类型和固定 SQL 调参未迁入；实际索引选择需目标数据库计划与规模证据。版本/许可缺口见来源清单。

最低验证：相关构建、查询/权限/分页测试；SQL 提供方差异需要对应数据库验证，内存或替身测试不能证明 PostgreSQL 行为。正式迁移和共享数据库写入不由本卡授权。

官方依据：[EF pagination](https://learn.microsoft.com/en-us/ef/core/querying/pagination)；ABP 精确行为沿目标10.0.2包、项目正文及其官方来源。完整来源处置见 [31项清单](../references/knowledge-sources.csv)。
