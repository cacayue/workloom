---
name: build
description: 在授权范围内编写或重构代码并跑通静态与已有测试底座。何时选：已有明确规格或计划需落地实现、执行直修或重构、接线已签字 UI、或按授权执行提交与 PR 交付；何时不选：方向未定需先做方案设计（用 `plan`）、仅排查不明根因（用 `debug`）、仅做独立验收/审查/实机验证（用 `verify`）。产出：符合分层契约的代码改动、同波次删除的旧路径、以及 L1/L2 护栏实跑结果。
---

# build

运行 `pnpm flow` 确认轨道与工作项。在明确的授权内实现规格，沿真实消费者检查契约变更，同波次移除被替代的内部路径。高风险重构分小步保留恢复点。
新增页面、面板、复杂弹窗或布局重构先走 [UI 设计](../workloom/workloom-ui-design/SKILL.md)，同构 Story 获人工签字后才接路由与 Host。按目录选前端或 Host 域技能。
日常用 `pnpm run check:fast`，跨包入口和 PR 用 `pnpm run check && pnpm test`。失败按 stderr 拉取 guidance。测试冲突保留现场，不擅自改测试。未获构建型里程碑切片交付授权时，提交、推送、PR、合并与关单分别核对授权；合入 `dev`、发布 `main`、4B 写测与修改治理始终单独核对。

未知根因用 debug，根因已明且获修复授权用 build；verify 对照当前候选，evolve 处理有证据的反复漏检。

仅阻塞、跨会话交接或等待授权时输出：

```text
stage: build
done: 已实证动作与产物
gate: 缺失授权或阻塞条件
next: 下一动作与决定人
```
