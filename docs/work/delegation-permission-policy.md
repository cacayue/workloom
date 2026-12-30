---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/781
---

# 跨驱动委派按有效权限执行

Track B；blockedBy: None。宿主分配树 `wl/20261229-149838`，基线 `056281da`。仅 Host / Provider 及直接文档；桌面决定回执生命周期另单。

## 验收标准

- [ ] 从 Codex 完全访问轮次按前端预设派给支持 ACP default 的 agy 1.6.5，读回委派实际策略仍为完全访问；普通读取、进度更新和可确认在 checkout 内的编辑不出现人工审批。
- [ ] 显式逐次审批仍需确认有副作用的操作；危险或边界不明的请求逐个确认，拒绝不执行；原生提问按原选项作答，不作权限批准。明确未送达时保留待办，送达未知时不自动重发；独立请求各用自己的 ID，断线重读只还原该轮仍待决的请求。
- [ ] 父级实际权限、授权上限与只读工作区优先。交互模式单独解析：显式选择优先，省略时继承，目标须支持；实际计划轮仍按驱动的计划策略执行。完全访问、显式权限不可静默降档；隐式 Auto 仍可按 ADR 0028 收窄，预检与派工读回选定档位。不支持时返回现有诊断；恢复与原线程追问沿用已固定档位。旧托管线程保持其已固定模式，不把升级前的逐次审批改成完全访问。

## 执行步骤（Tasks）

- [x] 绑定本地工作项，核对新版/旧版 agy 降档、Host 生效策略及 T3 参考。
- [x] Host 在目标解析阶段按有效授权精确匹配驱动能力；派发及续问复用固定策略，并核对父轮边界。
- [x] agy 沿用经确认的原生 default 会话及现有 ACP 决定通道，按当轮策略及操作裁决；同批删除版本白名单与跳过权限启动参数。
- [x] 运行已有根检查与测试，保留首败并复验诊断。
- [ ] 从原入口对照新建、恢复、追问、拒绝和待办身份；需另行授权真实驱动。

采用 T3 `66cc44d75b9` 的 `AntigravityAcpSupport` / `provider-acp/clientPolicy` 所用的 default 模式和客户端裁决。Workloom 只采用其按请求判定的方法，不移植 T3 的 Auto 档、沙箱、客户端终端或通用 MCP 豁免。继续扩白名单会在下次升级复发；CLI 跳过审批无法把需确认的操作留给用户。已确认范围内的普通许可请求可自动响应，未分类操作不从标题推断安全。

## 验收证据

- 原始失败由 #743 派工暴露：Codex 完全访问 → 前端预设 agy 1.6.5 实际采用逐次审批，24 个不同批准 ID，其中 `update_steps` 五次。历史回执常驻另单处理。
- 源码首败链：agy 仅在握手版本为 `1.6.2` 且探测到启动开关时公告完全访问；未显式指定权限时 Host 选上限以下最高可用档，导致完全访问不受支持时仍以逐次审批受理。
- `pnpm pm:status` 成功；本地扫描未发现同名工作项。`pnpm flow` 因主工作树停在 `main` 未能推断里程碑；CLI `--base` 不受支持。以导出的 flow 读取入口锚定宿主 HEAD，确认初始差量为空且宿主分支不符合提交命名，本次仅在原树交付本地差量。
- 能力核对：Codex 原生支持五档及计划；Pi 支持只读、逐次审批、完全访问，不支持计划；agy 仅在 ACP 默认会话兼容时提供逐次审批、完全访问，不提供强制只读或计划。新启动、`session/resume` 和追问共用同一会话检查与按轮裁决；既有绑定、已受理的权限档位及重启规则保持原义。
- `pnpm pm:check --scan` 通过，PM 扫描读回绑定 `wl/20261229-149838`。`pnpm run check` 六项通过。首次 `pnpm test` 432/436：三处旧断言要求在目标不支持继承的 Auto 时改用逐次审批；另有一处 MCP 诊断中的 `item=plan` 被改为权限档，已恢复原诊断字段。
- 旧断言位于 `apps/server/src/runtime/__tests__/delegation-readonly.test.ts`。首版误将完全访问的精确匹配扩大到隐式 Auto，下方记录复核修正。
- MCP 同文件复验 4/4 通过；末次 Host 构建通过。根测试首败、MCP 复验及构建日志在本工作树 `.local/artifacts/delegation-permission-policy/`。
- A2 实机仍待验：用原预设复现 Codex → agy 1.6.5，读回实际权限和进度批准数；在同一子线程恢复、追问，对照显式收窄、拒绝、未送达及断线重读。不把源码路径或当前检查当作真实驱动通过。

