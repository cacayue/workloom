# 一｜先知道哪些规则真的进入了模型

## 依据（2026-12-14 核对）

- [OpenAI 发布说明](https://openai.com/index/introducing-gpt-6-3-astra/)强调端到端解决问题与协作。能力介绍不等于已经在本宿主开启相应能力。
- [GPT-6.3 官方提示指南](https://developers.openai.com/api/docs/guides/latest-model.md#prompting-best-practices)：保留项目依赖的格式、设计和规范，从原提示逐项删减泛化要求；用实际推理设置复跑同一任务。允许根据证据修正判断、尝试等效路径、完成未阻塞部分。改变交付结果前征求同意。进度按使用环境约定，不复制示例里的固定时间。
- [Codex Skill 规范](https://learn.chatgpt.com/docs/build-skills)：初始以名字、描述和路径帮助发现，选用后才加载正文。描述可能被截短，关键动作和边界前置。显式选择与自动匹配分别检查。不能把 Codex 规则套给所有宿主。
- [长任务与持久模式](https://learn.chatgpt.com/docs/whats-new/gpt-63-astra)是可选能力，可能提高消耗。方案不把长运行、音视频、多代理或特定推理档作为启动前提。迁移模型与改提示分开评估。
- [OpenAI 工程实践](https://openai.com/index/harness-engineering/)可借鉴工作树隔离和可查询反馈；并不要求采用某个日志栈。下文的具体分层、样本与采用条件均为 Workloom 提案。

## 本地基线与责任边界

| 入口 | 现有事实 | 要验证的风险 |
|---|---|---|
| AGENTS.md、.agents/skills/README.md、SKILLS_INDEX.md | 轨道不明才 flow；允许点名、直修、纯问答直接进入 | build 正文无条件要求 flow；记录它是否带来新信息 |
| .agents/skills/{plan,build,debug,verify,evolve}/SKILL.md | 五处重复转交规则，结构化交接仅在阻塞等情形要求 | 不把条件交接误判为每轮强制；先量实际加载量 |
| scripts/sync-skills.mts:118–161 | 本轮 pnpm skills:check 通过，14 项、5 个根动词、2 类子目录 | 只证明目录、链接和静态路由样本，不能证明模型选用 |
| scripts/skill-invocation.mts:47、scripts/workloom-router.mts:69 | 文本分类参与目录检查和可选路由。对“制定一个详细的改造计划，先不要开发。”单独调用 classifySkillRequest（空目录样本，默认非直修），read_only=false | 只是分类信号漏识别，不能推断真实宿主越权；用完整目录复核调用方，不靠添加同义词充当权限系统 |
| apps/server/src/providers/codex/_internal/composer.ts:47–61 | Workloom 候选从 cwd 与用户根递归、有预算、同名先到优先，不跟随符号链接 | 与原生 Codex 父目录、链接规则分别核对；这与当前 T3 宿主直接加载是两条路径 |
| docs/architecture/02-runtime-and-providers.md:169 起 | 不同驱动的目录深度、来源和采用凭据不同 | 实例、cwd 和工作树必须对应，不能用目录可见代替采用 |
| docs/work/skills-unix-5verbs-reshape.md、m1.7-unix-scripts.md（同目录） | #295、#349 已完成；脚本验收有明确覆盖范围 | 不重复重构命令，不借原验收证明新方案 |

## 未来执行时的第一份产物

用同一批无敏感请求记录：原始目标、明确禁止项、宿主/实例、工作目录、模型与推理设置、可见工具、候选来源、已加载正文、首个能改变判断的动作、结果与证据。未知字段记未知，不要求内部推理记录。项目指令、用户指令、宿主注入各列一栏，只处理项目可控部分。

将规则分为权限/硬门禁、产品与接口不变量、领域事实、经验路径、历史补丁。每项记保护的失败、现有执行者和删改后检查；找不到归属先核对，不凭感觉删除。若没有可比较基线，只交付静态分析，不宣称模型表现提高。
