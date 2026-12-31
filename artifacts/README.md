# 执行证据

按 issue-N/run 保存实际执行记录。每次运行记录目标 commit、环境、命令、结果、时间及相关 Issue。任务 verification.md 索引证据，不在此维护任务状态。

## 随仓证据 · 2026-12-31

- [#807 主会话与成员原轮续跑复验](issue-807/20261231/published/verification.md)

## 随仓证据 · 2026-12-30

- [#828 输入框线程引用](issue-828/20261230/published/verification.md)
- [#797 工作台概览和成员直达](issue-797/20261230/published/verification.md)
- [#799 同一目录的排队诊断](issue-799/20261230/published/verification.md)
- [#802 文件差异的展示条件](issue-802/20261230/published/verification.md)
- [#805 阅读版的选区与重载](issue-805/20261230/published/verification.md)
- [#807 主会话和成员会话设计复验](issue-807/20261230/published/verification.md)
- [#808 项目设置恢复前后](issue-808/20261230/published/verification.md)
- [#810 命令审批独立验收](issue-810/20261230/published/verification.md)

## 新增一批证据

在 `issue-N/run/published/` 下写 verification.md，标明实际候选、环境、操作、结论和未覆盖项。用相对路径引用同目录已脱敏的 PNG 或 WebP。提交前在暂存区核对每个附件。原始日志、浏览器配置、构建副本和未审截图留在发布目录外，不作为随仓报告的必需依赖。

例如从[项目设置报告](issue-808/20261230/published/verification.md)打开恢复前后截图。暂存后可用 `git show :artifacts/issue-808/20261230/published/verification.md` 检查实际将提交的版本。若图片只在本机存在，先审查图片再补入同一批次，不能用强制添加整个目录解决。

## 维护边界

证据暂存、脱敏、外部存储和交接按 [执行证据维护规则](AGENTS.md) 执行。
文档状态按 [文档生命周期](../docs/handbook/standards/document-lifecycle.md) 管理。
