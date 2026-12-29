# SSE 实时流解码、坏帧恢复与双流职责边界

> **审计基线**：`milestone/m1.5`（`7fbc5121`） · **涉及 MECE 领域**：D1（跨端契约与通信协议）、D7（桌面端工作台与交互界面）
> **状态**：工程经验与自检清单（非新增门禁；具体代码改造另走独立实施）

## 1. 症状与触发信号

出现以下任一信号时，应检查是否复现同类问题：
- 新增或修改前端 SSE 订阅时，在事件回调内直接调用 `JSON.parse` 与 Zod `parse()`，且没有捕获非网络层的解码异常；
- 订阅方收到非法/畸形帧后，页面永久停留在 `loading` 态或某条记录停留在旧值，且 `EventSource.onerror` 未触发；
- 多个 SSE 通道各自拷贝了一份 JSON → 契约 Schema 解析与事件监听注册代码；
- 有人提议把“列表全量快照流”与“单实体游标增量流”合并成一个“通用 SSE Hook”。

## 2. 已证实原因与源码 / Git 证据

### 2.1 已证实问题：索引流坏帧缺少恢复路径（P1）
- **源码定位**：
  - [thread-index.ts](../../../apps/desktop/src/features/thread/thread-index.ts)（约 L46–L57、L149）
  - [use-thread-stream.ts](../../../apps/desktop/src/features/thread/use-thread-stream.ts)（约 L110–L120）
- **Git 证据**：`899410f1` 同时触及索引流与详情流解码；`0d2db0d7` 修正详情流重试对账，而索引流未补齐同类恢复分支。
- **机制事实**：`JSON.parse` 或契约 Schema 校验抛错仅中断当前回调，**不属于网络错误，不会触发 `source.onerror`**。
  - 若丢失首帧 `threads.snapshot` 且后续无 upsert，侧栏 `loading` 状态可能一直保持为真；
  - 若丢失单条 `thread.upserted`，该线程条目将保持陈旧视图。

### 2.2 已证实重复：桌面双 SSE 流的帧解码样板
- 索引流（`thread-index.ts`）与详情流（`use-thread-stream.ts`）均执行相同的「JSON 解析 → 契约 Schema 解码 → 按 Schema 事件名注册监听」逻辑，仅失败后的恢复策略不同。

### 2.3 推断边界说明
- 本结论来自静态代码路径审计，证明了失败路径客观存在，**不代表已在生产中高频观测到坏帧事故**。

## 3. 推荐统一抽象与零破坏改法

### 3.1 先独立修复索引流恢复路径（P1-A）
1. 在索引流解码失败分支中：写入既有错误状态 → 关闭当前 `EventSource` → 触发受控重连；
2. 利用 Host 新连索引流必定下发权威 `threads.snapshot` 的特性完成状态恢复；
3. 组件卸载时务必取消挂起的重连定时器，避免离页后旧订阅回写；重连过程**绝不重发任何用户执行命令**（遵守 `INV-01`）。

### 3.2 再提取最小共享解码函数（高 ROI 去重）
- **落位**：`apps/desktop/src/api/`（例如 `decodeSseFrame(schema, data)`）。
- **最小职责**：只负责 JSON 解析 + Zod 契约解码，返回成功值或结构化解码错误；**不补默认值、不改写报文**（遵守 [ADR 0009](../../decisions/0009-orpc-zod-protocol-contracts-and-boundaries.md)）。
- **迁移顺序**：先迁移详情流并保持既有错误转快照行为，再迁移索引流并接入新的错误重连逻辑。

## 4. 反过度设计边界（禁止事项）

- **禁止把索引 SSE 与详情 SSE 合并为同一重连/恢复状态机**：
  - 索引流（[http-server.ts](../../../apps/server/src/transport/http/http-server.ts) 约 L90–L94）新连即得完整列表，无游标概念；
  - 详情流（[http-server.ts](../../../apps/server/src/transport/http/http-server.ts) 约 L82–L89、[use-thread-stream.ts](../../../apps/desktop/src/features/thread/use-thread-stream.ts) 约 L121–L138）需维护 `afterSeq`、`sync.ready`、缺口重同步以及终态后向原生历史交接（`b0d5b3e4` 已按状态所有权拆分）。
  - 强行统一只会让索引流背负无用游标，或让详情流漏掉重放缺口。

## 5. 验证方式与后续自检清单

### 实施验收（Desktop 4A，遵守 [ADR 0012](../../decisions/0012-desktop-verification-without-test-suite.md)）
- 静态检查：`pnpm run check:fast`
- 同构 Story 与离屏观测：覆盖「坏首帧 → 可见错误态 → 重连收到有效全量快照 → 列表恢复正常」以及「切换页面后旧订阅无回写」；详情流额外核对重复序号与游标缺口行为。

### 后续开发 / 评审自检清单
- [ ] 新增 SSE 监听是否处理了非网络异常（`JSON.parse` / Schema 解码失败），而非只依赖 `onerror`？
- [ ] 是否复用了纯解码函数，同时保持不同流各自独立的恢复策略？
- [ ] 重连逻辑是否满足幂等与只读原则（不重发写命令、卸载时清理定时器）？
