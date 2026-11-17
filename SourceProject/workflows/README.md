# 任务流程参考

先明确本轮任务是调查、规划、实施还是验收。
用户确认的阶段决定当前动作范围。

## 有界修复

预期行为明确、路径有限且可验证时，参考 LIGHT 流程。
记录依据、修改范围、验证方法和结果。
出现新业务决定或影响扩围时，重新确认范围。

## 跨阶段变更

规则或接口发生实质变化时，参考 STANDARD 阶段合同。
规划、实施、测试、验收和发布分别保留状态。
后续阶段的输入不能阻止已就绪的独立动作。
验收缺证交回证据 owner；实现缺陷交回实现 owner。

## 模板

- [决定](templates/decision.md)
- [检查点](templates/checkpoint.md)
- [阶段结果](templates/stage-result.md)
- [测试治理结果](templates/test-governance-result.md)

模板中的项目标识、批准引用和数据必须来自真实任务。
复制模板不创建授权，也不证明原任务完成。

## 来源阅读

- [LIGHT](original/light-change.source.md)
- [阶段合同](original/aidlc-stage-contract.source.md)
- [Initiative 合同](original/initiative-contract.source.md)
- [协作与评审](original/task-coordination.source.md)
- [测试治理](original/test-governance.source.md)
- [能力条件](original/capability-contract.source.md)
- [来源引用](original/source-reference-contract.source.md)
- [原跨仓文档职责](original/management-documentation.source.md)
- [原命令索引](original/command-index.source.md)

本次未在 MyAgent 建立 AIDLC 状态机或跨仓同步服务。
