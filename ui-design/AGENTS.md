# UI 维护规则

继承[根规则](../AGENTS.md)。编辑前核对所属 Issue、已批准版本及受影响的引用方。

- 在 [DESIGN.md](DESIGN.md) 维护视觉、交互与 Token 契约。已上线视图由 Story 直接渲染产品组件；未上线视图只放在 `Design-Only`，不接入产品路由。按[评审入口](README.md)构建 Storybook 离线包，并用 `pnpm ui:inspect` 检查目标场景。
- 修改界面后实际查看画面并检查受影响的交互、可访问性及资产来源。记录未验证项。
- 按[文档生命周期](../docs/handbook/standards/document-lifecycle.md#ui-当前一套)绑定批准版本；设计接受与产品实现分别验收。
