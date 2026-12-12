# 设置

更改一个已授权的设置项，保存后离开再进入。从设置页当前值与 Host 配置读回核对；保存失败时检查旧值仍可恢复。

Story 入口：`workbench-workspace--settings-open`。视觉状态以[设计契约](../../../../ui-design/DESIGN.md)为准。

- `BD-ST-01` · [L2](../../../../apps/server/src/runtime/__tests__/bdd-settings.test.ts)：重建服务后读回偏好与项目默认值。损坏 JSON 提供诊断，禁止保存，显式重置前备份原文。

## 偏好重启

[F3](../../../../docs/milestones/M1.5.md#f3-settings-page-refactor--设置页面重构与工作台偏好管理) 涉及通用偏好保存或启动恢复时，选 [J-SET-01](../../../../docs/plans/2026-12-12-4a-journey-guidance/pilots.md#j-set-01--重启后继续使用我的偏好)。上面的 BD-ST-01 核对服务重建后的主题与项目默认值；语言选择、真实重启和新客户端显示按 [BD-UI-01](thread-workbench.md) 做 4A 读回。只改窄屏布局时另查 J-SET-04，不用重启结果代签。
