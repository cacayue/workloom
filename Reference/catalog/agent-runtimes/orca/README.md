# Orca

支持工作树隔离、结构化聊天和终端会话的编码 Agent 工作台。

- 上游：https://github.com/stablyai/orca
- 许可与声明：[LICENSE](upstream-LICENSE)
- 参考提交：`e6006fc074e672bd44ac0664e9dde35d23c6666d`
- 登记日期：2026-11-30
- 本地源码：`Reference/agent-runtimes/orca/`
- [上游 README 快照](upstream-README.md) · [原文](https://github.com/stablyai/orca/blob/e6006fc074e672bd44ac0664e9dde35d23c6666d/README.md) · [LICENSE](https://github.com/stablyai/orca/blob/e6006fc074e672bd44ac0664e9dde35d23c6666d/LICENSE)

## 本地笔记

以下导读保留各自标注的源码提交；定位新版代码时请核对行号和入口。

- [Codex 结构化会话从发送到 journal](codex-send-to-session-journal.md)覆盖受理、进程与线程、事件入库、客户端回读，以及与 t3code 的对应关系。

## 恢复本地源码

```bash
git clone -- https://github.com/stablyai/orca.git "Reference/agent-runtimes/orca"
git -C "Reference/agent-runtimes/orca" checkout --detach e6006fc074e672bd44ac0664e9dde35d23c6666d
```

恢复命令需要网络和目录不存在。
