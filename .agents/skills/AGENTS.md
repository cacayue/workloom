# 技能库维护规则

继承 [父级 AGENTS](../AGENTS.md)。先读 [技能库总览](README.md) 与目标 `SKILL.md`。

- 修改或新增活动技能后，同步检查受影响的技能索引（如 [CATALOG](CATALOG.md)、[SKILLS_INDEX](SKILLS_INDEX.md)）及相关测试；不改变宿主加载路径。
- 第三方或上游打包技能目录（如 `gstack/`）内附带的 `AGENTS.md`、`CLAUDE.md` 仅作为该技能自身的手册参考，不覆盖 Workloom [根 AGENTS](../../AGENTS.md) 的 Issue 绑定、权限与分支规则。
- 禁止提交技能评估运行副本（`*-workspace/`）、安装依赖与本机缓存。
