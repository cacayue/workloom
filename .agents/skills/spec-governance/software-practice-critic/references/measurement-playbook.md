# Measurement Playbook

用于给“软件工程实践批判性分析”补充更具体的衡量建议。

## 使用规则

1. 优先用团队已有数据，不先发明复杂仪表盘。
2. 每次建议尽量控制在 3 个指标以内：
   - 1 个 leading indicator（过程前导信号）
   - 2 个 lagging indicators（结果指标）
3. 指标必须能支持决策，不只是“看起来很忙”。

## Evidence strength rubric

| Level | Meaning | Example |
| --- | --- | --- |
| Strong | 高质量内部时序数据，或方法透明的系统性外部研究 | 过去 6 个月流水线失败率与发布频率趋势 |
| Moderate | 团队回顾数据、多团队 benchmark、方法较清晰的行业报告 | 工程效能季度报表 |
| Weak | 零散访谈、单篇博客、个体经验 | “我们感觉站会有点浪费时间” |
| Unknown | 没有可靠证据 | 只有流程描述，没有任何结果数据 |

## Practice-specific ideas

### Daily standup / 每日站会

- Leading: blocker age（阻塞项平均存活时长）
- Lagging: work item carryover rate、跨人交接出错率
- 辅助观察：会议时长是否失控、问题是否会后仍无人认领

### Code review / 代码审查

- Leading: first review latency（首次审查等待时长）
- Lagging: defect escape rate、PR rework loops
- 辅助观察：PR size、reviewer concentration（是否过度依赖少数审查者）

### CI/CD pipeline / 流水线

- Leading: pipeline queue time 或 flaky test rate
- Lagging: deployment frequency、change failure rate、MTTR
- 辅助观察：回滚率、人工干预次数

### Sprint planning / 迭代规划

- Leading: dependency count per sprint、scope churn during sprint
- Lagging: forecast accuracy、carryover rate
- 辅助观察：需求拆分粒度是否稳定、跨团队依赖是否集中爆发

### Incident response / 故障响应

- Leading: alert acknowledgement time
- Lagging: MTTD、MTTR、incident recurrence rate
- 辅助观察：postmortem action completion rate

## Anti-patterns

- 只统计“活动量”，不统计结果变化
- 用容易收集的数据替代真正重要的数据
- 指标太多，导致没人真的跟
- 指标口径不稳定，无法做前后对比

## Reporting tip

如果没有数据，不要假装已经量化完成。直接写：

`当前缺少可直接证明该实践有效性的连续数据，建议先用 2-4 周试点补齐基线。`
