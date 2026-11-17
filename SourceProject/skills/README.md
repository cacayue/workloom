# 技能治理参考

本目录保存阅读副本，不安装或注册技能。
当前可调用技能仍由根 `.agents/skills/` 与宿主维护。

## 四种状态分别验证

1. 来源存在：项目与版本可查。
2. 内容可定位：索引、名称和路径一致。
3. 宿主已加载：实际工具或能力列表可确认。
4. 行为可用：真实调用满足目标与权限。

静态校验不能替代后两项。
更新外部技能时保留来源、许可和本地适配。
生成区修改生成源；可编辑源按其维护流程修改。

## 阅读入口

- [生命周期规范](../handbook/original/skill-lifecycle-standard.source.md)
- [研发路由](rd-harness-auto.source.md)
- [Issue-first](github-issue-first-delivery.source.md)
- [技能检查](local-skill-check.source.md)
- [清单生成](local-skills-manifest.source.md)
- [安全写入](safe-file-write.source.md)
- [原技能索引](original/SKILLS_INDEX.md)
- [原宿主目录](original/CATALOG.md)
- [原 allowlist 文本](original/local-skill-allowlist.txt)
- [原 allowlist JSON](original/local-skill-allowlist.json)

以上 allowlist 只反映来源版本，不控制本项目宿主。
需要启用参考技能时，另走当前宿主的技能维护流程。
