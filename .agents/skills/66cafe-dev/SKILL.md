---
name: 66cafe-dev
description: 为 66Cafe 的 C#/.NET/ABP 与 Vue/TypeScript/Ant Design Vue 开发提供知识、项目规范、真实示例和验证入口；按任务接入 CRUD、uni-app、高德地图与微信支付现有能力。用于编写业务代码、列表表单或查找项目开发用法。
---

# 66Cafe 开发

从任务选一行，读取对应正文与目标代码。已有 Issue、RD 阶段和用户指定能力继续沿用；本入口提供开发知识与能力选择。

| 要完成的开发工作 | 先读 |
| --- | --- |
| 官方 .NET/ABP 能力、UI、框架升级与测试改造 | [后端官方技能](references/task-routing.md#后端官方技能) |
| C# 类型、空值、集合、异步或资源释放 | [C#](backend/csharp.md) |
| 请求、DI、配置、日志、授权 | [.NET](backend/dotnet.md) |
| ABP 应用服务、分页、EF、领域边界 | [ABP/EF Core](backend/abp-efcore.md) |
| TypeScript DTO、联合类型、外部数据 | [TypeScript](frontend/typescript.md) |
| Vue 响应式、Router、Pinia、生命周期 | [Vue](frontend/vue.md) |
| AntDV/Vben 搜索列表、表单弹窗和组件 | [组件知识](frontend/ant-design-vue.md)、[三个实例路径](shared/scenarios.md) |
| 新建或整改 CRUD 列表/树页 | [能力路由](references/task-routing.md#crud)，从 governor 进入 |
| uni-app 页面、跨端或登录适配 | [能力路由](references/task-routing.md#uni-app)、[平台开发检查](frontend/uniapp.md) |
| 地图初始化、门店标记、搜索定位 | [能力路由](references/task-routing.md#amap) |
| 微信支付接入、协议、排障 | [能力路由](references/task-routing.md#wechatpay) |
| 请求错误、取消、上传或接口表达 | [共享请求专题](shared/requests.md) |

## 使用资料

1. 先核对 [项目映射](shared/project-map.md) 中目标工程版本、规范与实际示例。知识卡区分框架机制、项目硬约束、团队偏好；版本缺口只暂停依赖该版本的动作。
2. 选中能力后读取其 canonical `SKILL.md` 及必要引用，保留原前置与执行链；原技能仍是维护源。先核对宿主 Available skills，磁盘登记与宿主加载分别记录；缺能力时继续可独立的源码阅读。
3. 只加载当前问题所需参考。登记地图/支付能力不调用外部服务、不扩大商户或平台范围、不自动同步资源。实际调用按原合同与任务授权处理。
4. 以原测试标准和能力 Required checks 选择验证，交付修改、实际命令、证据及未完成项；源码走查、独立 Agent 消费、宿主发现与产品运行分别表达。

## 维护来源

[31 项知识处置](references/knowledge-sources.csv)记录采用段落、适配、版本、来源和未迁入内容；[WG 来源说明](references/wg-skills-adoption.md)关联 152 项处置与许可。完整能力目录仍由 [CATALOG](../CATALOG.md) 和 [来源索引](../SKILLS_INDEX.md) 维护。Issue/研发编排、运行发布与技能治理保持原入口，不在本技能重新编排。
