# Refactoring Safety Playbook

## Read this when

- You need help sizing steps and deciding when to stop.

## Step sizing heuristics

- One mechanical move at a time.
- Prefer extraction, rename, move, and adapter steps before semantic redesign.
- Keep each step small enough to verify with one command sequence.

## Stop conditions

- A verification gate fails.
- The next step requires behavior assumptions not yet covered by tests.
- The diff is mixing structural and behavioral change.

## Rollback guidance

- Return to the last green state before trying an alternative path.
- Document what was learned before resuming.
