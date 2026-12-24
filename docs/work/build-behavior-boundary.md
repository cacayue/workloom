---
milestone: M1.10
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/545
---

# build 修改前区分应变与保留的行为 · 本地编号 2026122402

## 验收标准

- 仅调整 [build](../../.agents/skills/build/SKILL.md) 正文。选方案时区分目标行为与易误伤的相邻操作或历史状态，自验时沿原入口核对两种结果。简单修改不新增表单或审批。

## 执行步骤（Tasks）

- [x] 将判断条件融入选方案和自验，保留简单直修路径。

## 验收证据

对照[项目目录恢复](project-directory-recovery.md)：已有历史工作树时，能核实原仓库才允许确认后改绑，无法核实时应拒绝并保留原绑定。下次适用交付观察是否提前识别这类差异。
