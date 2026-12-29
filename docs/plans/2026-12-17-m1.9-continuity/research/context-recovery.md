# 压缩、原话与历史恢复

[调研索引](README.md) · [F1](../01-execution-continuity.md)

## 同一恢复路径，三种适配条件

[统一事件](../../../../packages/provider-core/src/session/events.ts) 尚未完整表达压缩生命周期。下列协议能力需与实际使用版本分别实测，不能根据上下文占用比例认定压缩已经发生。

| 上游快照与位置 | Workloom 现状 | 设计取舍 |
| --- | --- | --- |
| agent-runtimes/codex @ 39e7013b3f，codex-rs/app-server-protocol/src/protocol/common.rs、v2/item.rs 的 contextCompaction | [适配器](../../../../apps/server/src/providers/codex/codex-adapter.ts) 可原地切模型，thread/resume 恢复；[通知](../../../../apps/server/src/providers/codex/_internal/notifications.ts) 与 transcript 未贯通压缩项，tokenUsage 只读部分字段 | 核对 item 开始、完成及旧通知，不推断可等待的前置 Hook |
| agent-runtimes/pi @ e3cbc23cd，packages/coding-agent/src/core/agent-session.ts 与 extensions/types.ts 的 session_before_compact | [会话](../../../../apps/server/src/providers/pi/session.ts) 验 JSONL 身份及 cwd，重连后设模型、档位并读回；[回合](../../../../apps/server/src/providers/pi/turn.ts) 未贯通压缩开始和结束 | 只有确认可等待才做限时轻量检查点；失败、取消分记，不新启摘要回合 |
| protocols-tools/agent-client-protocol @ 927e3186，agent-client-protocol-schema/src/v2/client.rs；T3 AcpSessionRuntime.ts:1900 | Antigravity [运行时](../../../../apps/server/src/providers/antigravity/runtime.ts) 每次重连并校验绑定；[ACP 握手](../../../../apps/server/src/providers/acp/session.ts) 发送空能力，[回合](../../../../apps/server/src/providers/acp/turn.ts) 未消费压缩更新 | 核对 session.compaction 协商、更新及摘要分片；协议认得事件不代表实际构建会发 |

无通知、断线或失败统一从持久记录重建。能力、实际事件、上下文用量分开显示；用量最多提示提前整理。

## 如何保留讨论的演变

以下路径从 agent-runtimes 起算。

- opencode @ cf9fcc8b75，packages/core/src/session/compaction.ts:232、428、1061。以 keepID 保留近期原文；预计算摘要要检查边界、尾部预算及原生压缩模式，不再匹配则丢弃。借用覆盖位置与新历史优先，不复制后台模型调用。
- hermes-agent @ fe1a9214，agent/context_compressor.py:293、883、3391。lean 模式补锚点、真实用户原话及恢复指引；从新到旧排除合成消息，按预算裁剪和脱敏。历史摘要只作背景。旧“开发 A”不能压过后来的“先别开发”；成员报告更新也不是用户授权。
- deepagents @ 39d2372，libs/deepagents/deepagents/middleware/summarization.py:863、1706。先保存历史和媒体，再摘要。正文未保存和媒体部分丢失分别告警。借用可回查指针与缺口分类，不复制整库 Markdown。图片不可恢复不能凭摘要猜测内容。

## 无底稿和切回旧模型

[按轮读取](../../../../apps/server/src/runtime/thread-segment.ts) 的 rounds 定位输入及插话，input 按 Attempt 展开。区分无法识别轮次、历史不可用、轮次缺失、部分历史。当前 [MCP 处理器](../../../../apps/server/src/mcp/orchestration-handlers.ts) 的 agent_read_thread 受父协作范围限制；普通主线程与托管成员不能假定拥有该工具。优先评估限定当前线程的只读补查，不授予完整编排权。

目标从运行位置、任务进度进一步覆盖决定依据和讨论演变。按各线程位置查新输入，优先保留更正、否决理由、待答问题、证据定位；预算不足先裁旧细节，保留缺口。底稿已核对位置不等于目标原生会话已同步位置。切回 A 必须补 B 期间的变化。

## 增量算法如何适配单 Host

[LangGraph 的中断恢复](https://docs.langchain.com/oss/python/langgraph/interrupts)可能从节点开头重跑。Workloom 借用检查点定位与幂等核查，恢复的是工作理解，不自动重放命令。Board 只是有来源的语义依据；原生会话能否复用、外部操作是否已经完成，各查自身证据。

逐线程位置映射足以定位本地遗漏，不引入跨节点向量时钟。只在同一来源内计算变化；缺段与投递结果未知时保留缺口。还要核对旧输入后来发生的送达或撤回，不能只筛新增的序号。参考 [Kubernetes List / Watch](https://kubernetes.io/docs/reference/using-api/api-concepts/) 的版本失效后重读思路：游标不可用时重新读取可见索引，先合并再推进；不为每个 Agent 常驻监听。

[材料选择](../01-execution-continuity.md)由当前执行者掌握。前文提及的目标、更正、证据是恢复质量的判断依据，不是 Host 的语义提取模板。新执行者缺少入口才补启动信息或授权内查询能力。
