---
milestone: M1.10
feature: run-details
status: done
ref: https://github.com/cacayue/workloom/issues/577
---

# 对话洞察 B：确认 Provider 数据能力

[实施计划 B](../plans/2026-12-25-conversation-insights/PLAN.md#b--确认数据能力provider-适配a-提交后)；接续 [A 的隔离实机](conversation-insights-a.md#a--正式入口2026-12-25)，基线 `614bdf2c`。本工作项只判定数据能力，交给 C 按来源接线，不是 C 的实现合同或正式界面验收。

## 验收标准

- [x] 用已授权身份和隔离会话，按实际版本核验纯问答、工具触发的多次模型请求、中断后显式重试、原生压缩入口及续问、新建原生会话。
- [x] 对照原生统计记录事件顺序、Token 口径和关联键；分别判定用量、窗口、请求组成、压缩配对，保留负例及恢复条件。
- [x] 仅当分类输入能稳定对应实际发送时，准入请求组成。缺失或不配对不补零、不推断、不回放旧请求。

## 执行步骤（Tasks）

- [x] 核对三个实际执行版本及现有 Workloom 消费边界。
- [x] 运行各来源隔离原生链路，补测 Pi 的只读响应钩子及 Pi、ACP 的显式压缩。
- [x] 按单项给出 C 准入、实测反例与补证条件。

## 验收证据

### C 按这张表接线

| 本次实测版本 | 用量 | 窗口 | 请求组成 | 压缩前后 |
| --- | --- | --- | --- | --- |
| Codex CLI 0.180.0 · GPT-6.3-Astra | 同原生线程代次的 `total` 用有基线差；`last` 不是整轮 | 原生 `last.totalTokens / modelContextWindow`，保留样本时点；压缩重算是估算，重发旧值不刷新 | 不准入：仅线程、回合及业务 item 键 | 准入同 item 的生命周期；不显示节省量 |
| Pi 1.11.0 · OpenAI / GPT-6.3-Astra | 同会话 `get_session_stats.tokens` 前后差；缺基线或统计不全标部分 | `get_session_stats.contextUsage`，标 Pi 原生估算；占用为 null 时留空 | 不准入：响应证实发送过模型请求，响应键无法回绑发送前输入 | 准入实证压缩事件；成功后即时窗口占用未知，不算节省量 |
| Antigravity 1.6.4 · ACP v1 · Gemini 4 Neon | 去重后的 `session/prompt` 响应用量；包含该 prompt 内多次请求 | `usage_update.used / size`，按原生会话保存最新有效值 | 不准入：RPC ID 只关联 prompt，工具 ID 只关联工具 | 本版本样本无可采集的压缩事件或窗口配对 |

**组成采集闸门未打开；窗口、按口径的用量及已证实的压缩事件可分别推进。** 仅在同代、同模型与同口径下比较样本。会话级样本不按时间邻近绑到某一轮；中断无读数不等于零消耗。显式重试由 Host 的输入及尝试关系（如 A 的 `retryOfInputId`）归并，原生会话更换开启新基线。下文没有覆盖供应商内部自动重试、跨进程恢复同一原生 ID、自动压缩或其他版本。

### 实机范围

2026-12-25，用真实 Provider 运行原生 stdio：Codex app-server 启用实验协议、临时 thread 与只读工作区；Pi RPC 用独立 session 目录，禁用扩展发现与 MCP，只显式加载只读探针，第二轮增补响应观察钩子；ACP 以 `agy acp` 隔离目录及沙箱、空挂载、default 模式协商，初始化请求 v2 并声明 compaction 能力，服务端协商为 v1。早期版本探测曾显示 agy 1.6.2，实际执行进程握手及随后 CLI 版本命令均为 1.6.4；不把取证结果推广给 1.6.2。设备上的既有登录由各 CLI 自己使用；提示、工具和会话是专用合成样本。

脱敏序列在本机 `~/.local/share/agent/artifacts/Workloom/run-details/b/`：`codex.jsonl`、`pi.jsonl`、`pi-compact.jsonl`、`pi-compaction-entry.jsonl`、`agy.jsonl`、`agy-compact.jsonl`。S/T/I 是同一份记录内的会话、回合及 item/工具别名；探针的 candidate 序数只用于看该进程内的顺序。记录不含原生 ID、正文、参数、请求头或密钥。每次只发一个活动 prompt；补测和重建均未沿用真实工作线程。

### Codex：区分用量累计、活动窗口和压缩重算

[现有适配器](../../apps/server/src/providers/codex/_internal/notifications.ts)将 `thread/tokenUsage/updated` 的 `last` 投影为 turn 用量。实机原始通知只带 `threadId + turnId`；工具、回复和压缩 item 有各自的 ID，均不是模型请求键。

- **纯问答 → 工具回合**（序号 3–17）：T1 输入/输出为 20,500/5，首次 `last = total`。T2 在同一 turn 收到两份 `last`，输入分别 22,781、22,833；末次累计输入 66,114，减 T1 的 20,500 得 45,614，恰是两次之和。T2 输出 32、缓存读 42,745，同样与累计差一致。缓存读已包含在输入，推理输出是输出子项。可按同代、已对齐的尝试前后基线求差，不累加每次通知，也不把首次非零样本直接当当前轮用量。
- **中断 → 显式重试 → 新建**（18–29、42–48）：T3 已开始输出，但中断后的通知把 T2 的 `last = 22,839` 与累计 `66,151` 原样重发。T4 仍在 S1，新的累计为 89,676；旧值不可盖上 T3 的采样时点。新建 S2 后第一个样本 `last = total = 21,595`；不能跨线程求差。
- **窗口与压缩**（30–41）：正常回合可保留 `last.totalTokens` 与同条容量 258,400，口径是活动上下文 Token，不是末次请求输入；不承诺与原生界面扣基线后的百分比相同。显式压缩为 T5：`contextCompaction` item I6 开始 → `last.totalTokens = 24,842`（输入/输出均为 0，累计仍为 89,676）→ 同 I6 完成。该记录是压缩后的上下文重算，不是 24,842 个用量 Token 或新请求。T4 已完成请求的 23,525 与压缩重算不同口径；T6 续问为 21,759，也不是 I6 的同事件前后对。C 按线程、回合和 item 幂等收生命周期；未取得同口径、同事件前后样本前不显示节省量。

### Pi：原生统计可用，请求候选未取得发送键

[会话入口](../../apps/server/src/providers/pi/session.ts)在 prompt 前读统计，[回合结束](../../apps/server/src/providers/pi/turn.ts)再读同一 session 的差。工具轮有两次 assistant `message_end`（`toolUse` → 一次 read → `stop`）。S1 输入累计 902 → 2,809，差 1,907 = 934 + 973；输出增量 32 = 26 + 6。补测中的缓存例子是 `input=22, cacheRead=2,796, output=5, total=2,823`，缓存读不在原生 input 内；cacheWrite 单列，既有 Attempt 投影将它放入 input。一次中断已开始流式输出，assistant 结尾 `aborted`，累计仍为 2,846；显式重试使 S1 累计增至 3,932，新建 S2 清回 0。不要把已经输出但未完成记账的请求解释为零消耗。

- **窗口和压缩**：补测直接从 RPC `contextUsage` 取得 Token 与容量，无需开启扩展。该字段使用最后有效用量和尾部本地估算；不是每个请求的真实输入。首次短对话调用 `compact` 被拒，未生成压缩事件（`pi.jsonl` 46–47）。在隔离项目内仅为触发分支缩短保留尾部、加入合成历史后，`compact` 成功，生命周期 `session_before_compact → session_compact`。同一命令压缩前 2,823 / 272,000，成功后为 null / 272,000；续问才恢复至 2,994 / 272,000（`pi-compact.jsonl` 44–57、钩子 106–115 行）。累计在压缩命令内 8,479 → 9,030，增加 551，普通回答条数不变；压缩消耗也可能进入 session 用量差，不能归给下一轮。原生存储读到一个有独立 ID 的 compaction 条目，可按 session 与条目 ID 记录事件；`firstKeptEntryId` 是保留边界，不是压缩事件键。只有同口径且同一压缩事件的窗口两侧才允许算差。
- **候选与实际发送**：只读 `before_provider_request` 可见 OpenAI input 项类型；同一工具轮的第二次候选多了 `function_call` 与 `function_call_output`，没有可归类到全部产品分段的来源标签。受控顺序是候选 → `after_provider_response` HTTP 200 → `provider_stream_event` 的 `response.created/completed`。服务端 response ID 只在流侧出现；候选没有同一个键，hook 局部序数在新 session 复位。压缩成功还增加了用量，但这组请求钩子之间没有压缩期间的候选/响应记录，说明探针覆盖不完整。普通串行工具轮的出现顺序不能给重试、断线和压缩提供稳定映射。恢复条件：Pi 选定适配器给最终序列化输入和实际发送/响应同一个关联键，能区分取消与重试，并暴露可验证的分类来源。届时只传分类 Token 计数，不保存候选正文。

### ACP / Antigravity：同轮总用量与窗口是两条流

[ACP 回合](../../apps/server/src/providers/acp/turn.ts)将 `usage_update` 降为通知，另消费 prompt 返回的 usage；[Antigravity 投影](../../apps/server/src/providers/antigravity/policy.ts)把原生缓存读并入 Workloom 输入。实机窗口通知带 session ID；没有模型请求键或压缩键，本次也无可用 cost。prompt 的 JSON-RPC ID 仅对应一次派发，服务器工具 ID 不可当模型请求 ID。

- **纯问答 → 工具轮**（5–14）：容量恒为 1,048,576，单请求后 `used = 12,702`。同一工具轮有 13,019、13,193 两条窗口样本，中间发生一次工具；prompt 返回 26,212 = 13,019 + 13,193。原生输入 4,626、缓存读 21,221、输出 365；Workloom 含缓存输入为 25,847，thought 265 不再加。窗口保留末值 13,193，不相加；用量用 prompt 响应，不从窗口差反推。
- **取消 → 显式重试 → 新建**（15–27）：取消返回自己的部分用量 13,330；同 S1 显式重试另有 13,523，不替换前一次 Attempt。S2 首个 `usage_update` 是 0 / 1,048,576，完成纯问答后才有 12,708；0 是新会话初态，不回填 S1 或绑定到一轮用量。
- **压缩命令复现**（`agy-compact.jsonl` 5、13–20）：agent 通告 `compact`，调用 `/compact` 返回终态，随后同 session 可以续问。窗口 13,124 → 15,190 → 13,580；没有收到 `compaction_update`、`compaction_summary_chunk` 或可联结的 `compactionId`。终态与窗口差不能独立证明发生了哪次压缩，不能显示压缩阶段或节省量。只有实际版本发出带压缩 ID 的生命周期事件，才接事件；还需同 ID、同口径的前后窗口才接配对。其他 ACP 实现的 schema 声明不能代替这次实机。

## 2026-12-26 独立复核（[归档与候选](m1.10-track-b-final.md)）

复算原生多请求、中断重试、压缩与新会话：Codex 增量 45,614、Pi 1,907、ACP 两次共 26,212，末值 13,193 不能代总量。三路缺稳定发送关联键，ACP 缺同事件压缩配对；不准入请求组成或推算节省量，能力判定完成。