### 复核修正

- 恢复 ADR 0028 的隐式 Auto 收窄；只对完全访问及显式档位要求目标兑现原档。预检读回 `resolvedPolicy.runtimeMode`，派工回执以实际固定的 `runtimeMode` 对照 `adoption.requestedRuntimeMode`，排队阶段不冒报原生采用；确认后才填 `adoption.actualRuntimeMode`。
- 上一候选曾将父轮 `plan` 当作子轮硬上限；复核按 ADR 0028 第 9 行及既有测试第 64 行撤回该禁令，见下方定稿。
- 编排工具自动批准须有 ACP 结构化 `ServerName`、`ToolName`，并与当前挂载和工具标题一致；删去只凭 `Run mcp_…` 标题放行的分支。#743 的脱敏摘要只确认 24 个批准 ID、其中五次 `update_steps`；未提供该工具的 `rawInput.steps` 或编排工具的 `rawInput.ServerName/ToolName`，两项真实输入均无法确认与实现匹配。T3 参考形态不是 #743 的实机证据。
- 本地裁决读回：隐式 Auto → 逐次审批；显式 Auto 与不受支持的完全访问 → `scope_not_enforceable`。ACP 裁决样本中，结构化匹配的挂载工具及进度更新放行；仅标题、不同服务器、伪装成进度的命令和带原生告警的请求须确认。样本不接原生进程。
- 复核候选 `pnpm pm:check --scan` 与 `pnpm run check` 六项通过。既有测试全跑 434/436；三个原失败中两个已恢复，剩余一个准确落在 `delegation-readonly.test.ts:64` 的旧计划覆盖断言。另有独立的 P15 缓存用例首次 5017 ms，超过 5000 ms。日志见 `review-check.log` 与 `review-test.log`。
- P15 所在文件单独复验 4/4 通过，保留原 5000 ms 时限。该候选的全量首轮为 434/436；可复现失败落在计划父轮显式 `default` 的断言。

### 交互选择定稿

- 委派按显式交互模式解析；未指定时继承父轮。目标支持 `default` 时，父轮使用 `plan` 不禁止子轮显式选择 `default`。撤去为该禁令增加的目标解析、受理、追问和派发字段；父轮实际运行权限、`maxRuntimeMode`、槽位只读与驱动能力仍分别核验。
- 实际 Codex 计划轮仍在 `turn/start` 明确传原生 `collaborationMode: plan`，沙箱和审批策略另行传递；同线程恢复及委派结果回送的原有计划保留逻辑继续生效。agy 仍拒绝其不支持的计划执行。上述执行约束不等同于父级交互模式必须传给子级。
- 本地读回：父轮 Plan 省略交互时继承 Plan，显式 `default` 时采用 default；目标不支持 Plan 或请求越过只读上限时仍为 `scope_not_enforceable`。
- 定稿候选的 `pnpm pm:check --scan`、`pnpm run check` 六项及 `pnpm test --maxWorkers=2`（43 文件、436/436）通过。原先失败的 `delegation-readonly.test.ts:64` 和 P15 均通过。日志见本任务目录的 `interaction-check.log` 和 `interaction-test.log`。A2 原预设实机仍待验。
