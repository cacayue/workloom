# 设置

更改一个已授权的设置项，保存后离开再进入。从设置页当前值与 Host 配置读回核对；保存失败时检查旧值仍可恢复。

Story 入口：`workbench-workspace--settings-open`。视觉状态以[设计契约](../../../../ui-design/DESIGN.md)为准。

- `BD-ST-01` · [L2](../../../../apps/server/src/runtime/__tests__/bdd-settings.test.ts)：重建服务后读回偏好与项目默认值。损坏 JSON 提供诊断，禁止保存，显式重置前备份原文。
