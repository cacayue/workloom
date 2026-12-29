# 第三批：从原对话、命令行和 Agent 查询同一次发送

规划基线：milestone/m1.10 @ c401bd08。第二批已合入，本批已获开发授权，UI 候选 608b4044 已于 2026-12-22 获用户签字，准予接入原对话。[总方案](PLAN.md) · [第二批](05-batch-two.md) · [验收矩阵](03-delivery.md) · [本机 Host 接入与 MCP 权限测试重构](07-host-access-and-mcp.md)

## 分工与顺序

[原对话运行详情 F3B](../../work/m1.10-f3b.md) 负责三个入口。[跨线程因果与成果去向 F4A](../../work/m1.10-f4a.md) 负责核权后的成果追踪。两项均依赖已交付的 F3A，可并行准备。

先由 Host 负责人确定连接现有实例的只读调用方式、参数、返回字段和错误映射。CLI 和 MCP 可在契约稳定后并行接入，不等 UI 签字。Desktop 先做双主题同构 Story，人工签字后再接真实入口。最后用同一批业务记录联合验收。

| 入口 | 使用场景 | 要求 |
|---|---|---|
| Desktop | 用户从原消息查看本轮为何慢，随后返回对话 | 展示阶段、等待、首次可见、接续依据与缺口；没有 Run 时也能从原发送定位，不重发 |
| CLI | 开发者按已知标识排障或导出脱敏结果 | 提供可读摘要和结构化 JSON，支持分页、续查与增量；机器输出不混入日志，参数错误、不可访问和 Host 不可用可区分 |
| MCP | Agent 在获准范围内诊断一次失败或等待 | 提供只读工具，声明输入及结构化输出、页长上限、续页与缺口；不返回原始记录，不提供重试或恢复动作 |

## 三个入口共用一套解释

- 复用 Host 的 queryRunDetails。每次指定一种定位键：command、thread、input 或 run，另可传 cursor、limit。返回同一投影的授权子集，保留事件身份、时间来源、等待并集、未知与缺测的区别。禁止直接读库、另算耗时或为查询启动业务恢复。
- 每页按当前调用身份和对象重新核权。CLI 沿用本机 local；MCP 还受工具调用者既有授权范围约束，不能把 Agent 当成本机用户。身份或范围无法证明时拒查；无权和不存在对外不可区分。未建线程的首发拒绝只允许原 local 按原命令查阶段、受控原因和观察时间。
- 游标只用于原查询。分页和增量按稳定身份去重，失效时替换快照并提示缺口。关闭采集、过期或同步流已裁剪时保留可证的业务事实；不用邻近时间推断，不把首段正文当成首 token。
- F4A 将已核权的委派、通知、领取和逐次读取事实供各入口复用。区分唤醒、读取、消费和处置，共享运行只计一次。迟到结果按[原委派](08-collaboration-simplification.md)核验；本批不增加采集、保留、敏感录制或权限。

## 独立验收

1. 实际桌面发送并经历工具及审批等待。用原消息、真实 CLI 命令和实际 MCP 客户端分别查询，同权限同水位下对照 Host 原始读回，核对四种定位、等待并集和首次可见。入口不可用不能以直接调用 Host 代验。
2. 首发拒绝、回执未知后重送、复用命令再成功。核对最小拒绝字段、无虚构 Run、无重复派发；裁剪拒绝点后不能将残留点归到新 Run。检查 CLI 错误输出与 MCP 响应均不泄露正文、凭据或私有路径。
3. 页长 1 中断、重连、重叠续页、重启及过期后重查。比较合并结果与同水位快照。验证 CLI JSON 可解析，MCP 旧游标不能越权，Host 离线时不新建实例。
4. B、C 共同唤醒 D，只读取 B 两次、消费一次。按 F4A 双向核对，C 未读、D 不重复计量。撤销关联对象访问后，新查和旧游标都不得泄露。查询前后核对执行、审批、派发和消费状态不变。

按候选版本分别记录三个入口的实际操作、预期与读回、脱敏证据、独立结论和 UI 签字。测试变更单独核权。

## 开工评审 · df370221

