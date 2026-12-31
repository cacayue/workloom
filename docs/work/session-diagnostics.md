---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/850
---

# 会话断线的本地诊断与恢复

沿用[可观测性边界](../architecture/11-observability.md)。原现场主线程持续写入但桌面读取失败，首次异常未知。优先支持脱敏文本和离线 CLI，不建设监控页面，不改变原 A2 测量、传输阈值或业务账本。

## 验收标准

- [ ] 短断恢复后以及应用关闭后仍可从时间范围追到首错、连接和恢复；不能配对、缺测、未知版本、尾行损坏分别报告。正常切换不误归因。
- [ ] 双端独立有界写入，故障前 60 秒、恢复后 30 秒，单端 10 MiB 或 7 天先到先清。禁正文、命令、路径和凭据；写入失败不阻断业务。
- [ ] 本机 CLI 文本与 JSON 同源，支持状态、列表、单次、脱敏导出与离线读取。Agent 在线逐次按 MCP 身份核权，离线只读获准材料。
- [ ] 快照返回不能提前解锁审批。切线程、撤权、回执未知不误提交，重连不重跑。隔离候选仅凭材料盲诊，保留首次失败与证据缺口。

## 执行步骤（Tasks）

1. D01–D06：契约、独立记录、Host 与 Desktop 采集、关联分析与安装候选 CLI。
2. D07–D09：授权查询、独立盲诊、审批恢复安全。未证明的传输原因不猜修。
3. 提示改版须同构 Story 签字；治理、稳定版发布另核权。

## 验收证据

2026-12-31，基线 c3447f327，未安装的 Linux unpacked 候选 1.11.0-dev.1917.gc3447f32.dirty。按[采集与查询说明](../../apps/server/src/diagnostics/DOCUMENTATION.md)显式启用。候选本地实施，未发布。

- 真实隔离 Host 使用受控 Provider，超前游标落盘 cursor_ahead，正常订阅未误报；退出后 CLI 读回 12 条 Host 记录，缺桌面侧时返回 4。坏行、截断、未知版本可区分。
- 独立离线盲诊首败：同连接被推定为同因。分列 hostObservation、cause 与 unverified 后原材料复验通过。导出后诊断标识重新编号。
- 隔离 Electron 打开已结算的夹具会话，中断该实例的 Host。首次因页面重载丢失恢复关联；修复后再次订阅，退出后 CLI 读回 21 条关联事件，桌面恢复 1485 ms，Host 关闭为 shutdown，业务影响未知。仅进程内短期关联线程，不把线程键写入诊断文件。未验证真实 Provider 消息完整性。
- 隔离 MCP：未完成派发时拒绝；活动 root 和 parent 均读到本线程的 cursor_ahead，额外指定其他线程参数返回 -32602。
- 首次 verify 在默认临时目录有 9 项失败。/tmp/.git 影响非 Git 工作区判定，独立 TMPDIR 下只剩 P15 默认并发超时。保留 5000 ms 与原断言，独立 TMPDIR 下 pnpm exec vitest run --maxWorkers 3 全部 434 项通过；最终 check:fast 通过。默认并发 verify 未通过。

### 默认开启后的复验

用户已确认本地脱敏诊断默认开启。未设变量时 Desktop 和 Host 均启用；设置 `WORKLOOM_SESSION_DIAGNOSTICS=0` 并完全重启可停用，已有记录仍能离线读取。只改变候选，未安装。以下均使用隔离数据。

- 每端分批写入 32,000 条记录，均保留 40 段，Desktop 10,249,718 字节，Host 10,339,311 字节，无写入丢弃。预置的 8 天前分段被清理；验证的是年龄与容量边界，不是连续七天运行。
- 真实 Electron 线程订阅注入 2,100 帧，前 100 帧预热。关闭与默认开启的同步事件处理 p95 分别约 0.3 ms 和 0.2 ms，增量小于 5 ms。只测派发到同步处理返回，不含网络、绘制或真实 Provider。关闭时无连接标识，默认开启时有。
- 高压后触发 stream_error，首次因追加故障标识使前情超出队列，最后可见应用序号为 2048，缺末尾 63 条。改为首错优先、由近向远写入前情，同负载保留首错和末帧 2111；仍丢弃 63 条较早的诊断记录，CLI 标记 desktop:dropped。物理行顺序不能当时间线。
- 最终重打包后同样负载的关闭／开启 p95 约 0.1／0.2 ms。另行强制中断隔离 Host（SIGKILL），默认开启时真实桌面重新订阅，退出后 CLI 读回 16 条事件、desktop_operable 1621 ms、host:unclosed_generation，未推定 Host 首因。单独向 Host 发 SIGTERM 则 18 秒内未见桌面重载，关闭采集后同样复现，旧进程仍在；此路径未通过。
- 默认开启后首次 verify 有 P15、restart-dispatch、orchestration-facade 三项超时。调整前情保留顺序后再跑，六项检查通过，默认并发 433/434，P15 用时 8451 ms，超过原 5000 ms。相同临时目录隔离规则下，以 3 个工作进程复跑 43 文件、434 项全部通过，未改超时与断言。
- 独立 Web Desktop + 隔离 Host + 受控 Provider：待审批时切到另一线程并切回未作答，批准一次后仅一次 accept、一条 recorded，Run succeeded。此轮 HTTP 200 先于切换。
- 补验在 Host 返回 200 后丢弃客户端审批响应，完成事件仍由流送达。切换并重载后仅一次 POST、一次 accept、一条 recorded，一个输入、一次尝试，运行成功。另一次快照返回 200 但暂缓流，按钮继承 fieldset 禁用，点击无 POST，收到 sync.ready 后恢复。受控快照 403 后无按钮、无答复。尚缺真实主体撤权、回执与事件流同时丢失的证据。当前保持 verifying。
