# 文档维护入口

继承 [根 AGENTS](../AGENTS.md)。编辑前读取目标正文、所属 Issue 和直接引用方。
更新正文时同步受影响的引用方、导航、链接和示例；提交前核对相对链接、术语、状态及受影响的引用方。

| 目录 / 任务 | 维护入口 | 核心约束 |
| --- | --- | --- |
| 产品规则 (`product/`) | [目录说明](product/README.md) | 绑定 Issue 确认范围；区分已批准目标、当前实现与待验证行为；同步设计、计划与测试 |
| 产品术语 | [产品术语表](product/glossary.md#如何收录) | 在对应 Issue 确认语义后更新条目，链接规则正文，并同步相关界面、契约和文档用词 |
| 架构说明 (`architecture/`) | [局部规则](architecture/AGENTS.md) | 标明目标架构或现行实现；同步 `diagrams/` 与 [Workloom 技能](../.agents/skills/workloom/README.md) 的引用 |
| 架构决策 (`decisions/`) | [局部规则](decisions/AGENTS.md) | 保留历史身份；理由或选择变化时新增修订并标注 `amends`/`supersedes` |
| 产品与工程经验 (`lessons/`) | [目录说明](lessons/README.md) | 区分已证实原因与推断，只链接脱敏证据；升级为规范时更新目标文档，不隐式增设门禁 |
| 开发手册 (`handbook/`) | [目录职责](handbook/repository-layout.md) · [生命周期](handbook/standards/document-lifecycle.md) · [写作规范](handbook/standards/engineering-and-writing.md#技术写作) · [交付流程](handbook/workflows/issue-driven-development.md) | 仅维护已采用规范（研究材料留 `SourceProject/`）；修改时同步检查受影响的 `AGENTS.md` 与 Skill |
| 开发实施计划 (`plans/`) | [目录与格式](plans/README.md) | 只读查阅已归档计划；已有实施工作包在原路径修订，当前状态见 [work/](work/) |
| 外部讨论与预研参考 (`refs/`) | [目录与规范](refs/README.md) | 非现行规范，不得作实现依据或门禁；按专题与 MECE 提炼，`raw/` 只读溯源，沉淀后回填 `adopted_by` |

上述合并管理的子域产生复杂独立约束时，再按需拆分局部 `AGENTS.md`。

讨论默认留在对话；未立项的外部长讨论与预研导出可按[参考区规范](refs/README.md)暂存并提炼到 `docs/refs/`；获授权立项后按[任务工作包规范](plans/README.md)选择 PLAN、options、design 或 analysis。外部源码导读归 Reference/catalog/。拍板后提炼正式正文；验收证据写入工作项，同步关联的 `refs/` 状态。
