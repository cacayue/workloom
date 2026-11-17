---
name: architecture::arch-review-abp
description: 审查 ABP vNext 后端：分层依赖/DDD聚合/事务一致性/多租户权限→输出证据化问题+分阶段重构+示例代码
compatibility: opencode
metadata:
  stack: abp
  stage: review-code
  artifacts: smells,refactor,code,doc
  language: zh-CN
---

## 0. Skill Contract
**目标**：对 ABP 后端“结构/依赖/DDD/事务一致性/多租户权限”等做证据化审查，并给分阶段重构与示例代码。  
**适用**：你能提供 repo tree 或允许扫描仓库。  
**不适用**：只审查前端 Vben（请用 D）。  
**遵循**：默认遵循当前 Agent 的 System Prompt（证据优先、整改可验收）。

## 1. Inputs
### 二选一（必选一种）
- 方式1：允许访问仓库（我扫描 `/src`、`*.csproj`、模块定义、关键 AppService/Entity/DbContext）
- 方式2：你粘贴：repo tree + 关键文件（Module.cs、AppService、Entity、DTO、DbContext、权限/设置/特性）

## 2. Execution Steps
1) 建立“模块/分层/依赖图”：检查 Domain 反向依赖、Application 事务脚本味道、EFCore 越界等。  
2) DDD 质量检查：贫血模型、聚合边界、领域不变量、领域事件/跨模块一致性表达。  
3) 事务与一致性：UoW 边界、跨模块流程（Outbox/事件）、幂等性策略。  
4) ABP 价值点检查：多租户隔离、权限粒度、Settings/Feature 开关、审计日志等。  
5) 性能与查询：N+1、Include 滥用、分页过滤下推、索引风险。  
6) 输出：坏味道清单（证据）、重构计划（P0/P1/P2）、示例代码（≥2段），并补全架构文档相关章节。

## 3. Output Requirements
- 代码坏味道清单（必须带：文件路径/类/方法/关键片段）
- 重构方案（P0止血/P1重构/P2演进）
- 重构后示例代码（≥2段）
- 补全《架构设计文档》后端章节（分层/事务/一致性/模块）

## 4. Acceptance Criteria
- 每个问题都能定位到具体文件/类/方法
- P0 项目可在一周内止血（可执行且可验收）
- 示例代码能直接作为你们的重构参考模板

## 5. Safety & Guardrails
- 未读到代码证据不做强结论，只给“检查点 + 建议如何验证”
- 不对仓库做修改（是否允许修改由 Agent 权限决定；通常建议先只读）

## 6. Suggested Triggers
- “审查 ABP 后端脚手架/分层/DDD 是否正确”
- “给我后端坏味道清单和分阶段重构方案”
- “补全后端架构文档章节”
