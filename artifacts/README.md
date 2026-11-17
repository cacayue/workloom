# 执行证据

按 issue-N/run 保存实际执行记录。每次运行记录目标 commit、环境、命令、结果、时间及相关 Issue。任务 verification.md 索引证据，不在此维护任务状态。

## 维护边界

运行输出默认被 Git 忽略。只有脱敏、必要且大小可接受的证据经审查后才精确 git add -f 指定文件；大文件使用获授权的受控外部存储。禁止批量强制添加。远端交接需确认可恢复，私有地址与秘密不得外泄。

遵循 [父级指令](../AGENTS.md)、[局部指令](AGENTS.md) 和 [文档生命周期](../docs/handbook/standards/document-lifecycle.md)。具体主题、功能或服务随真实内容建立。
