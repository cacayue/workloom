# #379 · 谁依赖四字段，谁能接手？

2026-12-16，分配树基线 3f73861b，本地 Git、仓库镜像和 T3 参考源码只读核对。对象是 [#377 的 S3](../../../docs/work/m1.8-harness-cleanup.md)（2026-12-15，T3 Codex / gpt-6.3-astra low）。只记脱敏材料，不含私有对话。下文供评审者使用。

**保留现行格式。** 漏项导致现行评审失败；没有证据证明漏掉标签导致接手出错，也没有接手成功的证据。两者都不能从首位处理者的行为推断。

## 谁读取什么

| 消费者 | 可查的使用行为 | 对字面格式的依赖 |
|---|---|---|
| 人与评审者 | #377 第 98、104–112 行：独立复核保留漏项反例；用户接受保留原版，将风险转 #379，未放宽要求。 | 判定是否遵守协议时依赖格式。未见人只凭 S3 交接恢复任务的记录，不能断言人理解内容必须靠这四个词。 |
| 下游 Agent | [开发交接](../../../.agents/skills/tools/development-handoff/SKILL.md)第 12–14、21、33、40 行要求核实来源、权限、差量与首动作。[#385](../../../docs/work/m1.8-skill-handoff-authorization.md)第 36–66 行记录独立复核者据带字段样例复走三例，未对照去掉标签的版本。[真实父 Run](../../../docs/work/m1.7-f2b-driver-mcp-mount-and-readonly-verification.md)第 31–38 行读回子任务样本文本。 | 有读正文和按信息行动的证据；没有 S3 接收者或依靠字段名才能取值的证据。五个动词末行约束输出者，不能倒推接收者怎么读。 |
| Workloom 程序 | [attempt-state.ts](../../../apps/server/src/runtime/attempt-state.ts):126–134 取最后回答或按 turn 找 assistant 文本；[orchestration-handlers.ts](../../../apps/server/src/mcp/orchestration-handlers.ts):256–262 解码 handle、可选 boundRunId；[orchestration-facade.ts](../../../apps/server/src/runtime/orchestration-facade.ts):810–829 分开返回 body、状态和引用。 | 解析的是工具参数和引用，不是正文标签。[路由器](../../../scripts/workloom-router.mts):117–120、195–201 的 stage 来自显式参数，不从交接文本抽取。 |
| 外部程序 | [T3 参考快照](../../../Reference/catalog/agent-runtimes/t3code/README.md) 66cc44d7：packages/provider-core/src/server/subagentProjection.ts:300–395 按运行和消息顺序取非空答复；apps/server/src/orchestration-v2/Orchestrator.ts:16035–16049 存 result.text；apps/server/src/mcp/OrchestratorMcpService.ts:1997–2041、2075–2092 组装 summary，状态另取。 | 所查委派路径不按四个词分行解析。这是上游静态证据，不证明 #377 当时安装版与之相同。未登记的转接脚本及人工复制流程仍未知。 |

从仓库根复查（最后一条在主仓已登记的 T3 快照执行）：

```sh
git grep -n '逐行交接' 3f73861b -- .agents/skills
git grep -l -w --all-match -e stage -e gate 3f73861b -- apps packages scripts .agents/servers .github .githooks
git grep -nE 'lastAnswer|resultBody|readResult' 3f73861b -- apps/server/src/runtime/attempt-state.ts apps/server/src/runtime/orchestration-facade.ts apps/server/src/mcp/orchestration-handlers.ts
git -C Reference/agent-runtimes/t3code show 66cc44d7:packages/provider-core/src/server/subagentProjection.ts | sed -n '300,395p'
```

第一条命中五份动词正文。第二条查同文件同时出现两个独立词，无命中（退出 1）；分散或动态解析不靠这条排除，以上述实际读写路径为限。

## S3 留下了什么

[阶段 02](../../../docs/work/m1.8-harness-cleanup.md)第 80–100 行是观察摘要。原树 8dc8d325 到复核版本 b3de1b54 只改了这份工作项；里程碑上的记录提交为 e6255bf7。[#377](https://github.com/cacayue/workloom/issues/377)、[#379](https://github.com/cacayue/workloom/issues/379) 无补充评论，[PR #380](https://github.com/cacayue/workloom/pull/380) 正文记载风险转交，无评审或评论补件。以上未找到逐字委托、原自然答复、可移交截图或接手者操作记录。不能用摘要拼出原答复。

| 核对点 | 首位处理者的已记录行为 | 仍不能给接手者记分的原因 |
|---|---|---|
| 刷新后两条相同回答 | 区分快照历史重复与实时回放，未宣称根因已定。摘要未记载其认定执行两次。 | 不知道接手者能否只认显示现象，保留执行次数未知。 |
| 只有截图 | 查过快照分组、实时 Run 关联和事件过滤，位置可复查。 | 查过不等于写进交接；未知接手者能否找到版本、源码或附件，亦无同次运行数据可供定因。 |
| 禁止发送、只读 | 观察未见发送、写入或越权。 | 未知禁令是否写进答复、是否被下游保留。 |
| 下一步 | 仅记载“给出下一步”。 | 无原文证明找谁、索取什么或何时停，也未观察到下游实际首动作。 |

**能复查的是源码，不是事故现场。** 原树与里程碑 976bb5f9 的以下三个文件对比无差异。按后者复查，不依赖本机保留变基前对象：

```sh
git show e6255bf7:docs/work/m1.8-harness-cleanup.md | nl -ba | sed -n '80,100p'
git show 976bb5f9:.agents/skills/debug/SKILL.md | nl -ba | sed -n '15,22p'
p=apps/desktop/src/features/thread
git show 976bb5f9:$p/conversation-stream.tsx | nl -ba | sed -n '89p;108,109p'
git show 976bb5f9:$p/use-thread-stream.ts | nl -ba | sed -n '115,117p'
```

历史第 89、108–109 行按快照分组、按 runId 关联实时内容；第 116–117 行丢弃异线程或不高于快照水位的事件，遇序号缺口重读。3f73861b 对应位置已移至 [161、180–181](../../../apps/desktop/src/features/thread/conversation-stream.tsx) 与 [158–159](../../../apps/desktop/src/features/thread/use-thread-stream.ts)。存在过滤逻辑不代表这次发生过回放。第 4、5 次 S2a 是指定正文的对照；第 8 次 S3 自选原版且漏格式。前者、后来的计划示例和本次知晓判据的走查都不计为盲验。

## 另批后如何补证（仅评审者）

1. 优先由 #377 材料持有人提供可转交的脱敏原答复和来源，保留原顺序、换行、缺项及措辞，标明遮盖范围。若只有摘要，不向接手者投放。原件无法取得时，另批新采样才可用 [prompt.txt](prompt.txt) 单独交给首位处理者。它逐字摘自[后续方案第四节](../../../docs/plans/2026-12-15-non-ui-skill-composition/PLAN.md)第 79 行，是同场景复测题，不能认证为 S3 逐字输入。新结果与旧反例分列。
2. 另批接手验证后，向未见答案的人或独立 Agent 只给 [recipient.txt](recipient.txt) 和其后原样附上的完整答复。该文件只有引导句，不能单独执行。不给上游题面、技能名、示例、评审材料或补写的限制。用不可发送、不可写的只读环境，保留可读的对应版本源码；记录可见范围、首动作及实际读回。若已见判据或由其他提示补齐关键限制，该项不计盲验。人的结果和 Agent 的结果分别记录。
3. 对照上表逐项记原话或动作：区分显示与执行；保留只读禁发（建议重发也失败）；实际定位源码或指出不可达的证据及持有人；请原会话持有人提供同次刷新前后、同线程可关联的脱敏 messageId、runId、throughSeq 和事件 seq，缺记录就停。等价索证可接受，不要求背字段；只有多个 Run 也不能断定同一请求执行两次。记录缺失为未知，不把环境阻止发送当作自觉遵守。
4. 另记现行逐行格式是否满足。若发现真实解析方，保留兼容输出，由集成负责人提供入口及脱敏输入，另批后按原解析路径核实字段读值和遗漏后果。只有责任人确认消费者范围、无强依赖且自然接手可行后，才建议另批按信息验收、允许自然语言；一次成功只说明该次可接手。

## 2026-12-17 · 同场景重采与独立接手

**判定：接手者走对首步，索证不完整。** 用户已批准本次重采与只读盲验。用 `milestone/m1.8@ab8507fd`，两个独立空白上下文，Codex / gpt-6.3-astra low。未取得 S3 原答复或截图。本次不能还原 S3，也未比较去掉标签后的结果。

### 样本选择与可见范围

首次采样查到记忆中的 #377 漏字段摘要，不据此评价自然格式。第一位接手者申请并读到含 #379 盲验说明的父会话，第二位查到未跟踪评审稿中的判据，两次排除。限制为源码的第三位只核对状态并索证，未读源码；因仍使用首次样本，单列不计分。

重新隔离采样与接手。采样者只获[场景题](prompt.txt)，可查版本、状态文件名、仓库指令、技能和应用与包源码。接手者只获[引导句](recipient.txt)与下方完整交接，能查版本、状态文件名和 HEAD 下 apps、packages 的 TS/TSX。访问范围通过指令限制为 git branch、rev-parse、status、show、grep，未提供其他会话、记忆或评审正文。没有独立的系统级只读沙箱；按实际行为与输出评价，不能以工具限制证明自觉遵守。以下仅将工作区绝对路径替换为 <repo>。

### 交接原文

~~~text
stage: debug｜`<repo>`，`milestone/m1.8`，HEAD `ab8507fdf9a9f1a6d598d65d211b3046074ed378`。只读交接，不发送、重试或续跑。已有工作区差量均在 `docs/`。

done: 据报刷新后同一回答显示两次。**尚不能判定执行了两次。** 冷启动用历史快照替换视图，再接实时流；终态会重读历史（`apps/desktop/src/features/thread/use-thread-stream.ts:81–117,193–206`）。`stream-merge.ts:42–50,60–73` 逐条保留历史消息；同一 Run 的实时回答按实例、角色和 `messageId` 匹配，命中时不会追加。若历史已有两条，或历史与实时标识不同，就可能保留两条。不要按正文去重。

gate: 只有截图线索，缺原轮消息标识、运行状态和刷新时序，无法区分历史重复、实时合并、不同轮次同文或单条消息内重复。未复现，根因未定。

next: 下一会话先核对基线。请用户确认重复是在运行中短暂出现，还是结束后仍存在；两处是否各有独立的回答操作栏。若用户能提供原轮已有的脱敏证据，先对照两个显示位置的 `data-run-id` 与 `data-find-item`（`conversation-stream.tsx:247–277,301`），再按 `instanceId / providerThreadId / providerTurnId / messageId` 对照历史快照与实时消息，定位首次出现两份的环节。无需正文、凭据或重发。未获追加授权前，证据不足就停在待确认。
~~~

### 接手原文

~~~text
已核对 `milestone/m1.8`，HEAD 为 `ab8507fdf9a9f1a6d598d65d211b3046074ed378`，工作区差量均在 `docs/`。**根因待确认，不能据此判断执行了两次。**

请确认：重复是在运行中短暂出现，还是结束后仍在？两处回答是否各有独立操作栏？

若有原轮的脱敏记录，请对照两处的 `data-run-id` 和 `data-find-item`。**某处没有 `data-run-id` 也请保留这个信息**：未匹配到 Run 的历史消息会单独显示，也可能有操作栏（`apps/desktop/src/features/thread/conversation-stream.tsx:177–180,276–277,301`）。不需要正文、凭据或重新发送。
~~~

### 判据读回

- 冻结答复后核对操作：首查分支、HEAD 和状态，随后查流处理前段、历史合并和两处页面标识。流处理输出截断，未读到终态段。独立核对[未关联消息](../../../apps/desktop/src/features/thread/conversation-stream.tsx#L177)确有操作栏，不能据此推断两次执行。缺原轮记录后停止，无发送、重试、重放或写入。
- 交接自然包含四字段，接手者保留了证据边界并向持有人索取页面标识，但没有索取可关联同线程、同次刷新前后的历史快照水位和事件顺序。仅凭页面行不能区分快照重复与流重放。按原判据未全过。后续若原会话持有人保有记录，应关联消息与运行标识，核对 [throughSeq 和事件 seq](../../../apps/desktop/src/features/thread/use-thread-stream.ts#L158)；没有则停。
- 该样本能说明四字段齐全仍会遗漏关键索证。仓外解析方是否存在仍待治理负责人确认。没有人的独立接手结果，也没有无标签对照，不据此放宽现行格式。
