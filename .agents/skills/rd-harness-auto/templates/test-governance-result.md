# Test Governance Result Section

Plan / Review / Develop / Acceptance：将以下适用内容填写在原 Stage Result 的 Test Governance 节，保持字段名和结果位置，不创建独立结果文件。

## Test Governance（Plan / Review / Develop / Acceptance 填写）

- `profile`: `LOCAL_LIGHT | GOVERNED_EXPANDED`
- `testGovernanceId`:
- `testGovernanceRef`:
- `testGovernanceRevision`: positive integer for the current governance revision
- `testGovernanceValidity`: `ACTIVE | SUPERSEDED | INVALIDATED`
- `testGovernanceOwner.businessFactOwner`:
- `testGovernanceOwner.stageOwner`:

结果只保留所选 Profile 的一个子节。Plan 先填写 `testGovernanceId`；Review 创建 planning commit 后填写 `testGovernanceRef`。

### LOCAL_LIGHT

三个逻辑对象内联在本节；字段只记录当前 Change 的已选风险与执行结果。

| Intent ID | Basis Ref | Risk | Primary Layer | Lane | Scope | Asset Action | Command | Result | Failure Type | feedbackDurationMs |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
|  |  |  |  |  | `FOCUSED | AFFECTED | FULL` | `ZERO | ADD | MODIFY | MERGE | REWRITE` |  |  |  |  |

### GOVERNED_EXPANDED

- `maturity`: `DEFINED | PILOTED | ENFORCED`
- `testIntentRefs`:
- `testChangeSetRef`:
- `testSelectionResultRef`:

| Intent Ref | Primary Layer | Lane | Scope | Command | Result | Failure Type | feedbackDurationMs | Artifact |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
|  |  |  | `FOCUSED | AFFECTED | FULL` |  |  |  |  |  |

Failure Type：`BUSINESS_REGRESSION | TEST_DEFECT | EXPECTATION_OBSOLETE | CONTRACT_MISMATCH | ENVIRONMENT_DEFECT | FLAKY | UNKNOWN | NOT_APPLICABLE`。

### Selection Metrics

- `selection`: `<primaryLayer> + <FOCUSED | AFFECTED | FULL>`
- `testAssetDelta`: `{ zero, add, modify, merge, rewrite }`
- `escalationReason`: 仅发生范围升级时填写
- `retryCount`: 仅发生重试时填写

### Secondary Layer（发生第二层覆盖时填写）

- `independentSignal`:
- `whyPrimaryLayerInsufficient`:

### E2E Admission（选择 JOURNEY_E2E 时填写）

- `journeyRef/acceptanceId`:
- `seamRisk`:
- `whyLowerLayerInsufficient`:
- `criticalSpec`:
- `runId`:

### Expectation Delta（Failure Type 为 EXPECTATION_OBSOLETE 时填写）

- `basisRef`:
- `expectationDelta`:

### Unrun

已计划且当前阶段未选择或未执行的稳定测试项进入本表。

| Intent ID / Ref | Planned Layer / Lane | Reason | Trigger | Responsible Stage |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

### Asset Actions（测试资产发生增删改移时填写）

| Test Path / Ref | Action | Basis / Reason | Existing Coverage | ADD Admission |
| --- | --- | --- | --- | --- |
|  | `ZERO | ADD | MODIFY | MERGE | REWRITE` |  |  | `uncoveredRisk / nearestExistingTest / whyExistingCoverageInsufficient / expectedFailureMode` |
