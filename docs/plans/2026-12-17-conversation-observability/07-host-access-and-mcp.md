# 第三批重构：连接已有 Host，集中核对 MCP 权限

2026-12-22 · [F3B](../../work/m1.10-f3b.md) · [联合旅程](06-batch-three.md) · [连接边界](../../architecture/01-technology-stack.md#本机客户端接入) · [查询契约](../../architecture/11-observability.md#查询与运行详情)

**目标**：桌面应用正在运行时，开发者能直接查这一次发送。应用退出后，查询明确失败。新增 MCP 工具时，只需在一处独立测试预期中声明哪些角色能看到它，不必同时重写多个业务场景。

## 起点与取舍

候选 39691b43：开发版 CLI 走回环 HTTP，MCP 已按会话逐页核权。打包版的随机端口和私有会话由 Electron 管理。根检查 6/6，已有测试 343/344；唯一首个失败是 MCP 主测试仍期待 15 个工具。后面的清单与指纹断言尚未跑通。[独立读回](../../../artifacts/issue-455/verify-cli/verification.md)属于服务端 8c1da551；[Story 评审](../../../artifacts/issue-455/review.html)属于 608b4044。

- 借用 OpenCode [服务发现](https://github.com/anomalyco/opencode/blob/cf9fcc8b75/packages/client/src/effect/service.ts)的职责划分：只查找，不代启动。其[注册文件](https://github.com/anomalyco/opencode/blob/cf9fcc8b75/packages/cli/src/services/service-registration.ts)包含服务密码；Workloom 不导出 Desktop 会话。
- 借用 Codex [本地套接字](https://github.com/openai/codex/blob/39e7013b3f/codex-rs/app-server-transport/src/transport/unix_socket.rs)的路径保护思路。首选在打包版 Linux 上验证 Unix Socket；不引入常驻守护进程、端口扫描、注册数据库或通用命令转发。其他平台须另证等价的用户隔离，不能暗退到匿名 HTTP。

## 切片与依赖

### A1 · 恢复精确契约（42ab07ce 完成）

[主测试](../../../apps/server/src/mcp/__tests__/orchestration-mcp-server.test.ts)已同步三种角色的完整清单和固定指纹。唯一新增工具为 agent_query_run_details，保留禁止项。原失败用例及完整套件通过。

### A2 · 集中角色权限预期（68368105 完成）

- 生产定义仍归 orchestration-tools.ts。测试仅维护 [expectedMcpTools](../../../apps/server/src/runtime/__tests__/host-harness.testkit.ts) 的三份有序预期，独立于生产注册表。主测试保留固定指纹，工具或静态指令变更仍须审核。
- 运行时套件按实际线程定位挂载并比较完整清单。Pi 继续检查描述符转发。复用现有文件和用例，不新增测试。隔离验证中漏挂、多挂、错序、错角色均触发原断言；恢复后根检查 6/6、39 文件 344/344 通过。

### B1 · 明确本机授权来源与短期会话（目标设计）

Linux x86_64 隔离实验中，目录 0700、Unix 流套接字 0600，清空环境的同账号子进程仍可连接；SO_PEERCRED 可识别子进程，但双方 UID/GID 相同。实验只使用自建空端点，不代表取得 Desktop 会话。[执行器进程组](../../../apps/server/src/process/agent-scope.ts)不切换用户，[Codex 完整访问](../../../apps/server/src/providers/codex/_internal/turn-options.ts)允许不经逐次确认执行。不能以用户目录权限证明调用者是人。已安装的 1.6.2 不是本候选。

首期仅 Linux deb。参考 T3 Code 66cc44d75b 的 [CLI 临时会话](https://github.com/pingdotgg/t3code/blob/66cc44d75b/apps/server/src/cli/runningServer.ts#L42-L62)和 [MCP 令牌解析](https://github.com/pingdotgg/t3code/blob/66cc44d75b/apps/server/src/mcp/McpHttpServer.ts#L367-L401)。采用分入口认证，不移植其离线本地操作路径。

1. Host 负责人先核实本机 local 身份的授权来源及签发接口。发现记录只含实例和连接元数据。不能以 UID、端口、客户端声明或 MCP 令牌换取 local；无法验证授权就拒绝并保持打包入口关闭。不得导出 Desktop 凭据或让 CLI 直读业务库。
2. Host 将会话绑定到实例、原 local 主体与运行详情只读范围。最长两分钟，不滑动续期；命令结束主动撤销，异常中断由到期兜底，Host 重启失效。凭据不进命令参数、日志或查询结果。
3. 每次查询及续页重新核对会话和对象。新命令重新取会话，游标只表示进度。MCP 仍按活动 Run、Attempt 和成员关系核权，不得借 CLI 会话提升工具权限。

**信任边界**：完整本机访问进程若可使用相同授权材料，应用层无法区分它和用户。逐连接弹窗不再作为本批步骤；暂停外层沙箱、专用账号、MCP 转接和联网改造，保留驱动原有沙箱与审批策略。

#### 历史实验 · 5bcecf30（不作为当前接入前置）

Ubuntu 26.04.1 x86_64、内核 7.0.0-48、非特权 bwrap 0.11.1。空 HOME、只读 CLI 包、独立命名空间、禁止再建用户命名空间，使用自建空端点。外部正常调用者可连五个端点。Codex 0.179.0 的 command/exec 完整访问与 Pi 1.10.0 的 RPC 完整访问均能写入临时工作区，但 Shell 后代看不到查询与确认路径，连接外层抽象套接字和回环均被拒绝，仅显式挂入的专用套接字可达。这是原生命令实验，未验证真实 Desktop 通道。

- **不兼容**：Codex readOnly、workspaceWrite 执行 id -u 均退出 1，嵌套沙箱创建命名空间报 ENOSPC。禁止退回完整访问。隔离网络也阻断原 MCP 回环和模型联网。
- **未验证**：Antigravity 1.6.1 在空 HOME 未登录，未启动 ACP。按驱动实际支持范围验证拒绝越级和审批模式的 Shell，不能用其他驱动的结果替代。
- **后续复核**：允许嵌套后，Codex 两档受限模式仍被系统拒绝创建命名空间。完整访问模式不能替代两档验证。

### B2 · B1 授权来源核实后接入，独立实测通过后开放

1. Host 在现有生命周期内管理本机端点，按用户与状态目录隔离。验证目录归属、链接、对端及实例版本。关窗隐藏时继续可用；退出只清理本实例的端点。遇到同名活跃端点、残留文件或身份不明时拒绝连接，不抢占或误删。
2. CLI 保留开发版原命令、PORT 和退出码。打包入口只查对应实例；找不到、版本不兼容或连接中断报 4，不回退到 3775。参数错误报 2，拒绝或对象不存在报 3。错误进 stderr，JSON 仅含成功页。
3. 只转发已验证的运行详情请求，复用现有查询、分页、脱敏及错误语义。不给通道挂载通用路由。MCP 仍用原会话，不经 CLI。回退时关闭新增监听与发现入口，保留原 Desktop、开发版 HTTP 和 MCP，业务库无需迁移。

### C · 同一候选联合验收

独立验收人先用安装包和真实 CLI 验证冷启动前、运行中、关窗、退出、重启、双实例、错误用户、旧连接及版本不符。验证正常结束撤销、异常退出两分钟到期、重启失效、同账号无凭据拒绝及撤权后旧游标拒绝。分别记录同账号进程具备和不具备本机授权材料时的结果，不声称已隔离执行器。确认离线查询不启动进程，连接失败不泄露私有路径。再在 UI 签字并接线后复走[四条旅程](06-batch-three.md#独立验收)，包括丢回执、裁剪孤立点、测量过期与撤权。按同实例、同水位、同权限比较，记录查询前后运行、派发、审批、消费与处置。独立报告回填 F3B/F4A；必验项缺证时，对应工作项保留 verifying 并注明复验条件。

### #455 跨入口拒绝 · 2026-12-23 批准的验收口径

安装版验证真实用户和 Agent 的正常查询、对象权限、会话失效及旧游标重查。凭据互拒由[服务端集成测试](../../../apps/server/src/runtime/__tests__/orchestration-facade.test.ts)验证：启动启用本地会话认证的真实 Host，只替换外部 Provider。在同一活动运行上，本地和 MCP 身份各自能查、互换均返回 401、换回后仍能查。拒绝及恢复期间 SQLite 不得有业务写入。两层证据合并核销，不在安装版导出或交换真实凭据。
