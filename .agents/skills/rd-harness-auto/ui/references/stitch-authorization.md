# Optional Stitch authorization

Read only when the Human explicitly requests Stitch for this task.

## Stitch Exploration Request

Treat Stitch as a `user-requested` Capability. The request must be explicit and
bound before any Stitch preflight:

```yaml
requestType: stitch-exploration-request
initiativeId: <initiative-id>
issueRef: <github-issue-url>
purpose: <bounded-exploration-purpose>
skillRefs:
  - <stitch-skill-ref>
requestedOperations:
  - <generate|extract-design-md|manage-design-system|code-to-design>
inputRefs:
  - <canonical-source-ref>
expectedOutputRefs:
  - <expected-evidence-ref>
requestedAt: <iso-8601>
```

The absence of this request keeps Stitch inactive. A request activates only the
listed Skill refs and operations. Stitch write authorization remains a separate
decision boundary.

## Stitch Write Authorization

Require this decision before every Stitch write boundary:

```yaml
decisionType: stitch-write-authorization
outcome: approved
initiativeId: <initiative-id>
issueRef: <github-issue-url>
projectId: <stitch-project-id>
permittedOperations:
  - <generate|upload|manage-design-system|code-to-design>
inputRefs:
  - <canonical-source-ref>
outputRefs:
  - <expected-evidence-ref>
recovery: <replay-or-restore-action>
revocation: <revocation-condition-or-decision-ref>
decidedAt: <iso-8601>
```

Treat a project mismatch, operation outside `permittedOperations`, input/output ref drift, revocation, or missing recovery action as `BLOCKED`. A read permission never implies write permission.

For a management `design.json` that records Stitch, map the existing scoped
request and authorization evidence to `exploration.stitchRequestRef` and
`exploration.stitchAuthorizationRef` (GitHub Issue comment URLs). One comment
may supply both when its scope covers both decisions. Verify the referenced
content before writes; a nonempty reference alone grants no authority. Pen-only
work leaves these optional fields absent. Follow the management UI workflow
for registration; retain canonical local decision refs in the handoff.
