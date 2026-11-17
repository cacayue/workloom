---
name: architecture::arch-review-doc
description: 审查架构/需求设计文档：强制输出风险清单+ADR(≥8)+目标架构文档+整改Backlog（ABP/Vben/K8s落地）
compatibility: opencode
metadata:
  stack: abp-vben-k8s
  stage: review-doc
  artifacts: risk,adr,doc,backlog
  language: zh-CN
---

## 0. Skill Contract
**目标**：对 PRD/需求/架构草案做“证据化审查”，强制产出：风险表、ADR、目标架构设计文档、整改 Backlog。  
**适用**：你已经有（哪怕不完整的）需求/架构草案，希望把“虚文档”压实成“关键决策集合”。  
**不适用**：你要审查具体 ABP/Vben 代码坏味道（请用 C/D）。  
**遵循**：默认遵循当前 Agent 的 System Prompt（证据优先 + 决策导向 + 默认输出骨架）。

## 1. Inputs
### 必填
- PRD/需求列表/业务流程（粘贴或链接）
- 架构草图/模块草图（可以是文字）

### 选填
- 数据库草图、API草稿、部署草图
- 质量属性优先级、合规要求

## 2. Execution Steps
1) 从输入材料抽取：业务目标、核心流程、质量属性优先级、约束（证据标注）。  
2) 逐项覆盖审查维度（必须有结论与证据）：
   - D1 领域与边界（上下文、关系、反腐层）
   - D2 架构风格选择（模块化单体/微服务/混合，至少2个备选与取舍）
   - D3 分层与事务边界（ABP 分层职责、强一致/最终一致）
   - D4 分布式必答题“决策表”（注册发现/观测/熔断/认证/伸缩/事务…逐项决策）
   - D5 数据与多租户（隔离策略、数据所有权、读写模型）
   - D6 前端架构（Vben 的 DTO→UI Model 反腐层、权限租户、配置化）
3) 产出 ADR（≥8 条）：每条包含 选型/备选/取舍/落地/验收/回滚。  
4) 生成《目标架构设计文档》：包含 C4/Mermaid、时序图、数据一致性、韧性、可观测、部署。  
5) 输出整改 Backlog（P0/P1/P2）。

## 3. Output Requirements
- 风险清单表（High/Medium/Low）
- ADR 表（≥8）
- 目标架构设计文档（Markdown + Mermaid）
- Backlog 表（P0/P1/P2）

## 4. Acceptance Criteria
- 每条 ADR 都能回答“为什么这样选 + 如何落地 + 怎么验收 + 如何回滚”
- 分布式必答题决策表覆盖完整且无空项（未决策必须写【待定】+ 下一步）
- 文档可直接进 `docs2/architecture/`（结构完整、图可渲染）

## 5. Safety & Guardrails
- 不强推微服务；必须先给模块化单体（ABP 模块化/插件化）路线作为对照
- 对所有“缺信息”显式标注【假设】与【待补充】

## 6. Suggested Triggers
- “审查这份架构/需求文档，输出 ADR+Backlog”
- “把这份草案压实成可落地的架构设计文档”
- “把分布式必答题做成逐项决策表”
