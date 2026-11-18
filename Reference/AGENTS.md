# 参考项目维护规则

继承 [根指令](../AGENTS.md)。先读 [参考索引](README.md) 与对应 catalog 条目，再按需查看本地源码。

- 按领域登记参考项目。保留独立项目原路径。
- 进入上游目录前读取项目自己的 `AGENTS.md`（若存在）。上游规则仅适用于该参考项目。第三方源码保持只读。
- 可维护总索引、`catalog/` 和校验工具。新增、移动或移除登记项时同步总索引与 catalog。
- 从仓库根运行 `python3 Reference/check-index.py --catalog`。本地源码齐全时，追加 `python3 Reference/check-index.py`。
- Git 忽略规则只控制跟踪范围，不授予删除本地资料的权限。
