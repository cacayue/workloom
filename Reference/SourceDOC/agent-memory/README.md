# Agent Memory｜从认知分类到工程实践

Pinkman1893 · LINUX DO · 2026-12-24 采集。按首帖整理，保留文章配图。站内往期推荐不计入引用。

## 同一段经历，什么时候该再用？

[上篇 · 理论](01.md) 从用途区分四类记忆。以一次构建失败为例：眼前的日志属于工作记忆；某次失败和修复经过属于情景记忆；从多次故障确认的版本约束属于语义记忆；可复用的排查步骤属于程序性记忆。压缩、卸载与隔离解决本轮放什么，不自动决定哪些经验应长期有效。

[下篇 · 工程](02.md) 把这个例子继续往前推：写入时保留适用版本和原始证据，存储时标明项目，维护时让旧结论失效，检索时先核项目与版本。若版本约束已写进仓库，下一次应先查仓库，记忆只需指向当初为什么做这个决定。

[读者讨论 · aeo 第 21 楼](21.md) 提出一套底座能否兼顾编程和个人助手。两者可以共享存储，却需要不同的读取默认值：调试优先定位当前代码和原始错误，个人助手更需要确认偏好是否仍有效。讨论表是读者观点，不是作者的实验结论。

## 按问题阅读

- **该记什么？** 02、06 对照分类方法，01、05 看记忆怎样改变下一次行动。
- **怎样节省窗口？** 07、14、15、17 对照不同操作。需要精确复查时，保留原始文件路径比只留下摘要更可靠。
- **怎么处理纠正？** 对读 33 与 40。先判断新旧说法是否属于同一对象、同一时间和同一范围，再决定覆盖还是保留历史。
- **怎么验证收益？** 先用 32 的文件搜索作为基线，再用 37–39 分测找回、更新、拒答和遗忘。固定模型、工具预算与评分方法后再比较。

## 引用与延伸阅读

编号按正文首次出现排列。论文保存 PDF，网页为正文文本快照，非整站镜像。09 需验证，32 仅有原文阅读笔记；27、42 共用现行官方文档，13、41 共用同一正文。上篇 Anthropic 旧地址归并到现址。

### 01 · Generative Agents

