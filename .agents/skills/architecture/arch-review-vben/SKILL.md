---
name: architecture::arch-review-vben
description: 审查 Vben 前端：API反腐层/权限租户/配置化/交互韧性→输出证据化问题+分层结构建议+关键TS片段+文档补全
compatibility: opencode
metadata:
  stack: vben
  stage: review-code
  artifacts: issues,refactor,code,doc
  language: zh-CN
---


## 0. Skill Contract
**目标**：审查 Vben 前端的“契约隔离（反腐层）/权限租户/配置化/韧性”，并给可落地整改与文档补全。  
**适用**：你提供 `src/` 结构或允许扫描仓库。  
**不适用**：后端 ABP 审查（请用 C）。  
**遵循**：默认遵循当前 Agent 的 System Prompt（证据优先、可验收）。

## 1. Inputs
- repo tree（至少到 `src/`）
- 关键目录：`src/api`、`src/views`、`src/router`、`src/store`、`src/locales`
- 2~3 个页面样本：列表 + 表单 + 详情（粘贴或让我读取）

## 2. Execution Steps
1) API 反腐层检查：DTO 是否直接驱动 UI、是否有 transform/adapter、错误码/分页/枚举/时间格式封装一致性。  
2) 权限与多租户闭环：登录态 → 权限树 → 路由守卫 → 按钮/指令权限；租户切换的状态清理与缓存一致性。  
3) 配置化与可演进：i18n、schema 驱动表单表格、组件分层与复用边界。  
4) 前端韧性：防重复提交、超时/断网/重试策略、TraceId/CorrelationId 透传与展示。  
5) 输出：问题清单（证据）、建议目录分层、关键 TS 代码优化片段、补全文档章节。

## 3. Output Requirements
- 问题清单（含证据：文件路径/函数名/片段）
- 建议的前端分层结构（目录 + 职责）
- 关键代码优化片段（TypeScript）
- 补全《架构设计文档》前端章节（鉴权/契约/租户/韧性）

## 4. Acceptance Criteria
- 能指出“改哪里”而不是只说“应该更好”
- 权限/租户链路能画出清晰流程并给落地接口/中间层位置
- 韧性策略提供至少一组可验证用例（断网/超时/重复提交等）

## 5. Safety & Guardrails
- 不假设后端一定提供某字段：缺则写【待补充】并给契约建议
- 不在没有证据时指责“架构问题”，改为“风险 + 验证方式”

## 6. Suggested Triggers
- “审查 Vben 前端架构，重点看权限/租户/反腐层”
- “把前端韧性（超时/重试/TraceId）做实并给代码建议”
- “补全前端架构文档章节”
