# t3code

在本机运行编码 Agent 的统一界面，可跨设备审批。

- 上游：https://github.com/pingdotgg/t3code
- 参考提交：`8ce22420f98324cfa2bafa7d787d95a28e61a282`
- 采集日期：2026-11-29
- 本地源码：`Reference/agent-runtimes/t3code/`
- README 来源：`README.md`；本地修改：无。
- 快照：[上游 README](upstream-README.md)。相对链接已转为来源版本链接。
- 原文：[README.md](https://github.com/pingdotgg/t3code/blob/8ce22420f98324cfa2bafa7d787d95a28e61a282/README.md)。
- 许可：[LICENSE](upstream-LICENSE)

## 使用方式

1. 阅读快照，确认能力与限制。
2. 按研究目标阅读本地源码，不自动执行其脚本。
3. 进入源码前读取项目自身规则。

## 本地笔记

以下导读保留各自标注的源码提交；定位新版代码时请核对行号和入口。

- [核心链路导读](startup-to-codex-turn-completion.md)：启动 → 对话 → 接收 Codex 流 → 收尾的代码位置与阅读顺序。
  含实体模型、事务边界、`run=waiting` 语义、易错点清单。
- [服务从进程入口到 RPC 就绪](process-entry-to-rpc-readiness.md) 详解启动入口、配置优先级、核心函数的入参与返回值、恢复与命令放行。

## 恢复本地源码

```bash
git clone -- https://github.com/pingdotgg/t3code.git "Reference/agent-runtimes/t3code"
git -C "Reference/agent-runtimes/t3code" checkout --detach 8ce22420f98324cfa2bafa7d787d95a28e61a282
```

恢复命令需要网络和目录不存在。本文未执行恢复，也未验证远端可达。
本地修改不由提交号恢复；如需复现改动，另行保全原工作区。
阅读入口不证明项目已安装、可运行或已被本项目采用。
- [provider-core 从实例配置到回合事件](provider-core-configuration-to-turn-events.md)覆盖会话主链路、状态刷新、辅助生成、后台续接及 46 个源码模块的职责。
