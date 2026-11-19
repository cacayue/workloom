# 目标架构优化验证

任务：[Issue #23](https://github.com/cacayue/workloom/issues/23)，延续 [Issue #4](https://github.com/cacayue/workloom/issues/4)。
输入基线：`4b939173be962380a55829a82e84da1f032f53b8`。修改范围见[计划](plan.md)。

## 变更与边界检查

- 01–07 与总览保持“目标架构；尚未实现”。未更改包清单、锁文件或新增精确版本。
- 对比基线，INV-01 至 INV-05 与既有 Non-Goals（含表格边界）原文保留。
- Dev 证据门禁只作用于显式研发流程；决策卡片不替代执行授权，不引入知识审批。
- OpenPencil 单人路径与后续 Yjs 分开；Effect 限 Host 基础设施，业务与常规适配器使用直接 TypeScript。
- Thread Checklist 不复制外部合同；偏差视图不自动覆盖规则；Bootstrap 不迁移目录或覆盖现有规则。
- M1–M4 各有可观察验收与 Dogfooding 用途，M5 后置；现有 Issue 按合同范围映射，不声明里程碑已完成。
- 已检查目录职责、ADR 0003/0004、Workloom Skill 入口与直接引用；职责及既有锚点不变，无需修改活动 Skill 或历史 ADR。
- SQLite 官方 FTS5 资料确认 trigram 的三字符限制；中文分词选型仍由产品试点验证。

## 静态检查与页面检查

本地检查命令：`python3 .local/issue-23/check_docs.py`。
检查覆盖架构目录 Markdown、两份图示阅读页、当前任务计划与本记录；解析本地目标及标题锚点，检查围栏、目标标签和公理/Non-Goals 保留。
结果：17 份文件、311 个本地链接/锚点与 117 行公理/Non-Goals 原文检查通过。
检查脚本与输出保存在忽略的 `.local/issue-23/`，不作为产品测试代码。

两份阅读页由 visual-answer HTML CLI 重新生成，均为 0 STE 警告。
使用本机 Chrome 无界面导出，在 1280 × 1100 视口实际检查两页顶部新增说明、导航与现有图像加载。
新增“尚未绘入原图”提示及正文链接可读，无新增文字裁切。
截图检查后归入 `.local/issue-23/architecture-index.png` 与 `.local/issue-23/knowledge.png`。
这不是全页图形复验，也不复用旧截图声称本轮重绘完成。

`git diff --check` 通过。差量仅涉及架构正文、图示阅读说明/派生 HTML 和本任务材料。

## 未运行与后续边界

未运行产品构建、Provider、OpenPencil、FTS5 语料、Graphify 或多人联调。本轮没有产品实现，正文中的场景均为后续验收要求。
图 01、03、04–05 未重绘，具体差异已列入[图示待更新项](../../architecture/diagrams/README.md#待更新项)。后续图示 owner 须同步原生源与导出物；原 UI 合同未改动。
本地提交与回写由本任务记录；不推送、合并、发布或关闭 Issue。
