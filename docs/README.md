# Workloom 文档

Workloom 让个人和小团队在同一工作台派发任务、对照成果并做决定。[工作台全景与返回路径](../ui-design/README.md#界面地图) · [产品定位](../README.md) · [目标与现状](architecture/README.md)

## 按任务查找

- **开始使用**：[安装、迁入与退出](product/README.md#安装与迁入) · [接入项目、切分支和清理工作树](product/README.md#项目与工作树)
- **使用对话**：[新建、收尾与归档](product/README.md#对话与归档) · [预设、附件、命令与 Skill](product/README.md#准备消息) · [发送、排队和审批](product/README.md#发送与恢复) · [阅读位置、查找、分叉与引用](product/README.md#阅读与引用)
- **成员协作**：[派发查账、底稿、待办、取消和取回成果](product/README.md#成员协作)
- **检查工作**：[运行详情、命令输出、文件与逐轮 Diff](product/README.md#检查工作)
- **配置工作台**：[偏好与项目默认值](product/README.md#设置与偏好) · [登录、模型与用量](product/README.md#登录与用量)
- **解决问题**：[设置文件损坏](product/settings-and-recovery.md) · [发出后断线](product/README.md#发送与恢复) · [两处在线状态不一致](product/settings-and-recovery.md#在线状态不一致) · [找不到归档对话](product/README.md#对话与归档)

## 按职责查找

- **产品说明**：[动作与后果](product/README.md) · [术语、别名与区别](product/glossary.md)
- **UI 设计**：[区域、组件与 Story](../ui-design/README.md#界面地图) · [设计约束](../ui-design/DESIGN.md)
- **工程架构**：[当前实现](architecture/codebase-domain-map.md) · [前端状态](../apps/desktop/src/DOCUMENTATION.md) · [目标架构](architecture/README.md) · [决策](decisions/README.md) · [经验](lessons/README.md)
- **研发管理**：[里程碑](milestones/) · [计划](plans/README.md) · [工作项与验收证据](work/) · [开发手册](handbook/README.md) · [参考资料](refs/README.md)（非规范）

### 接手研发任务

- **修改成员协作界面**：从[成员协作](../ui-design/README.md#成员协作)查设计约束、已有场景、组件与签字范围。
- **排查重试、断线恢复**：先[区分用户动作](product/glossary.md#重试重放与重连)，再按[运行与恢复](architecture/codebase-domain-map.md#运行与恢复)查当前实现和反例。

任务作者按[文档生命周期](handbook/standards/document-lifecycle.md)和[同步导引卡](../.agents/skills/workloom/guidance/engineering/truth-sync-and-adr-hygiene.md)定位维护源。行为变化时同步对应正文；验真人从实际差异反查遗漏。模块说明的 owner 和 recheck_when 提示谁在什么变化后复核，last_verified_at 只记录实际核验。

按[交付流程](handbook/workflows/issue-driven-development.md)核对授权。[GitHub Issues](https://github.com/cacayue/workloom/issues) 是本地工作项的[单向镜像](decisions/0021-arch-driven-local-pm.md)。
