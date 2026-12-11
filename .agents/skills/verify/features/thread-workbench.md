# 线程工作台

提交回合后区分受理回执、流式消息与终态。重载线程，从消息列表及对应 run 的最终记录确认不重发、不断序。

Story 入口：`features-conversation--retry-launch`。视觉状态以[设计契约](../../../../ui-design/DESIGN.md)为准。
