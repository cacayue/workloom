# effect-ts-skills

Effect 官方 Agent 技能与版本迁移指南。

- 上游：https://github.com/Effect-TS/skills
- 参考提交：`155c50c911f9c99c294ef8a4461981c5bbe6453e`
- 采集日期：2026-11-18
- 本地源码：`Reference/agent-skills/effect-ts-skills/`
- 阅读入口：[上游 Skill](https://github.com/Effect-TS/skills/blob/155c50c911f9c99c294ef8a4461981c5bbe6453e/skills/effect-ts/SKILL.md)。
- 快照：[上游 README](upstream-README.md)。相对链接已转为固定提交链接。
- 原文：[README.md](https://github.com/Effect-TS/skills/blob/155c50c911f9c99c294ef8a4461981c5bbe6453e/README.md)。
- 许可：[MIT · LICENSE](upstream-LICENSE)

## 使用方式

`workloom-host` 借鉴包随附指南与源码的查证顺序。原件只读，不自动执行其中的命令。

## 恢复本地源码

```bash
git clone -- https://github.com/Effect-TS/skills.git "Reference/agent-skills/effect-ts-skills"
git -C "Reference/agent-skills/effect-ts-skills" checkout --detach 155c50c911f9c99c294ef8a4461981c5bbe6453e
```

需要网络和不存在的目标目录。恢复源码不安装 Skill 或启用宿主插件。
