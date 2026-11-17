# Antigravity OpenPencil Implementation Task

## Inputs

- Repository / worktree:
- Module contract:
- Existing OpenPencil:
- Target screenshots:
- Product source owners:
- Surface contract and tokens:
- Prepared read-only product evidence inside the design worktree:

## Owned module batch

- Contract IDs:
- Boards and variants:
- Acceptance assertions:

## Write boundary

- Allowed paths:
- Read-only paths:
- Working directory: isolated design worktree under `.worktrees/`
- Native execution: `--sandbox`; omit `--add-dir` unless an enumerated
  design-only path is required.
- Preserve unrelated changes.
- Leave Git history and GitHub state to Codex root.

## OpenPencil execution

- Read `open-pencil` and target the assigned candidate copy.
- Read existing nodes, variables, and bounds before mutation.
- Apply bounded operations for the assigned Contract IDs.
- Save the `.fig`, export the required boards from the verified desktop document ID, and inspect every image.
- Run the OpenPencil layout checks for the relevant nodes and
  distinguish intentional viewport scroll clipping from module defects.
- Keep evidence contexts at the strength supported by screenshots and source.
- Exclude `pen --prompt` and direct binary editing.

## Required return

- changed files and Contract IDs;
- OpenPencil commands and layout-problem output;
- preview paths and dimensions;
- verification commands with exit codes;
- active conversation ID, model, effort, mode, duration, and cost availability;
- route receipt fields: executionMode, route, faultClass, observedAttempt,
  consumedAttempt, attemptsRemaining, Candidate ref, and exact command;
- unresolved differences and first recovery action.
