# 技能库维护规则

继承 [父级 AGENTS](../AGENTS.md)。先读 [技能库总览](README.md) 与目标 `SKILL.md`。

- 修改或新增活动技能后，同步检查受影响的技能索引（如 [CATALOG](CATALOG.md)、[SKILLS_INDEX](SKILLS_INDEX.md)）及相关测试；不改变宿主加载路径。
- 第三方或上游打包技能目录内附带的 `AGENTS.md`、`CLAUDE.md` 仅作为该技能自身的手册参考，不覆盖 Workloom [根 AGENTS](../../AGENTS.md) 的 Issue 绑定、权限与分支规则。
- 禁止提交技能评估运行副本（`*-workspace/`）、安装依赖与本机缓存。

- 体量按用途复核：`workloom/*` 领域入口和指引卡建议 ≤60 行；`workloom-guide/SKILL.md` 和单条 `flows/*.md` 建议 ≤100 行。超出时检查哪些内容可引用或移入专题，不设行数硬门禁。
- 新增技能或策略前回答四问：能否扩展已有入口？谁会实际使用？违反已有规则时由哪道检查或哪位审查人拦下？什么条件下退役？
