# Bounded Pi Task Prompt

Use this template for one implementation seam. Replace every bracketed value before invoking Pi.

```text
Task type: [backend | frontend | docs]
Objective: [one observable code change]

Allowed scope:
- [file or directory 1]
- [file or directory 2]

Non-goals:
- Do not modify [unrelated module, runtime, migration, or browser flow].
- Do not run [full build, E2E, database update, or other outer-owned work].

Investigation budget:
- Start with at most two targeted searches.
- Stop and return BLOCKED if the named seam cannot be located.
- Keep the task within [300 | 600 | 900] seconds.

Implementation:
- Make the smallest change that satisfies the objective.
- Preserve existing dirty worktree changes and do not commit or clean files.
- Add or update focused tests for the changed branch.

Verification:
- [one exact focused test command from the repository's package/project scripts]
- git diff --check

Result contract:
- Call submit_pi_agent_task_result exactly once as the final action.
- Report only observed commands, exit codes, changedFiles, and evidenceRefs.
- Run the named focused test and report its observed exit code before using COMPLETED.
- Use COMPLETED/VERIFY when the focused task is done.
- Use PARTIAL_DONE/CONTINUE when one named seam remains.
- Use BLOCKED/STOP when authorization, dependency, or source evidence is missing.
```

The outer Codex supplies repository-wide verification and decides whether a continuation remains authorized.
