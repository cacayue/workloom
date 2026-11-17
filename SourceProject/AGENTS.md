# 工程参考库维护规则

继承根 `AGENTS.md` 和当前用户授权。
本目录是参考资料库，未初始化独立 Git 仓库。

1. 先读 `README.md` 与 `SOURCES.md`。
2. 参考件不自动成为 MyAgent 的规范或执行授权。
3. `*.source.md` 保留原适用范围；适配内容写在提炼稿。
4. 不在原 `.gos`、`.config`、`.agents`、`docs2` 快照中实施业务修改。
5. 禁止迁入秘密、会话、真实数据和安装依赖。
6. 新工具注明 REFERENCE_ONLY 或可运行状态。
7. 保留必要测试、资源、许可和来源版本。
8. 当前活动技能继续由根 `.agents/skills/` 维护。

原执行规则阅读副本见 `handbook/original/AGENTS.source.md`。
原本地字节备份在 `.local/migration-20261117/SourceProject.AGENTS.before.md`。
此路径相对 MyAgent 根目录，不随仓库交付。
原文件的 Issue、运行态、宿主与发布规则仅供来源研究。
