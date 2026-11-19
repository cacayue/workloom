# 05 项目管理与本地迭代

目标架构；尚未实现。架构基线：[Issue #4](https://github.com/cacayue/workloom/issues/4)；本轮优化：[Issue #23](https://github.com/cacayue/workloom/issues/23)。
[返回总览](README.md)。

## 按项目选择来源，不复制工作项

项目管理是可选插件，按[插件装配规则](03-workbench-and-tools.md#启停配置在-host-重启后生效)生效（遵循 [INV-02](README.md#全局架构公理architectural-invariants)）。项目配置选择工作项来源并可另选本地计划工具；未配置来源时，普通对话与运行照常可用。Workloom 本仓继续执行 GitHub Issue-first，其他项目可使用各自的工作项系统。

| 配置 | 工作项来源 | 本地计划 |
| --- | --- | --- |
| Workloom 首版集成 | GitHub Issues；只贯通这一个真实外部后端 | 不要求接入 |
| 自有系统 | 按工作项能力契约提供适配器 | 按需配置 |
| GitHub 与 Backlog.md 组合 | GitHub 维护原 Issue | Backlog.md 可选，只维护迭代、实施拆分和顺序 |
| 未配置 | 无工作项面板和外部写入 | 不妨碍普通会话 |

外部来源持有目标、验收条件、负责人与外部状态；Workloom 保存 Thread、Run、权限、检查点及证据。看板直接投影原工作项。若接入 Backlog.md 子任务，通过 Backlog CLI 调用，仅用于细化父工作项；局域网阶段由 Host 串行写入本地计划副本。

**约束与边界（Non-Goals）**：
- 不为展示而重新建卡或复制外部工作项合同；Run 结束不自动验收、合并、发布或关闭工作项（遵循 [INV-05](README.md#全局架构公理architectural-invariants)）。
- Backlog.md 子任务不修改父工作项合同，集成不绑定其内部 TypeScript 类。
- Plane 与 Archify 仅作视图参考，不新增任务主库。

## Host 通过能力调用适配器

首版只要求读取工作项，回写进度为独立可选能力；界面按实际能力与权限呈现操作，只读来源仍可开启会话。Host 根据项目配置选择适配器，其中 GitHub 通过 `gh` 适配器分页读取指定仓库的工作项。

Thread 保存带来源的引用（连接标识、来源范围、外部稳定 ID 与跳转链接），直接关联已有工作项。在线执行前核对当前目标与验收条件；离线时标记最后核对时间。回写进度前核对原目标、当前授权与来源变化，仅发布必要进度并在回写后回读确认；仅当验收通过且另有关闭权限时，才执行关闭。

**约束与边界（Non-Goals）**：
- 前端与 Agent 不直接调用外部来源服务。
- 关联已有工作项时不要求创建同义 WorkItem。
- 切换项目默认来源不重绑历史 Thread；原连接停用后保留引用与证据，不向新来源改写。
- 离线旧快照不冒充远端现状；回写不镜像聊天流水，写入结果未知时先对账而不盲目重试。

## Thread 内轻量 Checklist

首版仅接入 GitHub Issues、未启用 Backlog.md 时，单个 Thread 可维护轻量实施 Checklist，把大需求拆成当前会话可执行的小步。每项保留稳定标识、动作、进度及相关 Run/EvidenceRef；由 Host 随 Thread 持久化，刷新或重连后恢复同一清单，不重做已执行动作。

Checklist 只记录实施顺序与执行进度，不复制 Issue 的目标、验收条件、负责人或关闭状态，不构成第二份外部任务合同，也不强制创建 WorkItem。全部勾选不等于业务验收或 Issue 关闭；Dev 的必要检查仍按[证据门禁](02-runtime-and-providers.md#dev-完成以必要检查证据为门禁)判断。

同一 Issue 的多个 Thread 各自维护当前执行清单，不宣称汇总为新的项目主库。发现任务范围改变时先核对原 Issue；仅经授权回写必要进度，不自动镜像 Checklist 或创建外部子 Issue。

## 实施验收

1. 从 GitHub 读取工作项和验收条件。
2. 从工作项开启 Thread，确认未创建重复任务。
3. 经授权回写进度，回读原工作项确认内容。
4. 用测试适配器重复主路径，确认不修改会话核心。
5. 在未配置来源的项目启动普通对话。
6. 停用原来源并重启 Host，确认历史引用保留且回写不可用。
7. 切换到拥有同号工作项的新来源，确认旧 Thread 不向新来源回写。
8. 模拟写入结果未知，确认对账不重复写入。
9. 不安装 Backlog.md，从 GitHub Issue 开启 Thread、拆分 Checklist 并刷新；确认清单及证据引用恢复，不重复建工作项。
10. 勾选全部步骤但保留必要检查失败，确认 Dev 未完成、Issue 未关闭；同一 Issue 的另一 Thread 不被自动改写。

这些场景是产品实施要求，不是已通过的运行验证。
