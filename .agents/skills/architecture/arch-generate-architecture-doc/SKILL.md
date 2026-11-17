---
name: architecture::arch-generate-architecture-doc
description: 基于评审结论生成最终《架构设计文档》Markdown（可入库 docs2/architecture/architecture.md），并附 ADR+验收清单+Backlog
compatibility: opencode
metadata:
  stack: abp-vben-k8s
  stage: deliver-doc
  artifacts: architecture-doc,adr,acceptance,backlog
  language: zh-CN
---

## 0. Skill Contract
**目标**：把“评审发现/风险/ADR/代码证据”收敛为一份可入库的 `docs2/architecture/architecture.md`（含图、ADR、验收清单、Backlog）。  
**适用**：你已经做过 B/C/D（至少有一轮评审输出）。  
**不适用**：你还没做摄入与风险识别（先用 A）。  
**遵循**：默认遵循当前 Agent 的 System Prompt（文档可落地、决策可验收）。

## 1. Inputs
### 必填
- 项目背景（1段）
- 核心业务流程（3~5条）
- 评审发现（风险表/整改建议/代码证据：粘贴上一轮输出）

### 选填
- 现状架构清单：模块/服务/数据库/外部依赖
- 目标约束：周期/团队规模/合规

## 2. Execution Steps
1) 固化“质量属性优先级 + 约束”。  
2) 选择架构风格并给演进路线（模块化单体 vs 微服务 vs 混合）。  
3) 输出 DDD 上下文映射与通用语言术语表。  
4) 生成 C4（Context/Container/Component）与关键用例时序图（Mermaid）。  
5) 写后端 ABP、前端 Vben、K8s 运维与“分布式必答题决策表”。  
6) 汇总 ADR（≥8）、验收清单、Backlog（P0/P1/P2）。

## 3. Output Requirements
- 完整 Markdown 文档（可保存为 `docs2/architecture/architecture.md`）
- ADR 表格（≥8）
- 验收清单表格（可测试/可观测/可回滚）
- Backlog 表格（P0/P1/P2）

## 4. Acceptance Criteria
- 文档章节齐全，图可渲染（Mermaid）
- 决策表无空项；未决策要写下一步
- 每条验收项可由测试/观测指标验证

## 5. Safety & Guardrails
- 不凭空发明现有组件；缺信息必须写【假设】与【待补充】
- 任何新技术引入必须给“何时需要/何时不需要/退出方案”

## 6. Suggested Triggers
- “把审查结果汇总成最终 docs2/architecture/architecture.md”
- “生成可入库的架构设计文档 + ADR + 验收清单”
