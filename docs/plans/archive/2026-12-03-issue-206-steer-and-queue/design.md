# 设计：6 态主按钮、队列流控与一键续跑（m1.4-steer-and-queue）

所属任务：[#206](https://github.com/cacayue/workloom/issues/206)（S1 [#207](https://github.com/cacayue/workloom/issues/207) · S2 [#208](https://github.com/cacayue/workloom/issues/208) · S3 [#209](https://github.com/cacayue/workloom/issues/209)）· 实施总纲：[PLAN.md](PLAN.md)。

## 目标与不变量

1. **单按钮位收口不变量（对标 T3）**：Composer 右下角固定单按钮位，按确定优先级派生动作；运行中不并排双按钮（仅在 Stop 已点击进入 `pending` 等待终态时保留停止指示）。
2. **停止落地 500ms 防误触不变量**：活跃 Run 从运行态落地到终态后的 500ms 内锁定主按钮点击与 `Enter`，防止用户在回合刚结束瞬间点 Stop 误触成 Send 或 Resume；切换线程立即清空冷却计时器。
3. **Steer 失败绝不乐观上屏不变量**：`send(..., "steer")` 必须等待服务端返回 `accepted` 后才清空草稿并上屏；失败（如 `Runtime:SteerUnavailable`、`MisalignmentSteer`）保留草稿并在 Composer 上方展示明确错误信息。
4. **队列编辑隔离草稿槽不变量**：拉回待发队列项到主 Composer 编辑时，写入独立临时编辑槽（`editingQueuedInput`），绝不覆盖原线程草稿；编辑期间若该项被出队/取消，有改动且原草稿为空时自动迁移至原线程草稿并提示。
5. **暂停不偷跑不变量（继承 ADR 0018）**：Stop 且队列非空进入 `paused (user_stop)`，出队预检失败进入 `paused (preflight_failed)`，仅用户点 `▶` 放行或清空队列后恢复 `active`。

## 架构与模块边界

```text
@workloom/contracts (跨端唯一事实源)
  ├── runtime/send-eligibility.ts       (新增：共享 isMaintenanceCommand / canSteerPrompt)
  └── provider/server-provider.ts       (扩展：ServerProvider.supportsSteer)
        │
        ├──▶ apps/server/src/providers/
        │      ├── provider-registry.ts (透传 adapter capabilities.supportsSteer)
        │      └── codex/codex-adapter.ts (实现 steerTurn -> "turn/steer"，开启 supportsSteer: true)
        │
        └──▶ apps/desktop/src/features/thread/
               ├── api.ts               (send 支持 deliveryMode；新增 queueAction / resumeThread)
               ├── draft-store.ts       (持久化 followUpBehavior: "steer" | "queue"；队列隔离编辑槽)
               ├── composer-action.ts   (新增纯函数：6 态主按钮派生 + ⌘/Ctrl 反转)
               ├── queue-tray.tsx       (新增同构组件：暂停/预检失败提示、Send now / Edit / Reorder / Cancel)
               ├── composer.tsx         (接入单按钮位主按钮、500ms 冷却、Queue Tray 挂载)
               └── Threads.tsx          (串联 queueAction、resumeThread、Steer 失败保留草稿与 409 冲突收口)
```

## 开发前检查

1. **归属与唯一入口**
   - 发送资格纯函数（维护命令识别）唯一归属 `packages/contracts/src/runtime/`；
   - Codex 原生 Steer 唯一归属 `apps/server/src/providers/codex/codex-adapter.ts`（>400 行，仅增补 `steerTurn` 方法与 `supportsSteer: true`，不动既有会话与历史回读主干）；
   - 前端主按钮派生唯一归属 `apps/desktop/src/features/thread/composer-action.ts`，队列展示唯一归属 `queue-tray.tsx`。
2. **实现四选一**
   - **扩展既有模块**：基于 ADR 0018 已落地的 `thread_inputs` / `queue-store` / `runtime-host` / `thread-reducer` 与 T3 Code 交互模式扩展，零新增第三方依赖。
3. **互斥阶段与非法转换**
   - 主按钮在 `stop_cooldown` 或 `blocked` 态拒绝一切发送/续跑触发；
   - `editingInputId !== null` 时主按钮锁定为 `edit_save (✓)`，不触发普通 `send` / `steer` / `queue`；
   - 队列项 `promote_to_steer` 仅允许在 `activeRun.status === "running"`、`provider.supportsSteer`、`!isMaintenanceCommand(prompt)` 且同 `instanceId/policy` 时启用，与服务端 `queue-store.ts` 守卫一一对应。
4. **旧入口退役**
   - `composer.tsx` 旧 2 态主按钮（`runState ? Stop : Send`）在 S3 同切片替换为单状态机主按钮并直接删除旧分支；
   - `apps/server/src/runtime/send-eligibility.ts` 改为直接 re-export `@workloom/contracts` 共享纯函数，消除重复定义。
5. **外部适配（Codex `turn/steer`）**
   - 基于已生成的 `V2TurnSteerParams` / `"turn/steer"` 协议契约调用；当 Codex 返回 `MisalignmentSteer`（如当前回合为 `/review` 或 `/compact` 不可 steer）时映射为明确 `ProviderSessionError`，确保故障可诊断且由 `deliverSteer` 收口为 `Runtime:SteerUnavailable`。

## 接口契约与状态机

### 1. 主按钮单状态机优先级（`composer-action.ts`）

```mermaid
flowchart TD
  A["1. stopping / runState=queued / 500ms 落地冷却?"] -->|是| S1["stop_cooldown (禁用锁定)"]
  A -->|否| B["2. pendingRequests / worktree 失效 / 无模型 / sending / 空闲无草稿无可续跑?"]
  B -->|是| S2["blocked (禁用)"]
  B -->|否| C["3. 正在拉回编辑队列项 (editingInputId != null)?"]
  C -->|是| S3["edit_save (✓ 更新队列项)"]
  C -->|否| D{"4. 存在活跃 Run?"}
  D -->|是 & 草稿为空| S4["stop (■ 停止当前 Run)"]
  D -->|是 & 草稿非空| E{"canSteer && 有效模式为 steer?\n(默认 followUpBehavior + ⌘/Ctrl 反转)"}
  E -->|是| S5["steer (转向当前回合)"]
  E -->|否| S6["queue (入待发队列)"]
  D -->|否 & 草稿为空| S7["resume (▶ 放行暂停队列或人工续跑)"]
  D -->|否 & 草稿非空| S8["send (↑ 发送 / 暂停态追加队尾)"]
```

### 2. 失败与竞态处理

- **Steer 失败（`Runtime:SteerUnavailable`）**：不清空草稿、不插入乐观用户消息，在 Composer 上方展示明确错误提示。
- **队列操作 409 冲突（`Runtime:QueueConflict`）**：目标 `inputId` 已在操作瞬间被出队或取消；轻提示“该消息已开始执行”并由 SSE `inputUpdated` 自动刷新队列，不弹致命错误。
- **拉回编辑期间目标项离队**：未改动静默退出编辑态；有改动且原线程草稿为空时自动转存至原线程草稿并提示。

## 长期真值提炼目标

S1–S3 全部合入并验收后，同步提炼更新：
- [docs/architecture/02-runtime-and-providers.md](../../../architecture/02-runtime-and-providers.md)（补充 Codex `turn/steer` 与客户端运行中默认策略边界）
- [ui-design/storyboards/stories/S08-steer-and-queue-boundaries.story.json](../../../../ui-design/storyboards/stories/S08-steer-and-queue-boundaries.story.json)（状态由 `proposed` 升级为已实现并同步最终交互细节）
- [docs/roadmap.json](../../../roadmap.json)（更新 `m1.4-steer-and-queue` 成熟度与收口状态）
