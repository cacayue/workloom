---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/837
---

# 跨驱动完全访问：授权与执行一致

宿主树 wl/20261231-05a6bb，基线 9d59b55aa。承接[委派权限](delegation-permission-policy.md)与[命令审批](provider-command-contract.md)，不改历史验收。只处理权限路径，不新增通用规则引擎。

## 验收标准

- [ ] 从桌面明确选择完全访问并派工，实际完成普通任务；工具改名不要求新补丁。用户问题仍由人回答。
- [ ] 重启恢复、成员追问、切回逐次审批和拒绝后核实实际成果与无越权写入。旧预设、旧会话不能自动扩权。
- [ ] Pi 核对只读和工具恢复，Codex 区分应用授权拒绝与成功。

## 执行步骤（Tasks）

- [x] 核实 T3 66cc44d75b9 最终驱动映射与 agy 1.6.5 能力。
- [x] 采用 T3 实际执行方式：ACP 保持 default，按当前授权裁决。新授权下普通工具不再逐个匹配名称、参数、路径或挂载。MCP 服务端继续校验资源范围，原生安全告警、用户提问和模式切换保持独立处理。
- [x] 从真实桌面入口验证主线程新授权、重启续发与切回逐次审批。
- [ ] 独立复验成员和旧预设。

## 验收证据

manage_task 曾等待约 27 分钟。agy acp 新会话列出 default、accept-edits、auto、plan，设置 yolo 返回 -32602。T3 AntigravityDriver.ts 的 setMode 经过 antigravitySessionMode 转回 default。进程级跳过审批不等价于会话模式。

- 2026-12-31，独立临时目录、无模型任务：session/set_config_option 和 session/set_mode 均拒绝 yolo（-32602）。带进程级免审参数创建的空会话仍报告 default，不能把它当作会话级 yolo 的读回证据。T3 参考：apps/server/src/provider/Drivers/AntigravityDriver.ts:414 → acp/AntigravityAcpSupport.ts:173。
- Pi 1.12.0：实际 RPC 加载本仓 policy，read-only 与 full-access 均返回对应策略通知和 get_state 成功。尚未验证跨重启的实际工具集。
- Codex CLI 0.180.0 导出协议包含 mcpServer/elicitation/request，turnId 可空，Workloom 的生成清单未纳入它。不能把未知请求映射到任意当前轮。尚无真实浏览器授权旅程证据，不直接替换 never。
- 现有 delegation-driver-mount、codex-adapter-contract 两套共 21 项通过。仅为原基线，不代替候选验收。

## 候选与复验入口

2026-12-31，选择 T3 客户端裁决，取代原生 yolo 假设。选择输入区的完全访问（即使已经勾选）写入 fullAccessPolicy=turn。旧数据缺少标记，不能仅凭 full-access 升级。降权清除标记，恢复按已存授权，合并取较窄范围。新授权可由直接派工继承，预设派工不自动继承；成员重新选择须符合父级授权。保留旧路径直到旧授权不再依赖它。

- 首轮仅实际执行 printf WL_PERM_731，返回预期文本；manage_task 不能记录清单，未覆盖原故障。
- 隔离 Host 重启后从原线程追问 Gemini Neon，调用 manage_task list。请求与保存的上下文均有 turn，Host 记录 turn_full_access，9 秒完成，返回 0，无人工审批。切到需要时询问，重复同一动作，出现 Run manage_task；拒绝后原生回合结束，工具未成功。
- ACP 请求回放：改名后普通调用通过；旧记录、逐次审批和原生告警要求决定；父级上限拒绝；单选仍是用户问题。回放不代替真实成员旅程。
- 首次完整检查发现可空旧策略类型不匹配，修复后 pnpm run verify 六项检查及 43 个文件、434 项测试通过。

下一步由独立验收者从桌面验证父子授权、旧预设及排队恢复。Pi 跨重启工具集、Codex 浏览器授权仍待真实场景核验。

## A 方案：预设授权继承（待独验）

新建预设默认继承父级本轮普通工具免审授权。关闭继承不等于只读；现有工作区、目标能力和父级上限仍生效。历史预设迁移为关闭，编辑其他字段不改变授权，复制沿用来源选择。明确勾选并保存仅影响之后的新派工，不回写既有成员或排队任务。

从桌面将同一任务分别交给直接成员、新预设和升级前预设，核对成员本轮授权、审批与真实结果。切换继承后重新派工，再对旧成员追问并重启，确认历史任务未被扩权。保留原生告警与拒绝后的文件读回。主线程通过不能替代成员验证。
