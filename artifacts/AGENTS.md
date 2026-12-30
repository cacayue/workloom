# 执行证据维护规则

继承 [根指令](../AGENTS.md)。先读取 [目录说明](README.md) 和所属 Issue。编辑前检查证据引用方。

- 原始运行输出默认忽略。逐项审查必要性、脱敏和体积后，将获准的设计稿、验收截图和报告放入 `issue-N/run/published/`，用 verification.md 索引。只暂存审过的 Markdown、PNG、WebP。禁止强制添加原始日志、会话数据或构建产物。
- 将大文件存入获授权的受控外部存储。远端交接前确认接收方可恢复证据。保护私有地址和秘密。
- 提交前核对证据内容、链接和受影响的引用方。

提交回写沿用 [全仓流程](../docs/handbook/workflows/issue-driven-development.md#提交与回写)。
