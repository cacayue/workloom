# adrkit

面向人和 Agent 的架构决策记录工具，可在 CI 中校验。

- 上游：https://github.com/mbeacom/adrkit
- 参考提交：`6df07742914734ee353858607505f60b1ef931da`
- 采集日期：2026-11-29
- 本地源码：`Reference/protocols-tools/adrkit/`
- README 来源：`README.md`；本地修改：无。
- 快照：[上游 README](upstream-README.md)。相对链接已转为来源版本链接。
- 原文：[README.md](https://github.com/mbeacom/adrkit/blob/6df07742914734ee353858607505f60b1ef931da/README.md)。
- 许可：[NOTICE](upstream-NOTICE)、[LICENSE](upstream-LICENSE)

## 使用方式

1. 阅读快照，确认能力与限制。
2. 按研究目标阅读本地源码，不自动执行其脚本。
3. 进入源码前读取项目自身规则。

## 恢复本地源码

```bash
git clone -- https://github.com/mbeacom/adrkit.git "Reference/protocols-tools/adrkit"
git -C "Reference/protocols-tools/adrkit" checkout --detach 6df07742914734ee353858607505f60b1ef931da
```

恢复命令需要网络和目录不存在。本文未执行恢复，也未验证远端可达。
本地修改不由提交号恢复；如需复现改动，另行保全原工作区。
阅读入口不证明项目已安装、可运行或已被本项目采用。
