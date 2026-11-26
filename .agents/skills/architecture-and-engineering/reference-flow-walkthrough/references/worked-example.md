# 实战示例：t3code 从启动到 Codex 回合完成

本文记录这个技能的一次真实执行过程，作为对照样本。

- 目标文档：`Reference/catalog/agent-runtimes/t3code/startup-to-codex-turn-completion.md`
- 参考提交：`90a098bb4b5f22bb9178f1e4d129a0e09bedccbb`
- 结果：180 个锚点、51 个文件，全部通过校验

## 步骤回放

### 1. 锚定范围

```
服务启动 → 对话完成
```

两个端点都明确，不需要追问。范围覆盖「进程起来」到「用户这一轮拿到结果」，
不含 PR、远程、语音等外围能力。

### 2. 找入口

没有从 `src/` 顺序读，而是先定位这五处：

| 找什么 | 实际位置 |
| --- | --- |
| 进程入口 | `bin.ts`、`binMain.ts` |
| 装配根 | `server.ts` 的 `layerMakeServer` / `runServer` |
| 对外边界 | `ws.ts` 的 `GET /ws` 与 RPC 方法名表 |
| 领域核心 | `orchestration-v2/` |
| 自带文档 | `docs/internals/overview.md`、`docs/orchestration-v2/` |

自带文档给了两个关键不变量：「App ID 为主、Provider ID 为引用」与
「先记意图再执行」。这两个词后来直接成了文档第 1 节的骨架。

### 3. 沿链推进，抓三种边界

| 边界 | 在这个项目里的位置 |
| --- | --- |
| 决策 / 副作用 | `Orchestrator.dispatchOnce` 只产出 events + effects |
| 持久化事务 | `EventSink.commitCommand` 一次写事件、投影、回执、outbox |
| 异步接手 | `EffectWorker.runDaemon` 认领 outbox 里的 effect |

找到 `orchestration_v2_effect_outbox` 这张表时，就可以确定这条链是
「先记录再执行」，因此接口成功不等于回合完成。这个结论后来写成易错点第一条。

### 4. 记锚点并当场验证

每条都当场查，不用记忆：

```bash
sed -n '763p' apps/server/src/orchestration-v2/EventSink.ts
grep -n 'const commitCommandEffect' apps/server/src/orchestration-v2/EventSink.ts
```

这一条的最终写法是：`orchestration-v2/EventSink.ts:763`（`commitCommand`）。

### 5. 写文档

按模板 11 节写完。实际写作中的两次调整：

- 原计划把「客户端接续」并入完成节，写完发现游标语义太独立，拆成独立一节。
- 易错点从 5 条扩到 8 条，因为「`run.status === "completed"` 其实不出现」这一条
  需要单独解释。

### 6. 命名

初版叫 `source-map.md`，被指出是体裁名。改为
`startup-to-codex-turn-completion.md`，直接对应四段流程。

### 7. 挂 catalog

在条目 README 加「本地笔记」小节，未动顶部元信息。

### 8. 校验

```bash
python3 Reference/check-index.py --catalog
python3 .agents/skills/architecture-and-engineering/reference-flow-walkthrough/scripts/verify-anchors.py \
  Reference/catalog/agent-runtimes/t3code/startup-to-codex-turn-completion.md \
  --root Reference/agent-runtimes/t3code \
  --base apps/server/src --base packages
```

## 校验脚本抓出的真实问题

这一步不是走过场。第一遍跑出 2 个硬错误和一批位置提示：

| 问题 | 性质 | 处理 |
| --- | --- | --- |
| 把「`HttpRouter.add` 三行路由」误写成单行表达式 | 符号与源码字面不符 | 改指 `:3583` 的 `HttpRouter.add`，并说明它注册 `"/ws"` |
| `turn/start` 那处符号漏了参数 | 与源码字面不符 | 只写 `client.request` 发 `turn/start`，不臆造完整实参 |
| `finalizeRootRun` 那节 | 行号偏 3 行 | 改指 `:1963`（调用）/ `:1267`（定义） |
| 7 处偏移 1~29 行 | 多行表达式的符号落在邻行 | 逐条按实际行号修正 |

最终 0 条提示。这比自己目视检查可靠，因为目视会漏掉「符号存在但写法不同」这类问题。

## 可复用的判断

- 遇到 `outbox` / `receipt` / `pending` 这类表名，几乎一定是「先记录后执行」，
  值得在文档里单独说明返回值语义。
- 状态写入处才是权威。`run.status` 在读取处判断很多次，但只有
  `RunExecutionService.writeFinalRunEvents` 决定它到底写成什么。
- 同一个符号出现多次时，校验脚本要报「最近的一处」，否则提示会误导。
  这个坑在本次实现中实际踩到过。

## 耗时结构

| 阶段 | 大致占比 |
| --- | --- |
| 找入口与建立心智模型 | 20% |
| 沿链读代码并记锚点 | 45% |
| 写文档 | 20% |
| 校验与修正 | 15% |

校验占比不低，但它把「看起来对」变成「可以证明对」。
