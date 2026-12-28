---
milestone: M1.10
feature: foundation
status: done
ref: https://github.com/cacayue/workloom/issues/686
---

# Host 按签发角色统一 MCP 与 Pi 工具定义 · 本地编号 2026122807

[P1.1](../plans/2026-12-27-architecture/contracts.md) · [C32、C39、C42](../plans/2026-12-27-architecture/acceptance.md)，基线 34ce9c2f。仅改 Host 装配，不改公开挂载类型或存储。

## 验收标准

- [x] 三种角色的发现、挂载、说明、顺序与参数一致；隔离 root 专属工具不漏挂、不扩权。
- [x] 直调、撤权续页、成员问答和旧读者保持原授权与结果。

## 执行步骤（Tasks）

- [x] 对照原路径，按签发身份装配 Pi，复核真实 Host 后送独立验真。

## 验收证据

2026-12-28，实施自验。基线 34ce9c2f 加本切片。取证目录：本机 `~/.local/share/agent/artifacts/MyAgent/p11-686/`。

- 注册表的角色配置同时生成名称、指纹和有序定义。MCP 发现和 Pi 扩展读取该配置；分派先排除其他角色专属名称，再查活动会话及对象权限。旧调用中的未知名称仍按角色报错。签发、绑定、续接和前缀沿用原路径。
- 真实 Host、新临时库与受控驱动（production-before/after.log）：原 Pi 将 root、board 的线程读取提前到首位；改后 parent 14、root 4、board 4 项的名称、顺序、说明和参数均与 MCP 一致。逐名用无效参数直调，三种角色的返回码与基线一致。隔离注入仅 root 定义（baseline.log、after.log），Pi 从漏挂变为 5 项，另两种角色直调拒绝；样例不含业务处理器。独立 HOME 下真实 Pi RPC 三角色握手成功（pi.log）。
- C32：本机、成员及获准 parent 读成员首项，root 越界拒绝；撤销调用方对象访问后直查与原游标均 not_found，本机仍 200。结束后有效查询和看板读取均拒绝（valid.log）。C39：受理返回任务标识，排队与独立工作树见既有 orchestration-facade 检查。C42：普通问题 resolved，审批与秘密均 caller_not_authorized（requests.log）。
- 首次取证因两个写入者共用目录等待超时（before.log），改用只读 root。首次全检工作项 Feature 未注册（check.log），按 #672 更正为 foundation。根全检 6 项、私有非 Git TMPDIR 既有测试 43 文件 436 项通过，包含旧驱动挂载、续接及历史前缀（check2.log、test.log）。

独立验真通过（6fe03c69）。三角色 MCP 与 Pi 的名称、顺序、说明和参数一致，root 专属定义未扩权。撤权后直查与旧游标均被拒绝，会话结束后不能调用。普通问答成功，审批与秘密代答被拒绝。真实 Host 中重复受理返回同一标识；两个排队写任务均有 boundRunId，父回合结束前驱动启动数为 0，之后依次启动。独立工作树绑定复用同版既有检查。证据：本机 `~/.local/share/agent/artifacts/MyAgent/verify-686-6fe03c69/`。
