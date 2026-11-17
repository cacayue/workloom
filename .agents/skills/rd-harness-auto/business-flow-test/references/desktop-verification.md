# Conditional CLI → Desktop → CLI verification


Activate this route when the current Test Intent and Test Selection Result,
following the canonical Testing Standards, select Browser or Visual evidence at
the `Lowest Effective Boundary` and the evidence must be produced by a
separate Desktop execution surface. Continue to use the existing intent,
coverage, layer, scope, selected/unrun and stop records. This route adds a
handoff reference and evidence contract; it does not create a parallel test
selection rule. File type, page existence, or runtime health alone does not
activate it.

Before creating the handoff, the verification owner records the approved target revision,
the selected Test Intent / Lowest Effective Boundary, deterministic checks,
runtime URL and health evidence, route, identity, data preconditions and the
actual Browser/Visual evidence still required. Create the existing
management-repository `Task` Issue using the Verification Issue contract in
`github-issue-first-delivery`, link it from the Parent with a
`[VERIFICATION_HANDOFF]` comment, and stop the CLI verification path at
`WAITING_FOR_VERIFICATION / DESKTOP_VERIFY`. The Verification Issue binds one
target revision to one `verificationRunId`; a changed revision, retry, or
precondition recovery requiring another run uses a new Issue and preserves the
old Result.

Desktop follows the Issue's Evidence Required and Boundaries sections. The
verifier observes only the target revision through the existing Browser/Visual
protocol, records same-tab health and applicable user-visible evidence, and
appends one `[VERIFICATION]` Result. Desktop has no code, Runtime
configuration, unauthorized data, commit, push, merge or release authority.

The verification owner consumes the Result only after reading back the Verification Issue
and Parent and confirming the target revision and `verificationRunId` match:

| Verification Result | Parent state / next action | Caller recovery route |
| --- | --- | --- |
| `PASS` / `CLI_CONTINUE` | `REVIEW_READY / CLI_CONTINUE` | Return evidence to the pending caller. |
| `FAIL` / `CLI_FIX` | `FIX_REQUIRED / CLI_FIX` | Route to the authorized fix path with findings. |
| `BLOCKED` / `PRECONDITION_REQUIRED` | `WAITING_FOR_VERIFICATION / DESKTOP_VERIFY` or `FIX_REQUIRED / CLI_FIX` according to recovery owner | Record the blocker and recovery condition; create a new run Issue after recovery. |

After Result readback, append the corresponding `[VERIFICATION_HANDOFF]`
comment to the Parent and keep `verificationRef`, `currentState` and
`nextAction` aligned before resuming or routing work.

For `deliveryMode: LIGHT`, the handoff remains conditional evidence for the
light-change record and does not claim `human-acceptance`. A pending handoff
keeps the stage `BLOCKED` until the required Result is read back.


Develop normally requests this evidence before Acceptance. A required result
missing during Acceptance returns to the original verification
owner under this same contract. Preserve existing Verification Issues and
immutable Results; do not recreate completed runs merely to move ownership.
