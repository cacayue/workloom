# 追踪矩阵 · 从失败找到负责修复的能力

[业务规格](01-business-spec.md) · [A 讨论](02-research-journey.md) · [B 研发](03-development-journey.md) · [E 专项](04-exception-scenarios.md) · [架构矩阵](../../../architecture/09-subagent-matrix.md)

先看[交互判据](06-evidence-and-verdict.md)：B1 核开始与受理，B9 核首个可见页面与实际操作，B10 核 5 分钟滚动合并及历史。A1、A8 看只讨论的起止。下表是覆盖关系，不是用户操作顺序；J1–J4 是架构场景。

| 规格 | 主要归属 | 用户旅程 | 专项复验 | 架构关联 |
| --- | --- | --- | --- | --- |
| SPEC-01 | F1-A/B | A4、A7、B5 | E06、E07、E08、E20、E22、E26 | J1 |
| SPEC-02 | F1-C | A3、A4、A7、A8、B4 | E01、E02、E05、E21、E22 | J2 |
| SPEC-03 | F1-D | A6、A7 | E03、E04、E05 | J2、J3 |
| SPEC-04 | F1-E | A5 | E09、E26 | J1 |
| SPEC-05 | F2-A/B | A1、A2、B1、B2、B5 | E05、E08、E23 | J1、J2 |
| SPEC-06 | F2-C | A3、B3、B4 | E10、E11、E21、E22 | J1、J2 |
| SPEC-07 | F2-D | A8、B3、B8、B9、B10 | E15、E23 | J2、J4 |
| SPEC-08 | F3-A | B6 | E16、E17 | 自然交接，对照 J4 |
| SPEC-09 | F3-B/C | B7 | E11、E12、E13、E14、E19、E24、E25 | J4 |
| SPEC-10 | F3-D | B8 | E15、E19、E24 | J4 |
| SPEC-11 | F1–F3 | B2、B4、B7、B8、B10 | E06、E09、E17、E18、E20、E24、E25、E26 | J1、J4 |

收口时还须关联 M1.7、M1.8 全部适用矩阵项与候选证据，不能用本表替代既有矩阵。无 Plan 讨论看 A1–A8，直接开发看 B1、B9、B10，直接派发与按 Plan 派发的完整复验各走 B2、B3、B8–B10，在途切换和交接看 A4–A7、B4–B8，并行隔离和清理看 B2、E18。适用项经独立复验仍缺证时，列出缺口、负责人及复验条件。

[B7 后跨阶段复验](03-development-journey.md#跨阶段续接复验)对应 SPEC-05/07/09/10，串联 E19、E23、E24 与 B9、B10。E24 的删除分支另验，不在主旅程删除甲。J1 的写入、待审批和在途兄弟任务需核实同时出现，不能拼接多次普通切换。
