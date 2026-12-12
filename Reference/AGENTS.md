# 参考项目维护规则

继承 [根指令](../AGENTS.md)。调研外部项目时遵循「先本地、缺失再拉取、后分析」顺序。

## 查找与拉取顺序

1. 先读 [参考索引](README.md) 与对应 `catalog/` 条目，再按需查阅本地源码。
2. 当前位于链接工作树时，本地源码存放在主工作区的 `Reference/`（`$(git rev-parse --git-common-dir)/../Reference/`），先查主工作区，不因 worktree 忽略目录误判缺失或重复克隆。
3. 确认本地未收录时，用线上搜索定位上游仓库地址，按领域录入清单，显式运行 `pnpm reference update --project <名称>` 克隆到主工作区 `Reference/<领域>/` 后再做本地分析。线上搜索仅用于定位上游地址、实时资讯或非仓库文档。
4. 已有本地源码但未登记时，先预览，再用限定项目的 `update --offline` 补登记。

## 维护约束

- 按领域登记参考项目。保留独立项目原路径。
- 进入上游目录前读取项目自己的 `AGENTS.md`（若存在）。上游规则仅适用于该参考项目。第三方源码默认只读；只有明确运行不带 `--dry-run` 或 `--offline` 的 `pnpm reference update` 才允许克隆或快进共享源码。已有仓库必须确认 `origin` 与清单一致，且工作区状态可读、干净。
- [projects.json](projects.json) 是结构化登记真源，[README.md](README.md) 的分组与项目表由清单生成。用 `pnpm reference check` 检查漂移，用 `pnpm reference update --offline --no-register` 同步已登记项目，或附加 `--dry-run` 只预览。检查和预览不写文件、不访问网络。
- CLI 只新建或刷新带生成标记的 catalog 导读；手写导读与对应上游快照一起保留在原参考提交。
- 从仓库根运行 `node Reference/check-index.mts --catalog`。在主工作区本地源码齐全时，追加 `node Reference/check-index.mts`。
- Git 忽略规则只控制跟踪范围，不授予删除本地资料的权限。
