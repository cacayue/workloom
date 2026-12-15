# Workloom 文档

从[里程碑](milestones/)查目标，从[本地工作项](work/)查范围、进度和验收证据。按[交付流程](handbook/workflows/issue-driven-development.md)核对本次授权。[GitHub Issues](https://github.com/cacayue/workloom/issues) 是[单向镜像](decisions/0021-arch-driven-local-pm.md)。

## 按任务查找

- **修改成员协作界面**：从[成员协作](../ui-design/README.md#成员协作)查设计约束、已有场景、组件与签字范围。
- **排查重试、断线恢复**：先[区分用户动作](product/glossary.md#重试重放与重连)，再按[运行与恢复](architecture/codebase-domain-map.md#运行与恢复)查当前实现和反例。

任务作者按[文档生命周期](handbook/standards/document-lifecycle.md)和[同步导引卡](../.agents/skills/workloom/guidance/engineering/truth-sync-and-adr-hygiene.md)定位维护源。行为变化时同步对应正文；验真人从实际差异反查遗漏。模块说明的 owner 和 recheck_when 提示谁在什么变化后复核，last_verified_at 只记录实际核验。

- [产品规则](product/README.md)：目标、业务规则与使用说明。
- [架构说明](architecture/README.md)：目标总览、技术栈、运行、协作、项目与知识专题。
- [ADR](decisions/README.md)：重要决定、原因和替代关系。
- [经验](lessons/README.md)：可复用的产品与工程经验。
- [开发手册](handbook/README.md)：目录、流程和规范。
- [开发计划](plans/README.md)：人工实施步骤和验收。
- [外部讨论与预研参考](refs/README.md)：非规范性外部讨论与预研笔记（不作现行规范）。

架构正文按总览与专题维护；其他正文随真实任务加入。参考材料仍从根 Reference、SourceProject 和 Design 进入，不自动成为现行规范。
