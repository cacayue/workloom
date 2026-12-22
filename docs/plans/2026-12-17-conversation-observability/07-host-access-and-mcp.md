# 第三批重构：连接已有 Host，集中核对 MCP 权限

2026-12-22 · [F3B](../../work/m1.10-f3b.md) · [联合旅程](06-batch-three.md) · [连接边界](../../architecture/01-technology-stack.md#本机客户端接入) · [查询契约](../../architecture/11-observability.md#查询与运行详情)

**目标**：桌面应用正在运行时，开发者能直接查这一次发送。应用退出后，查询明确失败。新增 MCP 工具时，只需在一处独立测试预期中声明哪些角色能看到它，不必同时重写多个业务场景。

## 起点与取舍

候选 39691b43：开发版 CLI 走回环 HTTP，MCP 已按会话逐页核权。打包版的随机端口和私有会话由 Electron 管理。根检查 6/6，已有测试 343/344；唯一首个失败是 MCP 主测试仍期待 15 个工具。后面的清单与指纹断言尚未跑通。[独立读回](../../../artifacts/issue-455/verify-cli/verification.md)属于服务端 8c1da551；[Story 评审](../../../artifacts/issue-455/review.html)属于 608b4044。

- 借用 OpenCode [服务发现](https://github.com/anomalyco/opencode/blob/cf9fcc8b75/packages/client/src/effect/service.ts)的职责划分：只查找，不代启动。其[注册文件](https://github.com/anomalyco/opencode/blob/cf9fcc8b75/packages/cli/src/services/service-registration.ts)包含服务密码；Workloom 不导出 Desktop 会话。
- 借用 Codex [本地套接字](https://github.com/openai/codex/blob/39e7013b3f/codex-rs/app-server-transport/src/transport/unix_socket.rs)的路径保护思路。首选在打包版 Linux 上验证 Unix Socket；不引入常驻守护进程、端口扫描、注册数据库或通用命令转发。其他平台须另证等价的用户隔离，不能暗退到匿名 HTTP。

## 切片与依赖

### A1 · 恢复精确契约（本批阻塞项）

测试负责人先取得修改 [orchestration-mcp-server.test.ts](../../../apps/server/src/mcp/__tests__/orchestration-mcp-server.test.ts) 的明确授权。审查唯一新增工具 agent_query_run_details 在 parent、root、board 的顺序和只读描述，核对静态指令与描述符差量，再同步三份固定指纹及完整清单。保留所有禁止项。先跑原失败用例到末尾，再用独立 /var/tmp 临时目录跑根检查和完整套件。发现其他失败按原路径处理。

### A2 · 让权限预期只有一个维护点（A1 后独立审查）

- 生产定义仍由 orchestration-tools.ts 管理。测试侧拟新增 apps/server/src/mcp/__tests__/tool-profiles.testkit.ts，独立声明三个角色的有序工具名；不得从被测注册表生成预期。固定指纹只由主测试审核，工具定义或静态指令变更仍须复核。
- 在上述主测试及 apps/server/src/runtime/__tests__/ 下的 orchestration-facade.test.ts、delegation-control-plane-sse.test.ts、responsibility-handoff.test.ts 引用同一预期，保留逐项全等比较。按启动时的线程与会话定位挂载，删除按工具数量寻找角色的逻辑。角色越权、撤权、旧游标和工具调用仍从真实入口验证。
- Pi 的 delegation-driver-mount.test.ts 保持完整描述符转发检查，不复制角色清单。新增描述符字段改变驱动契约时仍需单独审核。
- 单独申请上述测试文件的结构调整与新建权限。验收时证明漏挂、多挂、顺序改变、错误角色均会被发现；移除旧副本后再查散落的数量和选择器。若无法保持检测能力，保留 A1，不放宽门禁。A2 不阻塞原有功能验收。

### B1 · 先确认谁可以连接（可与 A 并行）

Host 负责人核对发布包、系统用户与执行器沙箱。**同一系统账号不等于可信用户操作。** 仅靠目录 0700、套接字 0600，无法阻止同账号且能执行 Shell 的 Agent 使用 CLI。既有开发版回环也不能作为身份凭证。

推荐由 Desktop 在用户发起连接时确认目标实例与只读范围，授权仅绑定当前连接，断开或 Host 重启即失效。不得靠客户端自报身份、环境标记或可复制的长期令牌。先验证同账号执行器不能静默取得 local；若操作系统或运行隔离无法提供可靠边界，停在设计评审。是否接受交互确认、支持哪些平台和权限证明方式由用户裁决；涉及新界面另走同构 Story 签字。

### B2 · 接入打包版（B1 获批且隔离验证通过后）

1. Host 在现有生命周期内管理本机端点，按用户与状态目录隔离。验证目录归属、链接、对端及实例版本。关窗隐藏时继续可用；退出只清理本实例的端点。遇到同名活跃端点、残留文件或身份不明时拒绝连接，不抢占或误删。
2. CLI 保留开发版原命令、PORT 和退出码。打包入口只查对应实例；找不到、版本不兼容或连接中断报 4，不回退到 3775。参数错误报 2，拒绝或对象不存在报 3。错误进 stderr，JSON 仅含成功页。
3. 只转发已验证的运行详情请求，复用现有查询、分页、脱敏及错误语义。不给通道挂载通用路由。MCP 仍用原会话，不经 CLI。回退时关闭新增监听与发现入口，保留原 Desktop、开发版 HTTP 和 MCP，业务库无需迁移。

### C · 同一候选联合验收

独立验收人先用安装包和真实 CLI 验证冷启动前、运行中、关窗、退出、重启、双实例、错误用户、同账号 Agent、旧连接及版本不符。确认离线查询不启动进程，连接失败不泄露私有路径。再在 UI 签字并接线后复走[四条旅程](06-batch-three.md#独立验收)，包括丢回执、裁剪孤立点、测量过期与撤权。按同实例、同水位、同权限比较，记录查询前后运行、派发、审批、消费与处置。独立报告回填 F3B/F4A；任何必验项缺证均不据此启动 F4B。
