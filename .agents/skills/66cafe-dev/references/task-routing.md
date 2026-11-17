# 开发能力路由

用户只需描述开发目标。选中后读原 Skill，八项能力只登记一次，原维护源与原执行器保留。能力接入表见 [capability-access.csv](capability-access.csv)；版本与验证事实见 [项目映射](../shared/project-map.md)。

## CRUD

适用 Backoffice 新建、规范化或优化列表/树页。唯一主入口为 [crud-dual-template-governor](../../crud/crud-dual-template-governor/SKILL.md)。提供真实目标路径、模式与目标，先运行原 `crud:preflight`；JSON 持有 lane，`unknown` 只停止依赖动作并报告 missingFacts。

执行链保持：

1. governor 消费 preflight 的 governed/short-task 结果及所需 Initiative/页面材料。
2. [crud-archetype-selector](../../crud/crud-archetype-selector/SKILL.md) 消费同一结果选择 list/tree，不重判 lane。
3. [page-ui](../../rd-harness-auto/page-ui/SKILL.md) 产出 `CRUD/LIST` 或 `CRUD/TREE` 页面合同和 `design_review_context`。
4. [crud-page-remediation](../../crud/crud-page-remediation/SKILL.md) 消费已验证合同，沿其 Frontend Execution/Worker/Pi 约定实施。
5. list → [crud-tenant-scaffold](../../crud/crud-tenant-scaffold/SKILL.md)，tree → [crud-category-scaffold](../../crud/crud-category-scaffold/SKILL.md)。tenant/category 是原模板角色；业务身份与字段仍由目标页决定。

依赖：[CRUD 接入规范](../../../../docs2/handbook/guides/crud-template-adoption.md)、原 list/tree anchor、权限与后端搜索合同。原 Required checks（CRUD governance、data-testid、check、test:unit）及所选浏览器/gstack-qa-only 验收保持；知识阅读不触发这些产品检查。完整业务 E2E 保留原授权边界。用法实例见 [搜索列表与表单](../shared/scenarios.md)。

## uni-app

小程序/H5/按需其他端 → [uniapp-multiplatform](../../uniapp-multiplatform/SKILL.md)。先确认目标应用、编译器、页面与 manifest 生成源、平台版本；按该技能选择 build-integration/platforms/wechat 参考。补充 [开发与认证检查](../frontend/uniapp.md)。原 #472/#476 的业务与批准边界保留。

验证依赖目标工程实际 scripts、平台工具与已选验收；配置、构建、工具运行、真机逐端报告。Web AntDV 组件不可直接当作小程序原生组件。

## AMap

Web 地图/门店标记/搜索定位 → [amap-jsapi-skill](../../amap-jsapi-skill/SKILL.md)。按场景读 map-init、marker、search 等真实参考；优先读 project-security。适用 JSAPI 2.0 Web，原技能来源固定 v1.1.0 / `600de7834ff0c05a3c4b77a1448cd5835205b041`。

依赖实际 SDK、Key/代理边界、坐标系、Vue 生命周期及调用授权。检查卸载销毁、加载失败和空结果；替身测试、真实地图交互、浏览器/E2E 分列。此登记不配置 Key、放通域名或调用地图接口。

## WeChatPay

微信支付产品/接口/编码/排障 → [wechatpay-payment-integration](../../wechatpay-payment-integration/SKILL.md)，先确定商户地域、角色、产品、API 版本及原授权。当前原技能默认境内商户；境外/跨境按其 global 技能要求处理，缺宿主能力时标明阻塞，不能宣称已支持。

原 Skill 的知识检索流程、官方文档路径与 URL、编码前要素确认、质量清单保持。凭据只通过安全存储或环境变量获取。原文有“加载时资源同步/域名放通”，本库的登记与只读路由检查不触发这些动作；实际任务按用户范围、宪法 R6 与来源规范判断网络/同步的必要性。缺资料时报告具体依赖，避免自动同步全部资源。

验证分为文档检索、编码/本地验签、授权接口及真实交易；本轮只验入口。WG Java/Python 支付仅保留场景线索，代码与签名实现不迁入 .NET。

## 职责保持

Issue、RD、运行发布、清理和治理沿各自原入口；完整名称与 canonical 路径在 [CATALOG](../../CATALOG.md)。本表不改其授权或宿主状态，也不新增统一执行器。

## 后端官方技能

按 [Backend Rules 官方技能接入](../../../../docs2/handbook/standards/backend/index.md#官方技能接入) 选择 C#、EF、API、DDD、权限、多租户、UI、升级和测试改造技能。先读目标工程版本与既有规范；官方技能补框架知识，现有 coffee.abp 模块工作流与测试门禁继续执行。135 个实体及固定来源见 [Catalog](../../CATALOG.md#官方-net-与-abp-技能) 与 [Skills Index](../../SKILLS_INDEX.md#官方后端技能2026-11-13)。本入口不注册插件/LSP，也不自动运行迁移。
