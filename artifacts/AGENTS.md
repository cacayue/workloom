# 执行证据维护规则

继承 [根指令](../AGENTS.md)。先读取 [目录说明](README.md) 和所属 Issue。编辑前检查证据引用方。

首次写入前区分用途：正式文档和设计源按[目录职责](../docs/handbook/repository-layout.md)归位；执行记录放 `artifacts/issue-N/run/`；可重建构建物用任务缓存。不要新写 `.artifacts/`，也不把项目交付物只放个人报告目录。

- 原始运行输出默认忽略。逐项审查必要性、脱敏和体积后，将获准的设计稿、验收截图和报告放入 `issue-N/run/published/`，用 verification.md 索引。只暂存审过的 Markdown、PNG、WebP。禁止强制添加原始日志、会话数据或构建产物。
- 将大文件存入获授权的受控外部存储。远端交接前确认接收方可恢复证据。保护私有地址和秘密。
- 首次引用随仓证据时使用相对链接，确认目标不被忽略。提交前从暂存区逐级核对索引、报告和附件，提交后用 `git show <提交>:<路径>` 读回。区分本地归档、已提交、已推送和已合入。

提交回写沿用 [全仓流程](../docs/handbook/workflows/issue-driven-development.md#提交与回写)。
