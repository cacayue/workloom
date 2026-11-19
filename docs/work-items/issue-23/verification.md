# ToB 交付工厂架构收敛验证

任务：[Issue #23](https://github.com/cacayue/workloom/issues/23)，延续 [Issue #4](https://github.com/cacayue/workloom/issues/4)。
本轮输入基线：`0530dc8587a81bd8b41da6152ab44f544937e6db`。范围见[逐文件计划](plan.md)，前轮记录由 Git 保留。

## 内容与边界

- README 与 01–07 保持“目标架构；尚未实现”，未新增精确包版本或修改依赖。
- ToB 1–3 人定位贯穿 Agent 生产、人类决策/批注/验收；Workloom 自身技术栈不强加给接入项目。
- 保留 Effect 基础设施、FTS5 中文短词、决策卡片与 Dev EvidenceRef 门禁；本轮未重复创建同义契约。
- Bootstrap 明确静态画像、Agent 经验匹配与接入方案确认。确认不成为普通知识维护审批，不自动安装依赖或重启活动 Host。
- M2 只落地画像与索引/Skill 最小闭环，插件装配在 M3；富文本后置，M4 聚焦批注画布，M5 改为条件评估。
- 小团队通过单 Host 本地操作与 Git 分支交接协作，不实现多人在线鉴权、Awareness 或 Hub/Runner，也不冒认他人签字。
- 待我决策/待我验收投影已有对象，不新增任务主库；验收记录不自动关闭 Issue、合并或发布。
- 0 Token 限本地无模型处理；Graphify 关闭语义与模型兜底，Agent 分析另计用量。参考依据来自仓内固定版本 README，未运行 CLI 验证。
- 模型路由受能力、权限、数据出口与预算约束；经验共享保留私人和跨客户数据边界。

## 文档检查

执行 `python3 .local/issue-23/check_tob_docs.py`，对照本轮基线检查公理、Non-Goals、目标标签、围栏、本地链接与锚点。
检查覆盖架构 Markdown、两份图示阅读页与本任务材料；结果记录在忽略的 `.local/issue-23/tob-check-docs.txt`。
结果：17 份文件、332 个本地链接/锚点检查通过；117 行公理与 Non-Goals 原文保留。
逐段审查八份正文与直接引用，未发现新增条款与既有 Non-Goals 冲突。
Bootstrap 标题变更已同步引用；检查目录职责、08、ADR 0002–0004 和 Workloom Skill 入口，未改变其职责或历史决定。
`git diff --check` 通过；本轮不修改产品源码、配置、测试、UI 原件或活动 Skill。

## 阅读页与图示

两份阅读页重新生成，均为 0 STE 警告。
本机 Chrome 在 1280 × 1100 视口导出后，实际检查新增定位、Token 口径、待更新提示与导航，无新增文字裁切。
截图目视检查后归入 `.local/issue-23/tob-index.png` 与 `.local/issue-23/tob-knowledge.png`。
图 01、03、04–05 的新增细节仍未重绘，已扩展[待更新项](../../architecture/diagrams/README.md#待更新项)；两份阅读页区分本轮文字检查与原图验证。

## 未运行与交付边界

未运行产品构建、Provider 路由、Graphify、FTS5 语料、Bootstrap、OpenPencil 或多人联调；未实测 Token 节省。
正文中的运行场景是后续验收要求，不是本轮产品通过证据。
后续由实施 owner 验证上述能力，图示 owner 按已列差异同步原生源与导出物。
本轮仅本地提交并回写 Issue，不推送、合并、发布或关闭 Issue。
