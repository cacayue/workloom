# SkillOpt

把 Agent 技能文档当作可训练参数，以类似深度学习的迭代与验证门控优化技能，不改模型权重。

- 上游：https://github.com/microsoft/SkillOpt
- 参考提交：`a192a6fb0ac343babb1d2a00226b0cef550aa2a9`
- 采集日期：2026-12-11
- 本地源码：`Reference/agent-skills/SkillOpt/`
- README 来源：`README.md`；本地修改：无。
- 快照：[上游 README](upstream-README.md)。
- 原文：[README.md](https://github.com/microsoft/SkillOpt/blob/a192a6fb0ac343babb1d2a00226b0cef550aa2a9/README.md)。
- 许可：[LICENSE](upstream-LICENSE)

## 使用方式

1. 阅读快照，确认能力与限制。
2. 按研究目标阅读本地源码，不自动执行其脚本。
3. 本项目无独立 `AGENTS.md`，遵循根与 `Reference/` 规则。

## 恢复本地源码

```bash
git clone -- https://github.com/microsoft/SkillOpt.git "Reference/agent-skills/SkillOpt"
git -C "Reference/agent-skills/SkillOpt" checkout --detach a192a6fb0ac343babb1d2a00226b0cef550aa2a9
```

恢复命令需要网络和目录不存在。本文未执行恢复，也未验证远端可达。
本地修改不由提交号恢复；如需复现改动，另行保全原工作区。
阅读入口不证明项目已安装、可运行或已被本项目采用。
