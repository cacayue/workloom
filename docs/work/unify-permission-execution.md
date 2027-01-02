---
milestone: M1.11
feature: foundation
status: verifying
ref: https://github.com/cacayue/workloom/issues/919
---

# 清理任务级降权与 Antigravity 工具类别限制，统一运行权限语义

Track B · 承接[统一权限方案](../plans/2027-01-01-permissions/PLAN.md)，取代[普通评审自动降权策略](delegation-review-mode.md)（保留显式强制只读约束）。

## 目标与范围

1. **分离任务职责与运行权限**（`apps/server/src/shared/orchestration-instructions.ts`）：分析、评审、调研委派只在提示中约定“仅分析、不修改文件、返回发现与建议”，默认省略 `runtimeMode` 沿用 Host 统一权限继承规则。仅当用户或流程明确要求强制只读时，检查目标能力并显式传 `runtimeMode: 'read-only'`；目标不支持或能力未知时停止并说明原因，不假称继承或逐次审批为只读，也不放宽权限重试。
2. **保留 Antigravity 历史前缀剥离兼容**：在 `STATIC_ORCHESTRATION_PREFIXES` 中按长度降序保留旧版 #878 父指令全文与既有前缀，避免旧 Antigravity 原生历史回读时正文泄漏系统指令。
3. **对齐 Antigravity 完全访问执行语义**（`apps/server/src/providers/antigravity/permission.ts`）：移除 `ordinaryToolKinds` 白名单与 `unknown_tool_kind` 分支，使 `full-access` 下所有普通工具（含 `update_steps`、`manage_task` 等 `other` / `null` 类型及未来新增工具）与已验证挂载的 Workloom MCP 工具均自动选择唯一的 `allow_once`。完整保留 `parent_ceiling`、`mode_switch`、`native_warning`、`unsupported_subject`、`invalid_question`、`restricted_mode`、`unverified_mcp_identity`、`runtime_requires_approval`（非 `full-access`）与 `ambiguous_options` 保护。
4. **保持 Host 唯一权限解析中心不变**：沿用 `policy-resolver.ts`、`permission-policy.ts`、`member-follow-up-policy.ts` 与 `runtime-mode-limits.ts` 的统一继承与上限裁决。
5. **同步直接冲突文档**：更新 `apps/server/src/providers/DOCUMENTATION.md`、`docs/plans/2027-01-01-permissions/PLAN.md`、`docs/plans/README.md` 及 `docs/work/delegation-review-mode.md` 替代说明，不改写历史验收记录。

## 开发前四项检查

1. **归属**：父会话协作指令唯一入口为 `apps/server/src/shared/orchestration-instructions.ts`（经 `mcp-session-registry.ts` 注入 Codex / Pi / Antigravity，并经 `STATIC_ORCHESTRATION_PREFIXES` 供 `antigravity/runtime.ts` 回读剥离）；Antigravity 权限裁决唯一入口为 `apps/server/src/providers/antigravity/permission.ts`（`permissionDisposition`，经 `acp/turn.ts` 回调）。两文件均小于 100 行，无过载文件或高复杂度函数。
2. **实现选择**：直接简化既有实现，删除两处多余限制，不新增权限档位、免审批开关、驱动特例或额外抽象。
3. **多阶段状态**：不引入新状态机，沿用既有 `RuntimeMode` 与 Host 统一解析。
4. **旧入口退役**：`ordinaryToolKinds` 与 `unknown_tool_kind` 同切片直接删除；#878 自动降权指令从现行 `instructions` 移除，旧文本仅作为 `STATIC_ORCHESTRATION_PREFIXES` 只读剥离项保留（原因：已落盘的 Antigravity 原生历史含该前缀；观察指标：旧原生转写回读不出现英文指令泄漏；退出条件：后续原生历史格式迁移或统一清理旧前缀时由运行时负责人一并撤旧）。

## 非目标（Non-Goals）

- 不新增权限档位、免审批开关或仅面向 Gemini 的特殊配置。
- 不恢复 `isProgressUpdate` 标题匹配或路径白名单启发式补丁。
- 不修改 Desktop UI、SQLite 迁移、历史成员续发上限（`memberFollowUpCeiling`）或 `canEnforceReadOnly` 能力声明。
- 不在未获 4B 写测授权时增删改自动化测试文件（运行全部已有套件并配合独立协议边界复核）。

## 验收标准

