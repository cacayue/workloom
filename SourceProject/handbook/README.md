# 工程底座：边界、事实与证据

适用范围：设计自己的 Agent 工具和开发流程。
本页是参考提炼，不授予实际执行权限。

## 工具契约

工具声明输入、输出、副作用、权限、错误和幂等语义。
读取和写入分别建模。高影响动作需要可审阅的前置条件。
未知状态保留为未知。缺少条件时只暂停依赖动作。

## 实施与恢复

修改前核对当前文件、归属、调用方和依赖。
复用既有工具和任务授权。保留无关 WIP 与原始数据。
失败后先定位原因，再修复原入口。
回滚应恢复本次改动，保留其他人的工作。

## 验证与交付

按后果选择最低有效检查。缺证不能标成功。
源码测试、运行健康、界面验收和发布分别记录。
交付说明实际结果、未完成项、责任方和恢复条件。

## 原始规则参考

- [宪法](original/CONSTITUTION.source.md)
- [原 Agent 入口](original/AGENTS.source.md)
- [工程行为](original/engineering-behavior-standard.source.md)
- [测试](original/testing-standards.source.md)
- [代码评审](original/code-review-standard.source.md)
- [完成标准](original/dod-v1.source.md)
- [产物归属](original/repository-artifact-hygiene.source.md)
- [代码风格](original/antfu-coding-standards.source.md)
- [前端规范](original/frontend-standards.source.md)
- [原设计规则](original/DESIGN.source.md)

原项目的命令、目录、技术栈和发布条件保留原适用范围。
