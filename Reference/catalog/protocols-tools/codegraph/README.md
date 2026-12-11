# codegraph

面向编码 Agent 的本地代码知识图谱与 MCP 服务，提供符号调用链与影响面精准上下文。

- 上游：https://github.com/colbymchenry/codegraph
- 参考提交：`b9f685d847ade7dfa885d7c1c3d1e9c6c5ebd3d0`
- 采集日期：2026-12-11
- 本地源码：`Reference/protocols-tools/codegraph/`
- README 来源：`README.md`；本地修改：无。
- 快照：[上游 README](upstream-README.md)。
- 原文：[README.md](https://github.com/colbymchenry/codegraph/blob/b9f685d847ade7dfa885d7c1c3d1e9c6c5ebd3d0/README.md)。
- 许可：[LICENSE](upstream-LICENSE)

## 使用方式

1. 阅读快照，确认能力与限制。
2. 按研究目标阅读本地源码，不自动执行其脚本。
3. 进入源码前读取项目自身规则（[AGENTS.md](https://github.com/colbymchenry/codegraph/blob/b9f685d847ade7dfa885d7c1c3d1e9c6c5ebd3d0/AGENTS.md)）。

## 恢复本地源码

```bash
git clone -- https://github.com/colbymchenry/codegraph.git "Reference/protocols-tools/codegraph"
git -C "Reference/protocols-tools/codegraph" checkout --detach b9f685d847ade7dfa885d7c1c3d1e9c6c5ebd3d0
```

恢复命令需要网络和目录不存在。本文未执行恢复，也未验证远端可达。
本地修改不由提交号恢复；如需复现改动，另行保全原工作区。
阅读入口不证明项目已安装、可运行或已被本项目采用。