- [ ] AC01 新建与恢复父会话挂载的协作指令明确分离任务职责与运行权限：分析/评审/调研任务省略 `runtimeMode` 沿用统一继承规则，仅明确要求强制只读时才校验能力并显式传 `read-only`；不支持或能力未知时停止说明原因，不假称只读、不放宽重试。
- [ ] AC02 `STATIC_ORCHESTRATION_PREFIXES` 按长度降序覆盖现行指令、#878 旧指令、更早无评审段指令、`rootInstructions` 与 `boardInstructions`；Antigravity 本地历史回读剥离全部历史前缀后均还原纯净用户原话。
- [ ] AC03 Antigravity `permissionDisposition` 在 `full-access` 下对 `kind` 为 `"other"` / `null` / `"read"` / `"execute"` 等普通工具（含 `update_steps`、`manage_task`）及已验证挂载 Workloom MCP 工具均返回 `allow`（`full_access`）；同时保留 `parent_ceiling`、`mode_switch`、`native_warning`、`unsupported_subject`、`invalid_question`、`restricted_mode`、`unverified_mcp_identity`、`runtime_requires_approval`（非 `full-access`）与 `ambiguous_options` 原有行为。
- [ ] AC04 Host 统一权限解析保持一致：父级 `full-access` + 跟随父级预设委派 Antigravity 生效 `full-access`；显式 `read-only` 仍拒绝 Antigravity（`scope_not_enforceable`）；父级只读、固定预设与历史成员续发上限不放宽。
- [ ] AC05 直接冲突文档（`apps/server/src/providers/DOCUMENTATION.md`、`docs/plans/2027-01-01-permissions/PLAN.md`、`docs/plans/README.md`、`docs/work/delegation-review-mode.md`）同步完成，历史证据未篡改。
- [ ] AC06 独立 Verifier 完成差量审查、`pnpm run verify` 全量门禁、既有测试套件与边界行为核验并归档证据。

## 执行步骤（Tasks）

- [x] 同步工作项至 GitHub Issue（#919）并绑定正式切片分支（`refactor/issue-919-unify-permission-execution`）。
- [x] 由后端开发专家（`d1`，`codex/gpt-6.2-sol`）完成 `orchestration-instructions.ts`、`antigravity/permission.ts` 与 `apps/server/src/providers/DOCUMENTATION.md` 清理开发及基础检查。
- [ ] 由独立验收专家独立复核源码差量、运行全量门禁与真实 Antigravity 驱动边界核验，归档验收证据（首轮 `d2` 触发 `usageLimitExceeded` 阻塞，待恢复额度后复验）。
- [x] 提交推送、创建 PR 并按门禁要求合并回 `milestone/m1.11`（保留 `verifying` 与 `Refs #919`）。

## 验收证据

### 开发自验与门禁（2027-01-02 · 基线 `524fd46fb`）

- **实施交付（`d1` · Workloom 后端开发专家）**：完成 `apps/server/src/shared/orchestration-instructions.ts`、`apps/server/src/providers/antigravity/permission.ts` 与 `apps/server/src/providers/DOCUMENTATION.md` 清理；复核 `policy-resolver.ts`、`permission-policy.ts`、`member-follow-up-policy.ts` 与 `runtime-mode-limits.ts` 无残留任务级降权或历史续发提权缺口。未新增/修改测试文件（未申请 4B 写测授权）。
- **全量门禁（`pnpm run verify`）**：通过（6 项工程检查全部通过；43 个测试文件 / 434 项既有测试全绿，0 失败）。
- **直接边界核验（隔离 Node 回放）**：
  - `STATIC_ORCHESTRATION_PREFIXES` 含 5 项且按长度降序排列（含现行指令与逐字保留的 `parentInstructionsFrom878` 等旧前缀）；父挂载指令不再包含按任务类型自动降权为 `approval-required` 的规则。
  - `permissionDisposition` 在 `full-access` 下对 `other`、`null`、`undefined`、`read`、`execute`、`edit`、`delete`、`move`、`search`、`think`、`fetch`、`custom_future` 等普通工具（含 `Run update_steps`）及已验证挂载 Workloom MCP 工具均返回 `allow`（`full_access`）；`parent_ceiling`、`mode_switch`、`native_warning`、`unsupported_subject`、`invalid_question`、`restricted_mode`、`unverified_mcp_identity`、`runtime_requires_approval`、`ambiguous_options` 九类保护均按原语义触发。
  - `resolveDelegationPolicy` 对 Antigravity 能力快照在父级 `full-access` 下继承生效 `full-access`，显式请求 `read-only` 仍抛出 `DelegationScopeError`。

### 独立验收与未覆盖盲区

- **阻塞（BLOCKED）**：独立验收及复验专家（`d2`，`codex/gpt-6.1-terra`，`read-only`）因 `usageLimitExceeded` 失败，未产出独立验收报告；按协作规范未静默替换模型或预设。
- **待补验（UNVERIFIED）**：真实 Antigravity CLI/桌面端普通评审免审、显式强制只读拒绝与历史 Antigravity 会话转写回读尚无实机证据；本工作项保持 `verifying`，PR 使用 `Refs #919`，待独立验收补齐证据后结项。
