# Human Decision

```json
{
  "decisionId": "<stable-decision-id>",
  "decisionKey": "<initiative:type:object-identity>",
  "supersedes": "<optional-prior-decision-id>",
  "initiativeId": "<initiative-id>",
  "decisionType": "<controlled-decision-type>",
  "outcome": "approved | revise | stop",
  "stage": "<stage>",
  "objectRefs": ["<type:ref>"],
  "gitRef": "<commit-or-branch-ref>",
  "scope": ["<accepted-or-authorized-scope>"],
  "evidenceRefs": ["<path-or-url>"],
  "payload": {
    "<decision-specific-field>": "<value>"
  },
  "decidedAt": "<iso-8601>",
  "note": "<decision-note>",
  "nextSkill": "<recommended-skill>",
  "resumeCondition": "<condition>"
}
```

各类型的必要字段：

| decisionType | 必要字段 |
| --- | --- |
| `pm-acceptance` | `payload.mode`、`payload.pmRef` |
| `ui-acceptance` | `payload.uiRef` |
| `contract-acceptance` | `payload.contractBatchRef` |
| `unit-plan-review-ready` | `payload.unitRefs`、`payload.workflowPlanRef` |
| `architecture-direction` | `payload.trigger`、`payload.approvedDirection` |
| `development-authorization` | `payload.initiativeId`、`payload.unitRefs`、`payload.planRef`、`payload.testGovernanceRef`、`payload.testGovernanceRevision`、`payload.testChangeSetRef`、`payload.approvedRevision`、`payload.approvedScope`、`payload.checkpointCommits`、`payload.push` |
| `human-acceptance` | `payload.initiativeId`、`payload.unitRefs`、`evidenceRefs` |
| `release-authorization` | `payload.initiativeId`、`payload.unitRefs`、`payload.sourceBranch`、`payload.targetBranch` |

`decisionType` 仅接受表中八种取值。未知类型、缺少必要 payload、`supersedes` 未指向同一 `decisionKey` 的当前事件或无法解析的日志行均 fail closed。

将完整记录追加到事实源 `decisions.jsonl`。每个阶段入口按日志顺序选取各 `decisionKey` 的最新事件，重新计算当前生效决定，并原子替换可丢弃投影 `decisions.active.json`；阶段读取本次重建结果。Git 历史提供责任人追溯，decision 文本保留状态、时间、范围与依据。