F3A 的查询只在 Host 启动返回值上，不能由命令行另起实例调用。开发 Host 复用已有回环 HTTP、来源守卫与 oRPC，三个入口共用 `runDetailsQuerySchema` 和 `runDetailsPageSchema`。打包 Desktop 经私有 IPC 交握且端口随机，不能把会话交给 CLI；打包版首期仅 Linux deb，按[接入计划](07-host-access-and-mcp.md)验证独立短期只读会话、撤销与跨入口拒绝，暂不做执行器强隔离。常规启动未指定隔离测量目录，须显示 `measurement_disabled`。有测量的联合旅程使用第二批隔离启动方式，不把隔离结果当默认启用。

### 查询与续页

**Linux deb 验收包**：安装后从终端启动独立工作区。两窗口都先设置相同的环境；不要复用已有生产库。首次启动需在新工作区配置执行器。

```sh
unset WORKLOOM_STATE_DIR WORKLOOM_SETTINGS_PATH
export WORKLOOM_HOME="$HOME/.workloom-a2-455"
# 窗口一
/opt/Workloom/workloom --a2-measurements
# 窗口二，替换为实际标识
/opt/Workloom/workloom-run-details thread "$THREAD_ID" --limit 1 --json
/opt/Workloom/workloom-run-details thread "$THREAD_ID" --limit 1 --cursor "$CURSOR" --json
```

A2.2 仅在上述独立目录显式传入 --a2-measurements 时开启既有 Desktop 测点与 Host 限期测量。先完全退出旧进程；普通启动仍关闭，无法回查没有业务回执或测量证据的拒绝。

包内 CLI 使用随包运行时，四种定位和参数同下，不读 PORT。每次命令建立独立的单页会话。关闭窗口可能只隐藏应用；从菜单退出后查询应报 4。状态目录必须归当前用户所有、不是链接且组和其他用户不可写。若异常退出留下 state/run-details，先完全退出该工作区的 Host，确认残留目录归自己且不是链接，再移至私有备份目录并重启。不要复制或分享其中的凭据。

**开发版**：在仓库根目录运行下列命令，按实际标识替换变量。使用运行中开发 Host 的 PORT（默认 3775），不读取业务库。

```sh
node apps/server/scripts/run-details.mts command "$COMMAND_ID"
node apps/server/scripts/run-details.mts thread "$THREAD_ID" --limit 1 --json
node apps/server/scripts/run-details.mts thread "$THREAD_ID" --limit 1 --cursor "$CURSOR" --json
node apps/server/scripts/run-details.mts input "$INPUT_ID"
node apps/server/scripts/run-details.mts run "$RUN_ID"
```

CLI 退出码 2 为参数错误，3 为不可访问，4 为服务不可用。JSON 成功页只写标准输出。HTTP 为 POST /api/run-details/query，MCP 为 agent_query_run_details，两者请求体形如 `{"by":"thread","id":"…","limit":1}`。默认 100，范围 1–500。游标只随原定位续用；有 hasMore 时继续取页，末页 cursor 可取增量。replace 清空旧条目，upsert 按 entries[].key 覆盖，水位 throughSeq 不是协作事实的唯一版本。每页用最新 timings、firstToken、clickToVisible 和 gaps 替换摘要，不跨页累加。cursor_reset 表示需要重建。撤权或不可访问立即清空旧视图。

### 权限和证据

- local 保留 F3A 逐对象核权。MCP 只认已注册且仍有效的执行会话；board、root 限自身，parent 另按现有直接受管关系核权。时间受限的引用不授权整线程。未建线程的拒绝不向 MCP 提供。
- F1B 历史以当时绑定为准。按委派区分通知入队、撤出、领取、读取、消费和审计处置；按执行 Run 去重计时、按 Attempt 去重用量。共享唤醒不授予其他成员访问权。
- 原消息从更多操作进入，排队或拒绝从原发送进入；未签字前只做同构 Story。配置变化不能单独证明模型变化。保留第二批反例：裁剪拒绝后，孤立 admission 结束点只报 transport_unresolved，不归入重送 Run。
