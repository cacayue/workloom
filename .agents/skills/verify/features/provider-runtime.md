# Provider 运行态

从 Provider 列表触发重新检测；失败保留旧列表，重试成功清除错误。对照 Host 检测结果、连接态与可用模型，区分配置存在与驱动可用。

Story 入口：`workbench-providers-surface--refresh-error-keeps-list`。视觉状态以[设计契约](../../../../ui-design/DESIGN.md)为准。
