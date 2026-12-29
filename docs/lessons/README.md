# 产品与工程经验

收录产品、开发、测试与发布的可复用经验。文章写症状、适用版本、证据支持的原因、有效与失败方案、验证、预防和恢复。Agent 工具经验进入 [.agents/notes](../../.agents/notes/README.md)。

按时间查：[项目起步至 M1.10 的三日回顾](2026-11-17-to-12-28.md)。

## 从症状找反例

先看触发条件是否相同，再沿链接读首败和复验。下列记录描述历史版本，不代表当前仍有缺陷。

| 用户看到什么 | 容易误判的地方 | 如何区分 |
| --- | --- | --- |
| 第二轮开始后回复空白 | 刷新能恢复就以为没丢首帧 | [M1.5 热流抢先到达](engineering/desktop-stream-ownership-and-long-transcript-perf.md)：先看刷新前的首帧，再核对持久化与重连结果 |
| 重启后委派还在，却不能继续 | 追问成功就当作旧任务恢复 | [M1.10 旅程 6](../work/m1.10-provider-p3.md)：追问新建 Run。看原委派、Run、输入是否保持，双击继续也只能派发一次 |
| 同一旧版生成的队列，有的能继续、有的不能 | 修改样本目录后成功就覆盖原失败 | [#523 复验](../work/restart-queued.md)：9a307759 下匹配目录的旧任务继续后仅一个 Attempt；原样本目录不符，仍拒绝且零派发 |
| 新库能升级，旧库仍卡在迁移 19 | 在新库通过就关闭原库问题 | [迁移保护](../work/m1.10-provider-p3.md)：旧父写者缺原生终态，不能判定已停止。保留阻断，待迁移负责人给出安全路径后用原库复验 |
| 短批流畅，连续运行却超预算 | 拆短进程后达标就归因于噪声 | [#452 首败与复验](../work/m1.10-f2a.md)：首次三项增量 5.55、5.41、6.18 ms，均超 5 ms。关闭采集也漂移；复用 Git 检查点提交后，3a7724d2 按原连续 40 轮复验，36 项达标，绝对耗时仍有漂移 |
| 日志还在，选中的错误行却消失 | 能定位并复制一次就算通过 | [命令输出](../work/tool-call-reading.md) · cb99be2b：选中末尾错误再追加日志。64 KiB 窗口移动后，仍能唯一定位的原文应保持选中；已淘汰或重叠有歧义时不误选别处。原生分片断字另查 |
| 目录没保存，切一下开关错误就消失 | 把最近一次成功当成整个表单成功 | [全局工作树目录](../work/worktrees-directory-locale.md) · 8f47e103：相对路径失焦后立即切 origin。目录 400、开关 200 时保留目录错误和草稿，重启核对磁盘仍是原目录 |
| 清理后只看到列表加载失败 | 以为写入也失败，再清理一次 | [普通清理](../work/feedback-recovery.md) · 647a50ce：隔离工作树清理成功后仅让列表读取失败。成功回执与读取错误应并存，旧行不可操作；只重读列表确认结果 |
| Crew 预设突然显示已删除 | 目录没读到就当成引用不存在 | [嵌套预设](../work/feedback-recovery.md) · af7288f3、c73e9f55：保存预设后让目录刷新失败，保留引用和草稿，暂禁保存 Crew。即使成员都能辨认，也能原地重读目录 |
| 首发气泡迟到，切回历史又重播 | 换了界面节点就当作新消息 | [消息入场](../work/message-entry.md) · 8d8dea26：逐帧看首发与续发，同一消息换节点沿用原时钟，结算和切回不重播。原安装 Host 配生产渲染器已验，高刷体验待人工确认 |
| 折叠的 Diff 标题分不清两个文件 | 展开文件树能找到就算标题可辨 | [文件身份](../work/diff-file-identity.md) · 9509dec6：窄栏放两个同名异目录文件，先不展开辨认，再用键盘看完整路径并核对打开对象。工作区结果不外推到无快照的逐轮模式 |
| 搬目录后提示技能查询失败，分支也空了 | 能沿软链接打开文件，工作区身份就一定有效 | [原项目改绑](../work/project-directory-recovery.md) · 60a162a7：旧路径留软链接，取消不写入；选新目录等过一轮刷新，确认后只改绑一次。RC.8 原生选择器已验，项目 ID 与草稿保留。仅槽位失效时不改主目录 |
| 新对话刚排队就闪现工作区不可用 | 上次列表里没有新工作树，就判定目录失效 | [新线程绑定](../../apps/desktop/src/features/thread/thread-index.ts) · d5a4224c：先缓存旧列表再新建，观察首帧到重读结束；与真正移除工作树对照。已核缓存重置逻辑，原对话未提供真实 Host 复验 |
| 切模型后按钮说重试，点击仍返回旧结果 | 把核对丢失的回执当作新派发 | [J-CONV-04](../work/m1.10-test-system-rebuild.md) · 4d98f4e8：同页对照正常和待确认两轮，核对双语按钮、提示及菜单。核对前后输入、Run、Attempt 各保持 3 条；主动重发才用新键和新模型 |
| CLI 有完全访问选项，委派却被拒绝 | 把底层选项或模型目录声明当成实际授权 | [委派权限](../work/m1.10-provider-p2.md)：分别查父级上限、目标支持和实际生效值。agy 1.6.2 样本默认逐次审批；拒绝后核对文件内容与修改时间。[历史权限探测记录](../work/m1.10-provider-p3.md)不等于正式启用 |
| 本机能派发，精简环境首次请求就失败 | 无法确认进程可复用，就认为本次连接不可用 | [Codex 连接](../../apps/server/src/providers/codex/_internal/client-lease.ts) · a268ac28：从 PATH 排除 Codex，但由启动器提供可用连接。身份持续未知时首发可用，下一次不能复用；另测身份变更和断开 |
| 没隐藏模型却出现折叠项，切服务商后默认值难辨 | 未收藏等于隐藏，最近手选等于新对话默认 | [模型选择](../work/m1.10-provider-selection.md) · 65033c2e：混合收藏与未收藏，分别设零个和一个隐藏项。RC.9 切回 Codex、Pi 恢复各自手选，新草稿仍按项目覆盖或继承全局。只验选择与存储，未验 Pi 推理 |

### 设计与交付中容易答错的问题

- **改版后的输入框功能还在吗？** 2026-12-24 工作台原型评审中，另写的文本框漏了附件和快捷入口，实时审批也误用了运行详情弹窗。换回 UnifiedComposer 后，从新建清空草稿开始，试 @、/、$ 和权限切换，再拒绝输入框上方的审批、继续队列、停止成员并检查终态、按 Enter 追问。该轮只有 Story 回放，不能证明正式 Host 行为。
- **安装后用户从哪里继续？** 同日测试版交付中，另装独立应用没有更新用户原来的入口。要求覆盖时，从原系统入口重开，核对安装版本、Host、旧配置和历史；隔离实例只能证明候选能启动。该次 Linux 反馈不证明其他平台的升级行为。

本仓没有相应记录时，可从 [Alma 外部场景](../refs/2026-12-28-incident-replay/README.md)选一个反例验证。相似症状不能证明同一根因。

## 工程经验主题索引（开发与评审自检）

遇到以下场景时，先对照对应主题判断是否出现同类反模式或重复造轮子：

| 主题 | 适用场景 / 排查信号 | 正文入口 |
| --- | --- | --- |
| **跨包契约与纯 TS 边界** | 修改 `@workloom/contracts` 或跨包依赖方向、避免泄漏 Node/Effect | [contracts 纯 TS 与包边界](engineering/2026-11-23-contracts-pure-ts-and-package-boundaries.md) |
| **Effect v4 与 Stdio 客户端** | 改造 Provider 子进程 stdio 通信、Effect 资源管理与测试 | [Effect v4 Stdio 重构与测试](engineering/2026-11-24-effect-v4-stdio-client-refactor-and-testing.md) |
| **SSE 解码、恢复与双流边界** | 新增/修改 SSE 订阅、坏帧恢复、判断多条 SSE 流该共享什么 | [SSE 实时流解码、坏帧恢复与双流职责边界](engineering/sse-stream-decoding-and-recovery.md) |
| **SQLite 批量读与响应 I/O** | 列表接口/首帧出现 `1+kN` 查询放大，或响应投影耦合目录扫描 | [SQLite 列表读放大与设置响应 I/O 耦合](engineering/sqlite-batch-projections-and-settings-io.md) |
| **Git 基线、Worktree 与防过度设计** | 多个模块重复拼装 Git 环境/解析 worktree，或犹豫是否合并相似状态枚举 | [Git 环境基线、Worktree 解析与反过度设计状态边界](engineering/git-env-worktree-parsing-and-state-boundaries.md) |
| **运行时并发插话、取消与进程清理** | `auto` 插话转瞬失效被误取消、`queued` 不可取消、损坏进程登记阻断启动 | [运行时并发插话退回、取消状态机与进程清理容错](engineering/runtime-concurrency-cancellation-and-steer-fallback.md) |
| **多驱动能力单源与注册表热更新** | 接入 Pi/ACP 前排查 `driverKind` 硬编码、工作区模型解析与全量重建中断会话 | [多驱动能力单源、工作区模型解析与注册表差量更新](engineering/multi-driver-capability-and-registry-boundaries.md) |
| **桌面流式状态所有权与长对话性能** | `refresh()` 空转、换 Run 首帧丢失、`OutcomeUnknown` 锁死草稿或长对话掉帧 | [桌面端流式状态所有权、草稿逃生舱与长对话渲染性能](engineering/desktop-stream-ownership-and-long-transcript-perf.md) |
| **回环 CSRF、渲染外泄与 SQLite 演进** | 空体 `POST` 跨端口 CSRF、Markdown 外链图片防外泄、路径守卫与 SQLite 回滚/索引 | [本机回环 CSRF、渲染外泄、路径守卫与 SQLite 事务演进](engineering/loopback-csrf-workspace-guard-and-sqlite-evolution.md) |
| **Codex 协议超时、回放与探测降级** | RPC 缺少超时上限、MCP 失败 `error` 丢弃或无截断、探测吞没底层 `stderr` | [Codex 原生协议超时边界、回放保真与探测降级](engineering/codex-protocol-timeout-transcript-and-probe.md) |
| **检查器、查找与设置生命周期隔离** | `DiffReview` 时间戳 key 重挂载、失败补丁重放、查找劫持滚动、设置跨项目错配 | [桌面端检查器、页内查找与设置面板的生命周期隔离](engineering/desktop-inspector-find-and-settings-lifecycle.md) |
| **多 Agent 编排 MCP、只读与取消避坑** | M1.7 委派工具超预算截断/串台、假只读、前缀缓存断裂、父 Stop 连坐子任务或 `steer` 吞结果 | [多 Agent 编排的 MCP 挂载、驱动禁写与取消/唤醒生命周期避坑清单](engineering/orchestration-mcp-readonly-and-lifecycle-pitfalls.md) |

## 维护边界

区分已证实原因与推断。日志只链接脱敏证据。经验升级为强制要求时更新所属规范，不在经验中隐式增加授权或门禁。

遵循 [父级 AGENTS](../AGENTS.md) 和 [文档生命周期](../handbook/standards/document-lifecycle.md)。具体主题、功能或服务随真实内容建立。
