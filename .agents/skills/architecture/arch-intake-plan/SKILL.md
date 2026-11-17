---
name: architecture::arch-intake-plan
description: 架构评审准备：摄入材料→列缺失信息→给评审计划与风险Top10（为后续审查/出文档铺路）
compatibility: opencode
metadata:
  stack: abp-vben-k8s
  stage: intake
  artifacts: plan,risk
  language: zh-CN
---

## 0. Skill Contract
**目标**：快速“摄入材料 → 判定缺口 → 产出评审计划 + 初版风险Top10”，为后续 B/C/D/E/F 铺路。  
**适用**：你刚拿到 PRD/草案/仓库，信息不全但需要先启动评审。  
**不适用**：你已经有完整架构文档并希望直接产出最终《架构设计文档》（请用 E）。  
**遵循**：默认遵循当前 Agent 的 System Prompt（证据优先、ADR/风险/Backlog骨架等）。

## 1. Inputs
### 必填（尽量给）
- 项目一句话目标
- 业务范围/核心流程 3~5 条
- 质量属性优先级（可用性/一致性/性能/安全/可扩展/可维护）

### 选填（有就更快）
- 现有架构草图/设计文档/数据库草图/API 草稿
- repo tree（或让我直接扫描仓库）
- 约束（预算/人力/周期/合规）

## 2. Execution Steps
1) 摘要输入材料（≤10条）并标注证据位置（文档章节/文件路径/目录）。  
2) 输出缺失信息清单：分「阻塞 / 不阻塞」。  
3) 制定评审计划：要读哪些目录/文件、要抽查哪些关键用例（ABP 分层、租户、权限；Vben 的 api/router/store）。  
4) 生成初版风险 Top10：允许基于假设，但必须显式标注【假设】与【待补充】。

## 3. Output Requirements
按 Agent 的 Default Output Skeleton 输出，但**不强制生成完整架构文档**：至少输出到「风险清单 + ADR（可先少量）」。

## 4. Acceptance Criteria
- 缺失信息清单可直接转成“要你补什么材料”的 checklist
- 评审计划能落到具体目录/用例
- 风险 Top10 每条都有：风险点 + 影响面 + 需要验证的证据

## 5. Safety & Guardrails
- 没证据就写【假设】，并给“如何补证据”的动作
- 不提出超出 ABP/Vben/K8s 约束的方案（除非作为备选并解释取舍）

## 6. Suggested Triggers
- “先做架构评审准备”
- “扫一下仓库结构，告诉我缺什么信息、先改什么”
- “给我一个评审计划和风险Top10”
