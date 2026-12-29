# ADR 0007：分离知识可见性与业务效力，采用原生会话历史

> 会话正文归属以 [ADR 0036](0036-conversation-records.md) 为准。以下保留历史决定。

> 2026-12-19：[ADR 0033](0033-project-memory-and-dream.md) 修订项目经验与正式知识的存放边界。以下保留原决定。

状态：已接受的目标架构，尚未实现。决定来源：[Issue #26](https://github.com/cacayue/workloom/issues/26)，承接 [#23](https://github.com/cacayue/workloom/issues/23)；用户确认接受本次契约修订。

本决定修订（amends）[ADR 0003](0003-agent-knowledge-without-approval.md) 的无审批维护边界，并细化（amends）[ADR 0002](0002-optional-flow-and-document-source.md) 的 D3 中恢复的数据来源。Host 对运行身份、权限裁决和恢复协调的所有权不变。

- **知识**：保存后立即可读并触发索引刷新。能写、结论是否成立、结论适用何处分别判断。已获授权且结论明确时直接维护，未决业务取舍由人决定；不设文件保存审批，删除仍需一次明确确认。
- **对话恢复**：Provider 原生记录是对话内容事实源。Host 持久化 Thread/Run 绑定、执行协调记录和会话轻引用，不镜像聊天主库。可选显示缓存仅供展示；原生历史不可读时标明缺口，不因页面重开启动新 Run。
- **规则 Diff**：保留变更证据与 Git 回滚入口，不自建未提交片段的逆向补丁引擎。只能在范围可确认且不会覆盖无关修改时执行回滚。

**取舍与重议**：不采用保存后自动赋予业务效力，也不新增文档批准队列。保留原生会话主库避免双写，但追溯覆盖取决于执行器；若真实试点证明关键记录无法稳定重读，再评估适配或归档范围，不以缓存冒充完整历史。

现行约定见[知识专题](../architecture/07-knowledge-memory.md)和[运行恢复](../architecture/02-runtime-and-providers.md#执行与恢复契约)。SQLite 物理双库边界经 [ADR 0008](0008-host-dual-sqlite-and-layer-boundaries.md) 细化，轻量时间线元数据投影经 [ADR 0011](0011-conversation-timeline-hot-switch-and-attachments.md) 增补，知识纠偏标记与内容哈希验证凭据经 [ADR 0019](0019-knowledge-flags-hash-verifications-and-host-mcp.md) 增补。
