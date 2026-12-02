# ADR 0005：Design 工作台采用代码即画布、Storybook 与 DesignLinter

状态：已接受（目标架构，尚未实现）。关联 [#23](https://github.com/cacayue/workloom/issues/23)；用户确认 Code-as-Canvas、Storybook 和 DesignLinter，并移除可选 OpenPencil 路径。

本决定修订（amends）[ADR 0002](0002-optional-flow-and-document-source.md) 的 D6 中设计可用 Yjs 的范围：设计以目标仓库源码为准；后续多人文档协作边界不变。沿用 ADR 0004 的可选工作台装配边界。

**选择**：目标仓库是唯一事实来源。可抛弃 HTML + Tailwind 草案解决 0→1 探索；Storybook 沉淀真实组件，页面级 Mock Story 和 Live App 支撑 1→N 调整。DESIGN.md 提供线程上下文，DesignLinter 对当前候选执行交付门禁。

**取舍**：矢量节点树与独立 HTML + SCSS 稿都需要重新翻译为组件；只做实页 Inspector 又无法在业务页面存在之前探索。采用浏览器原生渲染，以组件契约限制属性，而非手工同步设计实例。

**代价与重议**：组件目录、开发态源码映射和适配项目的检查规则需要维护。映射缺失时显示未知，检查不可用时阻止交付；若目标项目无法表达组件或 Token 契约，先重议适配器覆盖范围。

三层职责、隔离和验收见[设计编辑器边界](../architecture/03-workbench-and-tools.md#设计编辑器边界)。可执行设计契约、离线同构 Storybook 与 `ui:inspect` 落地形态见后续修订 [ADR 0015](0015-ui-engineering-contract-and-isomorphic-storybook.md)。
