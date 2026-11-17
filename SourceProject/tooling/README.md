# 工程工具参考

来源脚本保持原始代码，未适配为 MyAgent 门禁。
它们只依赖 Node 标准库，但仍绑定原项目目录或合同。

| 工具 | 身份 | 使用条件 |
| --- | --- | --- |
| [技能校验器](repo/scripts/skills/validate-skills.cjs) | REFERENCE_ONLY | 原布局的 `.agents`、allowlist 与 CATALOG |
| [技能校验器测试](repo/scripts/skills/validate-skills.test.cjs) | RUNNABLE_TEST | Node 支持内置测试；测试使用独立临时夹具 |
| [文档链接检查](repo/scripts/check-docs-links.mjs) | REFERENCE_ONLY | 原项目文档布局与历史分层 |
| [根目录卫生](repo/scripts/verify-root-hygiene.mjs) | REFERENCE_ONLY | Git 仓库与原项目目录白名单 |
| [产物卫生](repo/scripts/verify-artifact-hygiene.mjs) | REFERENCE_ONLY | 原项目的产物路径和执行参数 |

## 运行唯一已选定的测试入口

```bash
node --test SourceProject/tooling/repo/scripts/skills/validate-skills.test.cjs
```

该测试验证校验器的夹具行为，不证明根活动技能库同步通过。
不要在 MyAgent 根目录执行参考脚本来判断当前项目卫生。
采用某个工具时，先适配目录和调用方，再增加对应检查。
