# onlook

面向真实代码仓的本地无限画布设计工作台，支持多视口预览与 BYOA 改码。

- 上游：https://github.com/onlook-dev/onlook
- 参考提交：`e16809c6cceb1167f76cabb06be7791ca5be9097`
- 采集日期：2026-12-10
- 本地源码：`Reference/design-frontend/onlook/`
- README 来源：`README.md`；本地修改：无。
- 快照：[上游 README](upstream-README.md)。
- 原文：[README.md](https://github.com/onlook-dev/onlook/blob/e16809c6cceb1167f76cabb06be7791ca5be9097/README.md)。
- 许可：[LICENSE](upstream-LICENSE)（源码为 Apache 2.0，不含图标与品牌素材，见上游 `ASSETS.md`）

## 使用方式

1. 阅读快照，确认能力与限制。
2. 按研究目标阅读本地源码，不自动执行其脚本。
3. 进入源码前读取项目自身规则（`Reference/design-frontend/onlook/AGENTS.md`）。

## 恢复本地源码

```bash
git clone -- https://github.com/onlook-dev/onlook.git "Reference/design-frontend/onlook"
git -C "Reference/design-frontend/onlook" checkout --detach e16809c6cceb1167f76cabb06be7791ca5be9097
```

恢复命令需要网络和目录不存在。本文未执行恢复，也未验证远端可达。
本地修改不由提交号恢复；如需复现改动，另行保全原工作区。
阅读入口不证明项目已安装、可运行或已被本项目采用。
