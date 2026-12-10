---
type: dev-plan
issue: 172
related_issues: []
milestone: Governance
track: foundation
status: draft
code_status: planning
verify_status: pending
prs: []
created_at: 2026-12-01
updated_at: 2026-12-01
---

# 任务名称

## 目标边界与授权

链接 Issue，列出范围与写入授权。若本计划同时负责其他切片的验收，在 `related_issues` 列出其 Issue 编号。

## 设计与分析索引

只链接本包实际采用的材料。

## 开发前检查

按[四项检查](../../handbook/workflows/issue-driven-development.md#开发前四项检查)写明模块归属与过载适配（>400 行非测试源码或 CC ≥ 20 时说明改动意图）、实现四选一、互斥阶段的非法转换、同切片删除的旧入口。旧逻辑暂留或保留默认回退时，写明留存理由、观察判据、撤旧条件与责任人。外部适配须写版本兼容、故障可诊断性与退出成本。已在 Issue 或同包文档回答时，只链接答案。

## 实施步骤

按依赖顺序写改动对象、检查与回退条件。

## 验收与坐标

记录基线、验收命令、结果与未决事项。
