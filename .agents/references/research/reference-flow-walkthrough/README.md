---
name: architecture::reference-flow-walkthrough
description: '按需求分析参考项目源码的端到端流程，并把导读落档到 Reference/catalog。Use when the user asks to trace a source flow (启动到完成、请求到响应、事件到投影), build a code reading route for a Reference project, map a call chain to file:line anchors, or write a walkthrough doc into Reference/catalog with a semantic filename. Covers 源码流程分析、调用链定位、阅读路线、链路导读、落档命名、行号校验。Do not use for ordinary feature implementation or for editing upstream source.'
argument-hint: '目标项目与流程，例如：t3code 从服务启动到 Codex 回合完成'
---

# 参考项目源码流程分析与落档

## 这个技能产出什么

一份可跟读的流程导读文档，写入 `Reference/catalog/<领域>/<项目>/`，
并用内容语义命名。文档把「某个流程」拆成有顺序的阶段，每阶段给出
`文件:行号（符号名）` 锚点，最后附阅读顺序、易错点与范围限制。

不产出：对上游源码的修改、对运行行为的断言、对许可证的判断。

## 何时使用

- 用户说「这个项目的某条链路怎么走的」「从 X 到 Y 的代码在哪里」
- 需要为参考项目建立阅读路线，供后续设计借鉴
- 已有分析结论，需要落成仓库内可检索的文档
- 需要核对文档里的行号是否仍然成立

## 何时不用

- 要改上游代码：参考项目只读。
- 只是读一个文件回答问题：直接读，不必建文档。
- 要评估能否运行、性能如何：需要实际运行，本技能只做静态阅读。

## 前置约束

先读这三处，再动手：

1. 根 `AGENTS.md` 与目标领域的 `Reference/AGENTS.md`。
2. 目标项目的 catalog 条目 `Reference/catalog/<领域>/<项目>/README.md`，确认参考提交。
3. 上游自己的 `AGENTS.md`（若存在）。上游规则只在该项目内生效。

确认 `git -C <源码目录> log -1 --format='%H %s'` 与 catalog 记录的参考提交一致。
不一致时先在文档里写明实际提交，不要沿用旧值。

## 流程

### 1. 锚定范围

用一句话写下要跟的流程，必须有两个端点。例如：

```
服务启动 → 对话完成
HTTP 请求 → 投影可见
消息提交 → Provider 进程被调用
```

端点模糊就先问。范围过宽时拆成第一段可验证的子链。

### 2. 找入口，不找全貌

从上到下找四类位置，不必读完整文件：

| 要找的 | 找法 |
| --- | --- |
| 进程入口 | `bin.ts`、`main`、`entrypoint`、`package.json` 的 `bin`/`scripts` |
| 装配根 | `Layer`、`container`、`bootstrap`、`server.ts` 里的 `serve`/`start` |
| 对外边界 | 路由、RPC 方法名表、导出接口定义 |
| 领域核心 | 与流程同名的目录：`orchestration`、`runtime`、`session` |

先看项目自带文档（`docs/internals/`、`docs/architecture/`、`ARCHITECTURE.md`），
它通常已经给出分层与不变量。把文档里的词直接用于后面的实体表。

### 3. 沿调用链推进，标注三处边界

每进入一层，只记录：入口函数、关键判断、跳转去向。三种边界必须显式找出来，
它们通常也是该流程最值得借鉴的地方：

- **决策与副作用的分界**：哪里只算不改，哪里才真的调用外部。
- **持久化事务的分界**：哪些写入是同一事务，提交后才发生什么。
- **异步边界**：哪些工作由另一个 worker/队列/事件循环接手。

如果找到了 outbox、inbox、queue、receipt 之类的表或服务，说明这条链是
「先记录意图，再执行」。这一点要在文档里点明，因为它决定了「接口成功」的语义。

### 4. 记录锚点

边读边记，格式固定：

```
文件相对路径:行号（符号名）
```

规则：行号必须当场用 `grep -n` 或 `sed -n` 验证，不凭记忆、不估算。
符号名是稳定身份，行号只是提示。详见 [锚点规范](references/anchoring.md)。
### 5. 写文档

