# #455 / #456 · 66e0d5ca 独立验收：未通过联合门槛

2026-12-22 15:02–15:07 上海，Linux amd64，Node 24.21.0，Chrome 1280×720。依据 06 第三批、07 C、F3B。候选工作树仅线程说明有差量。根 check、344 测试由主线报告，未独立重跑。

## BLOCKED · 安装态

私有目录 dpkg-deb -x，空 HOME、WORKLOOM_HOME 和 XDG 配置。解包后清除继承的 ELECTRON_RUN_AS_NODE 再启动 opt/Workloom/workloom，Chromium 在 setuid_sandbox_host.cc:166 要求 chrome-sandbox 属 root 且模式 4755，窗口未出现。需安装验收负责人在获准的隔离安装机上复走冷启动、关窗、退出和重启。未证明仅 /opt 可运行。

## 包内 Host 和 workloom-run-details

- 私有 IPC fork 包内 bin/main.js --desktop-host，以解包 Electron 的 Node 模式运行。健康 200，响应头、握手与发现记录一致：a14431b1，build 05f9934a-94c3-47ba-8c2b-dfd945dbe657。库 18 条迁移。第二 Host 返回 HOST_BUSY。开发实页接此 Host 无就绪模型。
- 冷启动前及正常停机后 CLI 4；参数 501 为 2，未知对象、移走本次临时授权材料为 3，发现记录构建不符为 4。认证成功后不发查询，真实连接 120002 ms 关闭。副本 state 为 0775 时 CLI 禁用；收紧该临时目录至 0700 后可用。
- 对下述开发实例的隔离 SQLite 在线备份启动包内 Host a01cc75b，恢复后水位 11，command/thread/input/run 各 14/16/14/14 项。run --limit 1 --json 逐次启动 CLI 续页合并等于完整快照；只读连接 data_version 2→2。重启至 60f3828d，旧授权材料退出 3；新授权带旧游标得到 replace、cursor_reset、measurement_disabled、expired_or_missing 和 14 项。此为恢复路径，不能与水位 9 混算。

## 开发实页、开发 CLI、真实 MCP · 同一次发送

Chrome 经 Vite 接开发 Host 4ddb7e56，18 条迁移。复用已有 makeDelegationProvider 作为受控执行器，独立测量目录，Host 授权回调模拟撤权。选择只读，实际输入发送，经[状态旁运行详情](detail.png)打开[执行时间轴](timeline.png)。线程 b998ca80，命令 cb4eb135，输入 63852d31，运行 72627609，尝试 9c69ff2d。界面另有技能、命令和引用核对失败提示。

- PORT 指向该实例，node apps/server/scripts/run-details.mts 与活动挂载会话 tools/call agent_query_run_details 水位均为 9，四键各 37/39/37/37 项。run 页长 1 两端合并均等于完整 MCP 条目，重复续页 MCP 仅 cursor 不同；CLI 整页不是字节相同。两次只读观察 data_version 均 2→2。点击至首次可见为空，等待合计缺测。
- 撤权后 MCP 新查及旧游标 not_found，CLI 旧游标退出 3，点击重新查询后[弹窗清空](denied.png)，原会话仍在背景。恢复授权后受控终态无回答正文，未触发回答更多菜单。
- 实页另发一次，浏览器转发 launch 后截断成功响应。Host 200 运行 523814a6，实页自动恢复至相同运行，库中一条回执、一次尝试。未触发手动重送。
- **反例：拒绝即时读回不稳定。** 开发 Host POST /api/threads/launch，随机 UUID 命令和线程、codex/test、只读、未注册项目，409 WorktreeUnavailable。立即 POST /api/run-details/query 按 command 查为 404，原请求 500 ms 后 200，仅 stage、reason、observed_at_ms。改有效项目复用命令再原样重发，两次 200 同一 Run 2872de10。由 Host 负责人核对测量可见时序和实页立即打开行为。包内无模型时另一次 409 ModelUnavailable 后 CLI 查原命令为 3，未证同因。

## 未验

未取得安装版同实例三入口、错误系统用户、跨入口互拒、异常进程退出、原回答菜单、真实工具审批等待、拒绝裁剪孤立点、测量自然过期及 B/C 共享唤醒 D 两读一消的本版证据。观察期无库写入不能代替协作处置逐项核对。需具备审批与协作事件的隔离执行环境后复验，不能据此启动 F4B。
