---
milestone: M1.5
feature: foundation
arch:
  - docs/architecture/01-technology-stack.md#项目检查协议与实现归属
  - docs/architecture/02-runtime-and-providers.md#skill-发现与多级目录对齐
status: open
ref: https://github.com/cacayue/workloom/issues/277
---

# [Refactor][Governance] 清理重构 scripts 与 .agents/skills：反例修复、离线参考归位、单进程增量治理与历史 Bug 属性测试

## 验收标准

- [ ] 既有 CLI 与离线行为保持兼容，CE-1 至 CE-9 修复；P1–P14 和增量／全量一致性检查通过。
- [ ] 技能目录较 210,349 行基线缩减至少 80%，脚本生产代码较 4,730 行基线减少约一半；记录治理冷热耗时，验证增量目标 30–50 ms。

## 执行步骤（Tasks）

- [ ] 按反例修复门禁；与 Arch-PM 对齐进度与故事板的唯一状态来源。
- [ ] 归位离线参考与技能运行时，合并重复规则和增量检查入口。
- [ ] 运行治理脚本属性测试、技能检查、全仓检查与测试。

## 验收证据
