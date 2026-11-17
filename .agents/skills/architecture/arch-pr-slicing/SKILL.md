---
name: architecture::arch-pr-slicing
description: 将风险+ADR+证据转为可执行整改计划：P0/P1/P2、PR切片（每PR≤1~2天）与回归/演练验收用例
compatibility: opencode
metadata:
  stage: delivery-plan
  artifacts: plan,pr-slices,tests
  language: zh-CN
---

## 0. Skill Contract
**目标**：把“评审结论”转成能执行的工程计划：P0/P1/P2、PR 切片、验收用例（含可靠性演练）。  
**适用**：你已经有风险表 + ADR + 证据（来自 B/C/D/E）。  
**不适用**：你还没有风险/ADR（先用 B 或 A）。  
**遵循**：默认遵循当前 Agent 的 System Prompt（可执行、可验收、可回滚）。

## 1. Inputs
- 风险清单 + ADR（粘贴）
- 关键代码证据（文件路径/类/方法/片段）
-（可选）团队角色与节奏：后端/前端/DevOps/QA，人力与迭代周期

## 2. Execution Steps
1) 将风险与 ADR 映射到“整改项”（一个整改项对应一个明确目标）。  
2) 分级：P0（止血）/P1（本迭代）/P2（演进）。  
3) 为每项输出：改什么/改哪里/依赖谁/如何验收/回滚方式/风险。  
4) 生成 PR 切片：每个 PR ≤ 1~2 天；按依赖顺序排列。  
5) 输出回归测试清单：后端/前端/集成/性能/可靠性演练（超时/重试/熔断/降级/幂等验证）。

## 3. Output Requirements
- P0/P1/P2 整改计划（表格）
- PR 切片策略（表格：PR目标/改动点/验收/回滚）
- 回归测试与可靠性演练清单（表格）

## 4. Acceptance Criteria
- 每个 PR 都有可交付成果与验收标准
- P0 项能在一周内显著降低高风险（例如雪崩/越权/数据串租户）
- 演练用例可被 QA/DevOps 执行（步骤明确）

## 5. Safety & Guardrails
- 不把“大重构”塞进单个 PR；必须切片
- 未确认依赖时标注【阻塞】并给替代路径

## 6. Suggested Triggers
- “把评审结论变成整改计划和 PR 切片”
- “按 P0/P1/P2 给我本周能落地的改造清单”
