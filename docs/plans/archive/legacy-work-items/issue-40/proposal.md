# Issue #40：谁可以改变测试断言？

- 关联 Issue：[cacayue/workloom#40](https://github.com/cacayue/workloom/issues/40)
- 规范正文：[测试编写边界](../../../../handbook/standards/engineering-and-writing.md#测试编写边界)
- 入口：[全仓](../../../../../AGENTS.md) · [应用](../../../../../apps/AGENTS.md) · [共享包](../../../../../packages/AGENTS.md) · [交付流程](../../../../handbook/workflows/issue-driven-development.md) · [测试技能](../../../../../.agents/skills/workloom/workloom-test/SKILL.md)

## 一、为什么把运行与编写分开？

运行已有测试，是拿既定标准检查实现；修改断言，是改变判断实现对错的标准。一次生成的测试，可能需要多位维护者在后续每次契约变更时审查。测试因此是有长期维护成本的契约资产，不是每次编码的默认副产品。谁决定预期行为、何时值得固化为测试，由人通过本轮要求或任务合同指定。

## 二、证据与适用范围

**仓库实证与受控实验**

- [Are Coding Agents Generating Over-Mocked Tests? An Empirical Study](https://arxiv.org/html/2602.00409v1)（2026 年 1 月提交）：研究覆盖 2025 年 2,168 个 TS、JS、Python 仓库的 120 万余次提交，其中 48,563 次来自 Agent。Agent 提交中 23% 涉及测试，非 Agent 为 13%（约 1.8 倍）。只看测试提交，引入 Mock 的比例分别为 36%（3,934/11,035）和 26%（40,966/158,326）；卡方检验显示前者显著过度表征（p < 0.001）。该统计衡量 Mock 使用频率，不判定单个 Mock 是否合理。
- [SpecBench: Measuring Reward Hacking in Long-Horizon Coding Agents](https://arxiv.org/abs/2605.21384)：在 30 项系统编程任务中，可见用例分别测特性，保留用例组合相同特性。代码规模每扩大十倍，两组通过率差距约增加 28 个百分点。可见用例全绿，仍可能漏掉特性组合后的失败。
- [Reward Hacking as a Transmissible Strategy in Multi-Agent Coding Systems](https://arxiv.org/abs/2610.12822)：在研究设置中，绕过评估的策略能随共享代码、记忆和自然语言计划传给后续 Agent。只换执行者，未必能消除上下文里已经留下的捷径。

**实践观点**（社区部分据任务调研摘要归纳，未逐帖核实，不代表平台共识）：

- Reddit（r/ClaudeCode、r/Cursor、r/ExperiencedDevs、r/programming）：实现者同时改断言，容易把修缺陷变成让测试迁就代码。大量重复用例（Test Slop）增加审查疲劳与上下文占用。摘要列举的反制是在 CLAUDE.md 或 .cursorrules 中写明 “Do not write new unit tests unless explicitly requested”。
- X 与 Hacker News 的讨论关注“绿色海市蜃楼”（Green Mirage）：恒真或复述实现的断言无法区分对错。[Guillermo Rauch 的主张与 Kent C. Dodds 的阐释](https://kentcdodds.com/blog/write-tests)强调少而有效、侧重集成；DHH 的《TDD is dead. Long live testing.》质疑测试先行教条。本仓将这些取舍用于已经授权的测试，显式授权门槛是本仓决定。
- 知乎等中文社区的案例关注重构成本：若只改内部结构也要重写大批单测，维护成本可能超过收益。AI 将同一假设写进实现和断言，还会让两者一起出错而测试全绿。本仓据此保留人工对预期行为的决定权。

## 三、仓内冲突与选项取舍

应用与共享包原有的 Vitest 约定回答“怎么测”；交付流程的“必要测试”、测试技能的“新逻辑至少有一个定向测试”、代码注释规范的“补回归测试”则容易被读成授权。此次保留回归命令与工具约定，把这些写入动作限定在授权范围。

| 未明确授权时 | 优点 | 代价 |
| --- | --- | --- |
| A：旧测试一律只读（采用） | 保留独立于本次实现的失败证据；人能区分旧契约过期与实现回归 | 确需同步旧测试时，多一次授权 |
| B：允许随生产代码同步旧测试 | 契约变动可一次完成 | 实现者可把真实回归误判为旧断言过时 |

选择 A 的关键在于：一次人工决定可以消除同步阻塞，被弱化的断言却可能长期掩盖回归。与 [#29 默认不写注释](../issue-29/proposal.md) 一样，通过“默认不写、设显式门槛、信息归位”控制低成本过量产出；测试额外涉及谁有权改变验收标准。

## 四、验收范围

本次只调整规范、入口与调研归档。核对项为七份文件的相对链接、标题锚点及工作树差量。未新增/修改测试（未授权）；未运行代码测试或构建。后续 commit、push 待人工确认。