按 [文档模板](references/doc-template.md) 组织。核心是让读者能
「按顺序读」，而不是「读完所有」。

写作口径：

- 每个阶段一张小表：环节 / 位置。表格比长句更耐改。
- 解释语义差异时给出判据，例如「正常完成持久化为 `waiting`」要引到具体行。
- 易错点单独成节，每条给出依据。这一节往往比正文更有用。
- 结尾写范围与限制：未运行、未核对发行版、未评估许可。

### 6. 语义命名

文件名要回答「这篇讲什么流程」，不回答「这是什么体裁」。

| 不要用 | 原因 |
| --- | --- |
| `source-map.md` | 体裁名，换个项目也成立 |
| `notes.md`、`analysis.md` | 无法从名字判断内容 |
| `README2.md` | 与目录约定冲突 |

推荐形态：`<起点>-to-<终点>.md`，或 `<子领域>-<流程>.md`。例如：

```
startup-to-codex-turn-completion.md
request-to-projection.md
thread-lifecycle.md
```

改名时同步更新同目录 `README.md` 里的链接，并全仓搜索残留引用。

### 7. 挂到 catalog 条目

在该项目 catalog 的 `README.md` 增加一个小节，链接到实际文件名：

```markdown
## 本地笔记

- [核心链路导读](<实际文件名>)：一句话说明覆盖的流程与用途。
```

上面 `<实际文件名>` 要替换成真实文件名（如 `startup-to-codex-turn-completion.md`），
不是占位符本身。

不要改动条目顶部的元信息。`check-index.mts` 会校验
`参考提交：` + 40 位十六进制，改坏了会直接失败。

### 8. 校验

从仓库根运行：

```bash
node Reference/check-index.mts --catalog
```

本地源码齐全时再跑严格模式：

```bash
node Reference/check-index.mts
```

再用 [校验锚点](scripts/verify-anchors.mts) 扫一遍文档里的行号：

```bash
node .agents/references/research/reference-flow-walkthrough/scripts/verify-anchors.mts \
  Reference/catalog/<领域>/<项目>/<文件名>.md \
  --root Reference/<领域>/<项目> \
  --base apps/server/src
```

短文件名（如 `Orchestrator.ts`）会被脚本按文件名回退解析，并在输出里汇总提示。
同名文件无法唯一判定时它直接失败，要求写全相对路径。

改动脚本后跑一遍回归测试：

```bash
node --test .agents/references/research/reference-flow-walkthrough/scripts/verify-anchors.test.mts
```

两点必须知道：

- `check-index.mts` 只检查 `catalog/**/README.md` 里的链接。**非 README 文档的链接不会自动校验**，要自己确认。
- 严格模式会报出「目录未登记」等问题。若这些在你改动前就存在，如实报告并说明与本次无关，不要顺手改索引。

## 判断准则

- 找不到调用链时，先找「谁调用了它」，用 `grep -rn "符号名"` 反向定位，比顺着猜快。
- 一行代码有多种解读时，看类型定义（`packages/contracts`、`schema`、`type`）而不是看调用处。
- 状态字段的含义要以「写入处」为准，不以「读取处的 if 判断」为准。
- 文档里出现两次以上的同一结论，说明该抽成表格或单独一节。
- 拿不准是否属于核心时，问一句：删掉它，这条流程还能不能跑完。

## 反模式

- 先写文档再补行号。行号会飘。
- 把上游 `docs/` 的内容整段搬过来。要重写成本仓可读的路径，并指回原文。
- 把推断写成事实。没有证据的写「未核对」或「推测」。
- 为了让表格整齐而删掉关键分支。宁可多一行。
- 修改上游文件让文档更好引。只读。

## 附带资料

- [文档模板](references/doc-template.md)：11 节骨架与各节取舍。
- [锚点规范](references/anchoring.md)：路径、行号、符号的写法与验证。
- [实战示例](references/worked-example.md)：t3code 一次完整执行，含校验抓出的真实问题。
- [校验脚本](scripts/verify-anchors.mts)：批量检查文件存在、行号范围、符号吻合。
