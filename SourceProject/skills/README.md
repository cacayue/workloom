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

## Workloom 活动库退役记录

Workloom 在 [Issue #19](https://github.com/cacayue/workloom/issues/19) 将旧仓执行链和低频套件移出活动技能库。RD Harness 按上表的阅读副本查阅；标准工作台可以借鉴其阶段与交付方法，不执行该副本或旧仓命令。

需要查阅退役技能的原文件、许可或本地适配时，从 Workloom 基线 `17520bb655f2099fde11498772e4e4a73b4a1ad3` 读取。例如：

```bash
git show 17520bb:.agents/skills/openspec/openspec-explore/SKILL.md
```

[Issue #39](https://github.com/cacayue/workloom/issues/39) 从活动库退役 gstack（上游版本 `5dcd76b4eae6bb06f73460d3ab29cef8e33e8537`）及以下 8 个 .NET/C# 专项 Skill。退役前的 Workloom 基线为 `6c589a7`。

- `architecture/`：`aggregate-design-assistant`、`legacy-system-migration-planner`、`value-object-entity-converter`
- `quality-assurance/`：`async-concurrency-pattern-recommender`、`performance-aware-coding-assistant`、`performance-regression-detector`、`production-diagnostics-assistant`、`unit-test-auto-generator`

```bash
git show 6c589a7:.agents/skills/gstack/browse/SKILL.md
git show 6c589a7:.agents/skills/architecture/aggregate-design-assistant/SKILL.md
```

Issue #39 的七主题重组也使用 `6c589a7` 作为退役与迁移前基线。用 `git ls-tree -r --name-only 6c589a7 -- .agents/skills` 查找旧路径，再用 `git show 6c589a7:<旧路径>` 读取。

按需重新采用时，先核对实际消费者、维护来源和运行条件。不要恢复整套旧仓规则。
需要启用参考技能时，另走当前宿主的技能维护流程。

Issue #35：以下技能不再注册。恢复原文、许可与适配时，从 `ff33a84` 读取相应路径，而非恢复整个活动套件。

- `.agents/skills/architecture/aggregate-design-assistant`
- `.agents/skills/architecture/value-object-entity-converter`
- `.agents/skills/architecture/legacy-system-migration-planner`
- `.agents/skills/quality-assurance/async-concurrency-pattern-recommender`
- `.agents/skills/quality-assurance/performance-aware-coding-assistant`
- `.agents/skills/quality-assurance/performance-regression-detector`
- `.agents/skills/quality-assurance/production-diagnostics-assistant`
- `.agents/skills/quality-assurance/unit-test-auto-generator`
- `.agents/skills/ecc/frontend-patterns`
- `.agents/skills/ecc/backend-patterns`
- `.agents/skills/ecc/database-migrations`
- `.agents/skills/ecc/api-design`
- `.agents/skills/ecc/coding-standards`
- `.agents/skills/ecc/deployment-patterns`
- `.agents/skills/ecc/docker-patterns`
- `.agents/skills/ecc/project-guidelines-example`
- `.agents/skills/ecc/article-writing`

### Issue #119 · 高风险上游 Skill 只读隔离（`REFERENCE_ONLY`）

[Issue #119](https://github.com/cacayue/workloom/issues/119) 按 [Issue #90 裁决 5](../../docs/plans/archive/legacy-work-items/issue-90/proposal.md) 将携带越权副作用或指令层级冲突的上游 Skill 移出 `.agents/skills/` 默认发现范围并从 `.agents/skills/sources.json` 解绑，保留完整只读参考副本（`REFERENCE_ONLY`，不自动同步、不参与宿主发现）：

| 原路径 | 只读参考副本 | 上游来源与固定版本 | 许可 | 隔离原因 |
| --- | --- | --- | --- | --- |
| `.agents/skills/skill-maintenance/darwin-skill` | [quarantined/darwin-skill/SKILL.md](quarantined/darwin-skill/SKILL.md) | `https://github.com/alchaincyf/darwin-skill` @ `8a8b66258e3c45d6ae4aea39719468c6428fcb0a` | MIT | 只读质量评估也会写入 `.last-update-check`，优化模式自动建分支并提交，与本仓授权与钩子边界冲突 |
| `.agents/skills/thinking-and-planning/arming-thought` | [quarantined/arming-thought/SKILL.md](quarantined/arming-thought/SKILL.md) | `https://github.com/HughYau/qiushi-skill` @ `5ace7173b2d71fa7848c56a29f74b39d611c6cb3` | MIT | 将用户指示排在宿主系统与安全约束之前，与本仓及宿主安全优先级冲突 |

## 已退役入口

Workloom 使用 React 19。Vue 手册不再作为活动技能加载；可从 Git 提交 `57f37976` 的 `.agents/skills/architecture-and-engineering/vue/` 读取退役前快照。

## #295 退役入口

规划承接 mattpocock::research、to-spec、to-tickets。非项目栈的 ecc::api-design、backend-patterns、database-migrations、frontend-patterns 与 open-pencil 退出发现面。pstack::poteto-mode 作为[离线原件](../../.agents/references/upstream/pstack/poteto-mode/README.md)保留；[来源与版本](../../.agents/references/upstream/SOURCES.md)。
