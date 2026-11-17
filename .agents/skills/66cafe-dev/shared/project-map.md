# 项目映射与版本依据

开发资料分为框架机制、项目硬约束、团队偏好和真实实现。规范由 [doc-map](../../../../docs2/doc-map.yml) 定位；示例只证明其具名行为，不将历史实现自动升级为规范。

## Toolchain

2026-11-09，源码基线 `1c58af251aeed9256b7f3c04c953ad60e2cb87e1` 加当前共享WIP。四项暂缓复核另绑定2026-11-09 `0780bb7e7e844d654f8cd35ed058c163f3b61658`，确认Vitest4.1.0/Tailwind3.4.19未变；品牌与Token按该源码及当前Surface核对。版本范围为 Backoffice 与具名 Product/SaaS 工程，其他应用须另查。

| 技术 | 声明/锁定/安装依据 | 采用边界 |
| --- | --- | --- |
| TypeScript | catalog ^5.9.3；目标安装5.9.3 | 收窄与DTO边界，不迁未来语法 |
| Vue / Router / Pinia | catalog ^3.5.27 / ^4.6.4 / ^3.0.4；目标安装3.5.27 / 4.6.4 / 3.0.4 | Pinia来源4.0.3只选3.x已核对基础机制 |
| Ant Design Vue | catalog ^4.2.6；目标安装4.2.6 | 精确4.2.6官方源码/类型 |
| Vite / Vitest | catalog 8.3.0 / 4.1.0；安装相同 | Vite来源8.3.1高级迁移暂缓；Vitest4.1 mock/config已适配；v5专属API暂缓 |
| Tailwind | catalog ^3.4.19；安装3.4.19 | v3扫描/布局/主题已适配；v4 CSS-first配置暂缓 |
| Turbo | 安装2.11.7；来源技能2.8.1 | 改任务/缓存先读已安装包docs，不套旧配置 |
| pnpm | packageManager 12.10.1（含完整性hash） | 沿现有workspace/catalog/scripts，不迁上游发布规则 |
| .NET / ABP / EF | Product Application net10.0、ABP10.0.2；SaaS显式EF10.0.0 | Product Directory.Build.props为Nullable enable/LangVersion latest；SDK/还原资产另核实，不能当全仓安装证明 |

声明见 [workspace](../../../../src/web/pnpm-workspace.yaml)，锁定见 [pnpm-lock](../../../../src/web/pnpm-lock.yaml)，脚本见 [package.json](../../../../src/web/package.json)。实际安装通过从 `src/web/apps/backoffice-admin/package.json` 建立 Node createRequire 后读取各包 package.json 取得；只从 workspace 根解析失败不能判断应用未安装。

后端版本见 [Product csproj](../../../../src/backend/services/Coffee.Product/src/Coffee.Product.Application/Coffee.Product.Application.csproj)、[Directory.Build.props](../../../../src/backend/services/Coffee.Product/Directory.Build.props)、[SaaS csproj](../../../../src/backend/host/backoffice-core/saas/backend.SaasService/backend.SaasService.csproj)。版本变化时重新核对，清单不代替目标工程。

## API

接口表达、响应层次、后端搜索、幂等、取消和上传统一在 [请求专题](requests.md)。ECC api-design 与 WG backend/shared 只提供资源/方法/字段/鉴权/错误的表达题纲；原 OpenAPI、DTO、ABP权限和客户端继续持有事实。

## Security

信任边界校验、服务端权限/所有权、凭据安全存储、日志脱敏沿 [根宪法](../../../../CONSTITUTION.md)、[授权](../../../../docs2/handbook/standards/backend/framework/common/authorization.md)、[多租户](../../../../docs2/handbook/standards/backend/framework/common/multi-tenancy.md)。ECC Security Checklist只贡献这些检查维度，Cookie-only、Supabase RLS、Solana及Node实现不迁入。

## Quality

Antfu/ECC 命名、可读性与最小实现是方法参考，项目 [编码规范](../../../../docs2/handbook/standards/antfu-coding-standards.md) 持有当前约定。结构问题先看真实职责/调用方/改动成本，不按行数定罪。code-smell扫描器不覆盖C#/Vue语义；需要时直接查源码，缺证据保留Unknown，不复制扫描器。

## Verification

[Testing Standards](../../../../docs2/handbook/standards/testing-standards.md) 持有测试选择与停止规则。test-audit只提炼Authoring gate：明确可观察合同、可导致断言失败的错误、现有覆盖和最便宜可靠边界；不搬campaign或cutover授权。源文件变更不自动要求新增测试。

[三个场景](scenarios.md) 给出真实源码、检查点和具名命令；[八项能力路由](../references/task-routing.md) 继续原 Required checks。技能/文档整理的最低层为静态结构、引用、来源对账与人工源码消费，产品运行、E2E及真机不自动启用。

## 来源身份

[knowledge-sources.csv](../references/knowledge-sources.csv)：31项（18P1/13P2）选段与未采用部分。原技能仍是可编辑源或上游分发源，见其SOURCE/GENERATION/来源索引；本库正文为小段本地提炼，不复制大型手册、执行器或模板。

[WG来源](../references/wg-skills-adoption.md)：原LICENSE字节与152项处置。[local-migration.csv](../references/local-migration.csv) 保留原323项互斥范围快照，供本轮审计；完整实时能力目录仍是CATALOG，不由该快照维护。