上下篇 · [原链接](https://arxiv.org/abs/2304.03442) · [PDF](sources/01.pdf)

模拟居民先记录观察，再按相关性、近因和重要性取回经历；反思把分散观察变成可用于规划的判断。

### 02 · CoALA

上篇 · [原链接](https://arxiv.org/abs/2309.02427) · [PDF](sources/02.pdf)

用工作、情景、语义、程序四类记忆描述智能体如何决策；检索与学习是内部动作，执行环境操作是外部动作。

### 03 · 深入理解 AI Agent

上篇 · [原链接](https://bojieli.github.io/ai-agent-book/) · [正文](sources/03.md)

全书入口。把记忆放回模型、上下文、工具与执行循环中，先定位需要改善的环节。

### 04 · LangChain

上篇 · [原链接](https://www.langchain.com/) · [正文](sources/04.md)

产品入口。框架负责组织执行，具体的线程状态与跨线程存储见 13、21。

### 05 · MemGPT

上下篇 · [原链接](https://arxiv.org/abs/2310.08560) · [PDF](sources/05.pdf)

主上下文容纳当前工作，历史对话与归档分开存取。模型通过函数主动换入资料，因此检索会消耗推理轮次。

### 06 · Memory in the Age of AI Agents

上篇 · [原链接](https://arxiv.org/abs/2512.13564) · [PDF](sources/06.pdf)

按形态、功能、动态过程三条轴整理研究。文件描述载体，情景描述用途，更新描述过程，三者可以同时成立。

### 07 · Anthropic 上下文工程

上下篇 · [原链接](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) · [正文](sources/07.md)

用最少但足够的高信号材料支持下一步行动；长任务可压缩历史、另存笔记，或让子任务只交回结论。

### 08 · Lilian Weng

上篇 · [原链接](https://lilianweng.github.io/posts/2023-06-23-agent/) · [正文](sources/08.md)

从规划、记忆和工具使用拆解自主智能体。向量检索能找回相似经历，能否纠错还取决于反馈与反思。

### 09 · 微信 · AI Agent 记忆系统：从短期到长期的技术架构与实践

上篇 · [原链接](https://mp.weixin.qq.com/s?__biz=MzUzNzYxNjAzMg==&mid=2247581134&idx=1&sn=e8a0360bb1c883122a32da479b4895d7)

访问要求微信验证，只有书目信息，未提炼正文。

### 10 · ThinkingAI

上篇 · [原链接](https://www.thinkingai.cn/blog/what-is-agent-memory-system/) · [正文](sources/10.md)

企业案例从重复交代口径切入：把当前会话状态与跨会话规则分开，验收时看下次任务能否沿用正确口径。

### 11 · Levelop

上篇 · [原链接](https://levelop.dev/blog/agentic-memory-llm-agents-explained) · [正文](sources/11.md)

跨会话连续性依赖外部保存和再次加载；扩大单次窗口不能决定下一次会话该带入什么。

### 12 · FuturePicker

上篇 · [原链接](https://futurepicker.com/ai-agent-memory-stack-letta-mem0-zep-2026/) · [正文](sources/12.md)

从部署边界比较三条路线：状态由智能体管理、独立服务抽取事实、图谱追踪关系变更。选型先看谁负责更新。

### 13 · LangChain Memory

上篇 · [原链接](https://docs.langchain.com/oss/python/concepts/memory) · [正文](sources/13.md)

线程内用状态和检查点续接；跨线程用命名空间组织长期资料。热路径写入可马上读取，后台写入存在延迟。

### 14 · LangChain 上下文工程

上篇 · [原链接](https://www.langchain.com/blog/context-engineering-for-agents) · [正文](sources/14.md)

写出、选择、压缩、隔离分别处理暂存、取回、缩减和分工；先判断问题是缺资料还是噪声太多。

### 15 · Deep Agents

上篇 · [原链接](https://www.langchain.com/blog/context-management-for-deepagents) · [正文](sources/15.md)

大工具结果和长输入可卸载到文件，历史接近预算时再做摘要。保留文件位置才能找回被压缩的细节。

### 16 · RAG

上篇 · [原链接](https://arxiv.org/abs/2005.11401) · [PDF](sources/16.pdf)

生成器结合参数知识与检索文档作答。原论文还训练检索器，不能从“问答时只读”推出所有 RAG 系统都没有索引更新。

### 17 · Manus

上下篇 · [原链接](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus) · [正文](sources/17.md)

保持提示前缀稳定以复用缓存；把可恢复内容移到文件系统，保留能再次定位它的线索。

### 18 · APA · Memory

下篇 · [原链接](https://dictionary.apa.org/memory) · [正文](sources/18.md)

定义强调保留过去信息或经验表征的能力，不限定保留介质。

### 19 · OpenStax 8.1

下篇 · [原链接](https://openstax.org/books/psychology-2e/pages/8-1-how-memory-functions) · [正文](sources/19.md)

编码、存储、提取是不同过程。回答失败可能源于最初没有编码，也可能只是当前提取线索不足。

### 20 · Mem0 Quickstart

下篇 · [原链接](https://docs.mem0.ai/platform/quickstart) · [正文](sources/20.md)

按用户写入对话再搜索；异步提交时需区分请求已受理与记忆已可检索。

### 21 · LangGraph Stores

下篇 · [原链接](https://docs.langchain.com/oss/python/langgraph/stores) · [正文](sources/21.md)

命名空间定位一组记录，键定位单条记录；列举、按键读取与语义搜索解决不同问题。

### 22 · Claude Memory Tool

下篇 · [原链接](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool) · [正文](sources/22.md)

模型发起文件操作，客户端负责持久化和路径限制。工具声明本身不提供存储隔离。

### 23 · Zep Retrieving Context

下篇 · [原链接](https://help.getzep.com/v4/retrieving-context) · [正文](sources/23.md)

把筛选后的事实作为随轮次更新的参考材料，放在当前问题附近；不要把第三方内容提升为系统规则。

### 24 · Claude Code

下篇 · [原链接](https://code.claude.com/docs/en/memory) · [正文](sources/24.md)

人工项目指令与自动笔记职责不同。入口文件保持精简，主题细节按需读取，避免每次启动装入全部历史。

### 25 · Claude Context Editing

下篇 · [原链接](https://platform.claude.com/docs/en/build-with-claude/context-editing) · [正文](sources/25.md)

工具结果清理和思考块清理分别配置；清理前应把继续任务所需的关键结果另存。

### 26 · Letta 文档入口

下篇 · [原链接](https://docs.letta.com/) · [正文](sources/26.md)

先区分有持久身份的 Agent 与一次对话，再查其可共享的记忆块和后台管理方式。

### 27 · Letta Memory

下篇 · [原链接](https://docs.letta.com/configuration/memory) · [现行文档](sources/27.md)

当前文档区分常驻块、按需读取的 MemFS 与后台整理；对话切换不等于更换智能体。

### 28 · Mem0 文档入口

下篇 · [原链接](https://docs.mem0.ai/) · [正文](sources/28.md)

独立记忆层将提取、保存和检索封装为服务；具体写入时序看 20，算法看 33。

### 29 · Zep 产品入口

下篇 · [原链接](https://www.getzep.com/) · [正文](sources/29.md)

把不断变化的用户与业务关系组织成可检索的上下文；产品介绍与底层图引擎的能力边界应分开看。

### 30 · Graphiti

下篇 · [原链接](https://github.com/getzep/graphiti) · [正文](sources/30.md)

按事件增量构图，保留关系的时间信息；混合检索结合文本、向量与图邻接，适合追问某时刻的关系。

### 31 · Hermes

下篇 · [原链接](https://hermes-agent.nousresearch.com/docs/user-guide/features/memory) · [正文](sources/31.md)

有限容量的用户画像和智能体笔记形成会话快照；详细历史另行搜索，避免每次加载完整记录。

### 32 · Letta 文件检索实验

下篇 · [原链接](https://www.letta.com/blog/benchmarking-ai-agent-memory)

GPT-4o mini 在 LoCoMo 上报告 74.0%。工具规则要求先查文件，可多次搜索，最后调用答题工具。该结果支持设立文件基线，不能单独证明文件优于图谱。

### 33 · Mem0 论文

下篇 · [原链接](https://arxiv.org/abs/2504.19413) · [PDF](sources/33.pdf)

从近期消息和摘要中抽取候选事实，与相近旧记录比对后决定增改删或保持；图变体额外表示实体关系。

### 34 · Today AI

下篇 · [原链接](https://todayai.cn/) · [正文](sources/34.md)

首页展示旅行、健康、学习等使用场景。关于记忆界面的体验来自下篇作者截图，首页不能证明内部实现。

### 35 · ChatGPT 记忆控制

下篇 · [原链接](https://openai.com/index/memory-and-new-controls-for-chatgpt/) · [正文](sources/35.md)

区分已保存记忆和聊天记录。用户管理时要明确删除的是哪一份信息，以及后续是否还会引用。

### 36 · ChatGPT Dreaming

下篇 · [原链接](https://openai.com/index/chatgpt-memory-dreaming) · [正文](sources/36.md)

后台综合历史对话，持续调整对用户的理解；检索时要判断旧事件现在是否仍有帮助，用户可以纠正摘要。

### 37 · LoCoMo

下篇 · [原链接](https://arxiv.org/abs/2402.17753) · [PDF](sources/37.pdf)

长跨度多会话对话配合事件与问答，检验跨轮找回和时间推理；注意区分问答、事件总结和对话生成。

### 38 · LongMemEval

下篇 · [原链接](https://arxiv.org/abs/2410.10813) · [PDF](sources/38.pdf)

分开考察抽取、跨会话推理、时间推理、更新和拒答。旧答案仍能搜到时，系统也应识别它已过期。

### 39 · MemoryAgentBench

下篇 · [原链接](https://arxiv.org/abs/2507.05257) · [PDF](sources/39.pdf)

逐批输入新信息，检验准确检索、测试时学习、长程理解和选择性遗忘；适合暴露持续更新造成的退化。

### 40 · Zep 论文

下篇 · [原链接](https://arxiv.org/abs/2501.13956) · [PDF](sources/40.pdf)

分别记录事实何时成立、系统何时获知。旧边失效后仍可用于历史查询，纠正过去和描述当下可以并存。

### 41 · LangGraph Memory

下篇 · [原链接](https://docs.langchain.com/oss/python/langgraph/memory) · [正文](sources/13.md)

该旧入口当前与 13 返回相同内容。按线程恢复状态与跨线程共享事实需要不同的存储边界。

### 42 · Letta Sleep-time

下篇 · [原链接](https://docs.letta.com/guides/agents/architectures/sleeptime) · [现行文档](sources/27.md)

旧页现指向 Memory & dreaming。后台整理可减少前台负担，但下一轮读取前需考虑整理是否完成。

### 43 · Zep 对评测的质疑

下篇 · [原链接](https://www.getzep.com/blog/lies-damn-lies-statistics-is-mem0-really-sota-in-agent-memory/) · [正文](sources/43.md)

复核对照实验时查模型、提示、输入历史、评分器及题目范围；厂商对另一套实验的批评也需独立复现。

### 44 · A-MEM

下篇 · [原链接](https://arxiv.org/abs/2502.12110) · [PDF](sources/44.pdf)

新笔记带关键词、标签和上下文，通过关联已有笔记形成网络，并可反向修订旧笔记的描述。

### 45 · MemOS

下篇 · [原链接](https://arxiv.org/abs/2507.03724) · [PDF](sources/45.pdf)

把不同形态的记忆抽象为可管理单元，统一讨论调度、迁移和版本管理，重点在跨载体治理。

### 46 · HippoRAG

下篇 · [原链接](https://arxiv.org/abs/2405.14831) · [PDF](sources/46.pdf)

把文档实体关系构成图，用个性化 PageRank 扩散查询线索，连接单段相似度搜索容易遗漏的多跳证据。

### 47 · MemoryBank

下篇 · [原链接](https://arxiv.org/abs/2305.10250) · [PDF](sources/47.pdf)

结合对话摘要、用户画像与受时间和强化影响的遗忘机制；低频但关键的约束不宜仅靠访问频次保留。

