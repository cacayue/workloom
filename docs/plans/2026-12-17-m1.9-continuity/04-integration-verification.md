# V1 · 用户能否把变化中的工作交付完成？

[总览](PLAN.md) · [SDD 验收包](verification/README.md) · [规格追踪矩阵](verification/07-traceability.md) · [A2 人工终审](../../milestones/A2.md)

**已确认方案 C：真实项目的隔离副本。已建 V1-A 与 V1-B 工作项，最终 V1 实机验收由主线程另派执行。** 用户只向主 Agent 说明一次变化，之后换模型、重开、交接，最终应得到符合最新要求的成果。不能靠验收者补讲历史、逐个通知成员或直接修正后台数据完成。

| 用户目标 | 从哪里开始 | 到哪里结束 |
| --- | --- | --- |
| [A 无 Plan 讨论](verification/02-research-journey.md) | 提出真实问题，邀请成员调研 | 只说“继续”后得出有来源、区分已决与未决的结论；没有擅自开发 |
| [B 授权后研发](verification/03-development-journey.md) | 人明确授权真实隔离项目研发 | 需求变更、局部暂停、自然交接、正式移责后，独立操作最终产品并打开实际成果 |
| [专项复验](verification/04-exception-scenarios.md) | 主旅程无法稳定触发的条件 | 逐项证明异常确实发生，以及用户能否恢复；普通成功路径不能替代 |

外部 CUA 操作全部用户入口，内部 Agent 自主组合工具。按[操作协议](verification/05-cua-protocol.md)区分产品交互与只读取证；按[判定标准](verification/06-evidence-and-verdict.md)记录同次业务事实。V1 不新增产品能力或 Desktop 断言套件。

V1 以 11 项规格、A1–A8、B1–B10 和 E01–E26 追踪。B7 后增加[跨阶段续接复验](verification/03-development-journey.md#跨阶段续接复验)，验证报告已读未采用、移交、重启与归档连续发生时仍能交付。单项结果不能代替同一次业务链路。

## 进入 A2 的条件

同一 Workloom 集成候选须贯通无 Plan 讨论、直接及按 Plan 研发交付、在途切换与移交、并行隔离与清理。逐项核对[完整矩阵](../../architecture/09-subagent-matrix.md)及[编排器完成条件](../../architecture/09-orchestrator.md#编排器完成条件)，包括 J1–J4。可复用同候选同条件证据；换候选明确差异并重验受影响路径。未覆盖项保留原反例、负责人和复验条件。

通过 V1 后由人在真实项目完成 A2 两条长路径，包括 M1.8 已明确移交 A2 的部分。各切片 UI 签字、V1 实机验证、A2 人工终审和发布授权分开。
