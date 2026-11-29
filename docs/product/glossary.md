# Workloom 产品术语表

这里统一产品文档、界面和代码中的共享术语。功能实现进度见对应 Issue；Run 与 Attempt 的正式契约与执行语义分别由共享契约与运行架构正文维护。

| 标准术语 | 定义 | 详细规则 |
| --- | --- | --- |
| 项目（Project） | 用户在 Workloom 登记的工作范围，可以关联多个工作树槽位。 | [项目选择与执行绑定](../architecture/02-runtime-and-providers.md#项目选择与执行绑定) |
| 工作树槽位（WorktreeSlot） | 项目下登记的一个可供线程绑定的检出目录。 | [项目选择与执行绑定](../architecture/02-runtime-and-providers.md#项目选择与执行绑定) |
| 线程（Thread） | 可持续进行的一段对话，可以包含多次执行，同一时间最多绑定一个工作树槽位。 | [领域对象与身份](../architecture/02-runtime-and-providers.md#领域对象与身份) |
| 执行（Run） | Host 在某个线程中受理的一次执行意图。 | [Run 契约](../../packages/contracts/src/runtime/run.ts) · [发送、原生回合与待核对](../architecture/02-runtime-and-providers.md#发送原生回合与待核对) |
| 派发尝试（Attempt） | Host 为一次 Run 发起的一次具体派发。 | [Attempt 契约](../../packages/contracts/src/runtime/attempt.ts) · [发送、原生回合与待核对](../architecture/02-runtime-and-providers.md#发送原生回合与待核对) |
| 已收尾（Settled） | 用户将空闲线程移出主列表并回收空闲 Provider 会话。可取消收尾，或发送新消息自动恢复活跃。 | [能力协商](../architecture/02-runtime-and-providers.md#能力协商) |

## 如何收录

1. 先查现有条目。在对应 Issue 中用具体场景确认新术语的含义和适用范围。例如，显式重试可以在原 Run 下追加 Attempt，受理下一条新消息则创建新 Run。
2. 语义确认后，在本表新增或更新一行，写明标准名称、一句话定义和详细规则链接。业务规则、运行协议和状态迁移由各自正文维护。
3. 同步本次变更涉及的界面、契约和文档用词。尚未确认的术语留在 Issue 或讨论稿中。
