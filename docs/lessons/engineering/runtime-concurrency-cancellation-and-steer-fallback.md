# 运行时并发插话退回、取消状态机与进程清理容错

> **审计基线**：`milestone/m1.5`（`f388c255`） · **涉及 MECE 领域**：D2（线程运行时与执行调度）、D3（运行态持久化存储）、D4（Provider 进程托管）
> **状态**：工程经验与自检清单（非新增门禁；具体代码改造另走独立实施）

## 1. 症状与触发信号

出现以下任一信号时，应检查是否复现同类问题：
- 用户默认发送模式（`deliveryMode: "auto"`）在数据库受理阶段被直接覆写为 `"steer"`，一旦紧随其后的投递窗口失效，消息被当作显式插话直接取消而丢失；
- Run 处于 `queued` 或 `dispatching`（尚未拿到 `providerTurnId`）期间，用户点击停止被报 `Runtime:RunNotCancellable`；
- 进程登记目录（`provider-processes/`）中任一 `.json` 文件损坏/截断，导致整个 Host 启动直接报错拒绝服务；
- 内存 `Map`（如 `LiveStreamHub.notices`）只写不淘汰，或已绑定的附件副本/临时门控文件无定期回收路径。

## 2. 已证实原因与源码 / Git 证据

### 2.1 `deliveryMode: "auto"` 并发插话转瞬失效被误判取消（P1）
- **源码定位**：
  - [runtime-host.ts](../../../apps/server/src/runtime/runtime-host.ts)（约 L86–L104）
  - [runtime-store.ts](../../../apps/server/src/persistence/runtime/runtime-store.ts)（约 L82–L95）
  - [send-message.ts](../../../apps/server/src/runtime/send-message.ts)（约 L53–L56）
  - [attempt-control.ts](../../../apps/server/src/runtime/attempt-control.ts)（约 L101–L119）
  - [queue-store.ts](../../../apps/server/src/persistence/runtime/queue-store.ts)（约 L110–L126）
- **机制事实**：
  1. 活跃 Run R1 运行期间发送 `deliveryMode: "auto"` 时，`runtime-store.ts` 未检查 `attempts.cancelRequestedAt IS NULL`，且把数据库行 `delivery_mode` 直接改写为 `"steer"`；
  2. 事务提交后至 `deliverSteer` 之间的窗口内，若 R1 收到取消、完结或审批请求，`attempt-control.ts` 抛出 `Runtime:SteerUnavailable`；
  3. `deliverSteer` 调用 `finishSteer(id, false, now())`，`queue-store.ts` 见到 `row.deliveryMode === "steer"` 直接将已受理消息标为 `cancelled`。
- **推断边界**：代码链路 100% 证实存在该窗口，触发概率取决于取消/完结与并发发送的时间重叠。

### 2.2 `queued` / `dispatching` 态 Run 无法取消（P1）
- **源码定位**：[attempt-control.ts](../../../apps/server/src/runtime/attempt-control.ts)（约 L14–L25、L62–L75）、[run-dispatch.ts](../../../apps/server/src/runtime/run-dispatch.ts)（约 L41–L110、L141–L168）。
- **机制事实**：Run 建库后处于 `queued`、`active.status === "dispatching"` 期间，`cancelResult` 既不匹配 `cancelled` 也不匹配 `running`，直接抛出 `Runtime:RunNotCancellable`。若底层 `openSession`/`startTurn` 阻塞，用户无法中止。

### 2.3 `provider-processes/` 损坏 JSON 永久阻断启动与 `.ready` 残留（P1）
- **源码定位**：[provider-process-registry.ts](../../../apps/server/src/process/provider-process-registry.ts)（约 L54–L66、L87–L107）。
- **机制事实**：启动遍历 `.json` 文件时捕获 `JSON.parse` 等异常直接置 `hasOtherLiveOwner = true` 并拒绝启动；`/bin/sh` 门控文件 `<uuid>.ready` 在 `base.spawn` 失败或提前退出时残留且不在 `.json` 清场范围。

### 2.4 内存常驻与附件生命周期盲区（P2）
- **源码定位**：[live-stream-hub.ts](../../../apps/server/src/runtime/live-stream-hub.ts)（约 L24、L60–L68、L180–L192）、[attachment-store.ts](../../../apps/server/src/runtime/attachment-store.ts)（约 L42–L67、L99–L127）、[attachments.ts](../../../apps/server/src/transport/http/attachments.ts)（约 L21）。
- **机制事实**：`LiveStreamHub.notices` 在 `onAttemptSettled` 时不淘汰；`AttachmentStore.removeThread` 当前无调用方；`claim()` 全量 `readFile` 读入内存且保留 `pending-*` 24 小时造成双份占盘，`sweep()` 仅随 HTTP 请求触发。

## 3. 推荐零破坏改法

1. **保留 `auto` 用户意图**：`commands.accept` 或 `deliverSteer` 保留原始 `deliveryMode`（同时在 `runtime-store.ts` 补齐 `cancelRequestedAt IS NULL`）；当 `auto` 遇确定未投递的 `Runtime:SteerUnavailable` 时，自动降级为 `deliveryMode: "queue", targetRunId: null` 重排入队而非取消。
2. **补齐 `queued` / `dispatching` 取消闭环**：未进入 `recordIntent` 直接原子置 `cancelled`；已进入 `startTurn` 则置 `active.cancelRequested = true`，待收到 `providerTurnId` 后立即投递 `interruptTurn`。
3. **进程登记损坏自愈**：`SyntaxError` 等损坏 `.json` 记 warning 并移至 `.corrupt` 备份，不误判为存活 Host；启动清场一并清理过期 `.ready`/`.tmp`；`spawn` 失败时 `onExit` 清理门控文件。
4. **有界内存与流式附件**：`LiveStreamHub.notices` 改为有界 LRU 或随归档清理；`AttachmentStore.claim` 改为流式 SHA-256 校验与原子重命名/清理副本，并挂载低频后台 `sweep`。

## 4. 验证与后续自检清单

- **验收（Server 4B）**：`pnpm run check:fast && pnpm test`；构造并发 `cancelRun` + `auto` 发送、阻塞 `startTurn` 取消、截断 `.json` 启动自愈等单测。
- [ ] 自动策略升级（如 `auto -> steer`）落库前，是否保留了失败回退所需的原始用户意图？
- [ ] 状态机的所有过渡态（如 `queued`/`dispatching`）是否都支持取消与幂等收口？
- [ ] 状态目录的崩溃残留文件（损坏 JSON、`.ready`/`.tmp`）是否会被误判为“另一存活实例”？
- [ ] 常驻内存 `Map`/`Set` 与磁盘临时附件是否有明确的淘汰或回收调用方？
