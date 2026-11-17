# Execution Checkpoint

- `status`: `DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT`
- `initiativeId`:
- `stage`:
- `skill`:
- `objectRefs`:
- `gitRef`:
- `planRef`:
- `timestamp`:

## Initiative Binding

- `repoRoot`:
- `worktreePath`:
- `branch`:
- `baseRef`:
- `head`:
- `bindingEventRef`:

## Completed

- `artifacts`:
- `tasks`:
- `commands`:
- `evidenceRefs`:
- `decisionRefs`:
- `capabilityResultRefs`:
- `approvedScopeAllowedPaths`:
- `currentTaskPaths`:
- `actualChangedFiles`:

## Execution Handoff

- `workerSessionRef`:
- `executionOwner`:
- `reviewRef`:
- `externalExecution`: `STOPPED | CONFIRMED_RUNNING | UNKNOWN | NOT_APPLICABLE`

For an external executor, `workerSessionRef` identifies the native Worker. Keep the external conversation ID, process handle, cwd, actual model/options and repair history in the execution evidence linked by `evidenceRefs` and `commands`; use those refs for precise recovery. Apply [Frontend Execution](../references/frontend-execution.md) when the task includes frontend implementation.

## Remaining

For a plan bound to a domain delivery map, include its exact ref/hash in
`artifacts` and task evidence in `tasks`: taskId, domainId, unitRef, stepIds,
status, evidenceRefs, selected/run/unrun and blocker/recovery. Record the next
dependency-ready task and any domain-switch reason below. Planning inputs stay
immutable during progress updates. Legacy/LIGHT checkpoints omit this addition.

`approvedScopeAllowedPaths` is the Unit permission envelope. `currentTaskPaths`
and `actualChangedFiles` are execution evidence and must be checked separately;
the latter two cannot enlarge the envelope. Record a semantic authorization
decision in `decisionRefs` when the comparison requires Review.

- `nextTask`:
- `remainingTasks`:
- `blockingCondition`:
- `requiredInputOrAuthorization`:
- `executionMode`:
- `faultClass`:
- `attemptsRemaining`:

## Resume

- `recommendedSkill`:
- `expectedHead`:
- `firstRead`:
- `firstCommand`:
- `replayFrom`:
- `preservedWipRefs`:
- `nextAction`:
