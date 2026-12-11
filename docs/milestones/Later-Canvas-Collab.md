---
code: Canvas-Collab
title: UX/UI 批注画布、测试验收与团队协作审计
status: draft
order: 40
---

## 价值闭环

围绕同一 Thread 将独立纯 UI 设计画布（`design-studio`，仅识别 HTML/CSS 沙盒与静态 PNG 对比两种中立原语，风格由 Loom Atelier `DESIGN.md` / `tokens.css` 只读注入契约约束）经 `WorkloomThreadStudioAdapter` 回嵌为双布局批注视图，以单次冻结的 `design-handoff/<feature>/` 交接包衔接开发侧同构 Story、4A 验收与测试验收视图（[ADR 0022](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md)），并在需要多人/多执行机时按契约演进协作评论、资源归属与可追溯审计记录。

## 本阶段不做（Non-Goals）

画布不引入矢量节点树，不读写业务源码或直连生产构建/Storybook 运行时，不做「原型 | 画廊 | 实页」三源实时切换、嵌入式生产 DOM Inspector、右侧 AST 生产属性直写及画布内 DesignLinter 交付门禁；单人本机体验未成熟前不提前建设多人实时服务，具体拆期待后续校准。

## 架构方向

- [ADR 0022 · D1：三段式 Unix 解耦](../decisions/0022-unix-ui-design-canvas-and-handoff-boundary.md#d1三段式-unix-解耦)
- [三段式管道](../architecture/10-ui-design-canvas.md#三段式管道)
- [设计编辑器边界](../architecture/03-workbench-and-tools.md#设计编辑器边界)
- [测试与验收视图](../architecture/03-workbench-and-tools.md#测试与验收视图)
- [一个 Thread，两种布局](../architecture/03-workbench-and-tools.md#一个-thread两种布局)
- [验证期间的候选与资源归属](../architecture/04-collaboration.md#验证期间的候选与资源归属)
- [统一对话工作台（画布布局与回嵌对齐 ADR 0022）](../../ui-design/DESIGN.md#53-统一对话工作台unified-thread-workbench)
- [画布两种中立原语与 Loom Atelier 只读注入契约](../architecture/10-ui-design-canvas.md#两种中立原语)
