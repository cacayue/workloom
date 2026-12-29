# Super-Agent 怎样接住中途改口？

设计参考 02 · 2026-12-29 整理 · [上一篇：人离开两小时，回来该接手什么](01-attention-and-loops.md)

> 这个修复先别合，评审照常。另一个功能继续。

假设 A 修复重启后丢失模型选择的问题，B 评审 A 的补丁，C 在做无关功能。用户只说一次，A 的合并就应暂停，B 和 C 仍能推进。这个场景能检验三件事：**消息找没找对人、原来的决定变没变、实际动作停没停。**

以下三张图来自本次讨论。[cxuan 的 LINUX DO 主帖](https://linux.do/t/topic/3109398)（2026-11-02）用它们解释架构思路。具体设计可以对照 [DeepSeek 设计文中文转载](https://vigenz.com/posts/deepseek-superagent-zh-full/)。[DeepSeek 公开原型](https://github.com/deepseek-ai/dsh-superagent-prototype/tree/8c32a9dc5d72c033816c6a8110b37f40cf94fba4)面向一个 GitHub 仓库，可接入飞书，作者明确说明它与内部版本和设计文存在差别。下面用原型文档核对机制，开头的场景是建议的验收题。

## 图一：系统一直在线，人的决定能一直有效吗？

![Super-agent 五个模块：双层架构、事件驱动、多信道交互、存算分离和 Watchdog](images/super-agent-overview.png)

| 设计文中的机制 | 放到“先别合”的场景里 |
| --- | --- |
| 双层架构 | Router 负责接话和分派，Worker 做具体工作。A 忙时，用户仍有地方补充决定。 |
| 事件驱动 | 人的留言和检查完成都会产生事件。检查通过只说明检查结果，不能替人撤销暂停。 |
| 多信道与异步执行 | 多信道让人能在原处追问；耗时工具在后台执行，才使接收新话不必等旧命令跑完。 |
| 计算、状态与环境分离 | 换会话后还能找回暂停的依据。若验证依赖某台离线的设备，仍要等设备可用。 |
| Watchdog（看门狗） | 观察工作有没有进展。等待人解除暂停是正常状态，不能按故障自动重试合并。 |

[设计文第 2–6 节](https://vigenz.com/posts/deepseek-superagent-zh-full/)解释这些机制。右列是对场景的推演；“能收到消息”和“已阻止合并”要分别检查。

## 图二：第一次派工之后，追问不必次次经过 Router

![Router 将修复、代码评审、功能开发分别分给三个 Worker](images/router-tasks.png)

这棵树适合解释首次分派。A、B、C 代表这次工作的分工，不必长期固定成三个岗位。读[原型的领域模型](https://github.com/deepseek-ai/dsh-superagent-prototype/blob/8c32a9dc5d72c033816c6a8110b37f40cf94fba4/docs/001-domain.md)时，区分以下几件事更有用：

- **消息从哪里来。** 一次事件是 Trigger；来源把一串事件归到 Thread，例如一个 PR 下的讨论。不同渠道谈到同一个词，不足以认定是同一件工作。
- **哪些工作需要知道。** 订阅（Subscription）把话题和工单（Ticket）连起来。修复和评审可以同时关注同一个 PR；修复工单也可以同时关注最初的反馈和 PR。后续消息直接送达相关工单。
- **每件事获准做什么。** 每张工单都有创建时的授权范围（Mandate）。订阅带来信息，不附加权限。超出范围的请求交回重新判断，需要扩大范围时另建工单。
- **眼下由谁执行。** Assignment 记录工单与执行者的这一次绑定。一张工单可以先后换执行者；执行会话结束，不足以判断工作是否结束。

[第 127 楼的例子](https://linux.do/t/topic/3109398?page=7)很能说明区别：原任务是抖音登录，群里有人提议再加 Google 登录。即使在原讨论串里，原执行者也只获得了新信息。假设后来两项都获批，仍需统一“同一人用两种方式登录是否进入同一账户”这条产品规则。各自的登录测试都通过，也验证不了这个跨功能约定。

进一步核对：[原型的订阅与授权](https://github.com/deepseek-ai/dsh-superagent-prototype/blob/8c32a9dc5d72c033816c6a8110b37f40cf94fba4/docs/002-authorization.md) · [派工时如何判断明确指向](https://github.com/deepseek-ai/dsh-superagent-prototype/blob/8c32a9dc5d72c033816c6a8110b37f40cf94fba4/prompts/dispatch.md)

## 图三：把执行上下文分开，别把原话丢了

![Router 接收、分派并记住全局，Worker 用独立上下文执行并汇报](images/router-and-worker.png)

图里“记住全局”容易被理解成让 Router 持续改写所有人的需求。[原型的角色规则](https://github.com/deepseek-ai/dsh-superagent-prototype/blob/8c32a9dc5d72c033816c6a8110b37f40cf94fba4/docs/004-prompts.md#L77-L86)反而限制派工备注最多 30 个词，由执行者读原始材料、实施和验证。派工时不代加方案或验收口径。

设计文把常用内容直接放进当前上下文（Inline），把大段材料留在外部供按需回查（Spill）。这能减少窗口占用，不能保证摘要没有误读。比如把“先别合，评审照常”缩成“暂停任务”，B 就会白等。**值得保留的是原话、它指向的对象、受影响的动作和后来的更正。**

## 用实际状态检验一句“先别合”

[原型的全局暂停说明](https://github.com/deepseek-ai/dsh-superagent-prototype/blob/8c32a9dc5d72c033816c6a8110b37f40cf94fba4/docs/003-execution.md#pause-processing)写明：暂停处理会停止派发和输入投递，但不会中断正在执行的那一轮。全局暂停可能拖住 B、C 的下一步，也未必叫得停 A 已经发出的操作。

下表是给 Workloom 讨论的检查方法，不能据此认定原型已经做到：

| 对象 | 什么结果能证明决定已生效 |
| --- | --- |
| A 的合并 | 查看目标分支和合并队列。若启用了自动合并，确认已取消或被阻止；若已合入，报告实际结果，单独处理是否回退。 |
| B 的评审 | 仍能完成，结论附上所评审的版本。若 A 又改了代码，旧结论只对旧版有效。 |
| C 的功能 | 不依赖 A 的部分继续进行，不必再问一次能否继续。 |
| 后续恢复 | 检查通过、程序重启、换执行者都不能解除人的暂停。只有相应负责人恢复授权后，才能对当前版本重新判断。 |

## 双层设计究竟比什么快？

[第 126 楼](https://linux.do/t/topic/3109398?page=7)质疑对照组不够强。[设计文第 7.1 节（双语转载）](https://aipaper.jasonlin.tech/p/deepseek-super-agent/)给出了四组数据：每种配置跑 5 轮，每轮约 300 条消息，其中约 20 条是工作请求。编码用只消耗时间的工具模拟。下表从收到请求计到给出结果，最后一列是所有会话一轮读取的缓存量。

| 配置 | 中位耗时（分钟） | P95 耗时（分钟） | 缓存读取（百万 token） |
| --- | ---: | ---: | ---: |
| 单会话可委派，中性提示 | 20.4 | 29.5 | 6.1 |
| 单会话可委派，提示优先委派 | 13.8 | 29.0 | 10.8 |
| 双层，关闭订阅直通 | 12.6 | 15.5 | 31.8 |
| 双层，开启订阅直通 | 12.4 | 15.7 | 23.2 |

单会话即使有委派工具，也可能不委派。优先委派时中位数已接近双层方案，慢的那部分请求仍等得更久。只比较双层的两组，开启直通后缓存读取量较低，P95 却没有缩短。实验给了调度分工的依据，没有测代码质量、人花了多少分钟或长期维护成本。

**选型判断。** 工作已经归入明确工单时，先和 [Symphony 的工单调度方式](https://github.com/openai/symphony/blob/be10a1b79df723d6d7612b5651c8522704dafb2e/SPEC.md)比较。若麻烦主要来自跨渠道追问和中途改口，再看 Router 能否省去人工转述。两种做法都用开头那句话检验：用户要重复几次，暂停是否真的生效，无关工作有没有被误停。

[本地 DeepSeek 原型资料](../../catalog/agent-runtimes/dsh-superagent-prototype/README.md) · [本地 Symphony 资料](../../catalog/agent-runtimes/symphony/README.md) · [返回第一篇](01-attention-and-loops.md)
