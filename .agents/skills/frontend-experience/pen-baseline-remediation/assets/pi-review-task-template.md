# Pi Independent OpenPencil Review Task

## Inputs

- Module contract:
- Candidate `.fig`:
- Candidate previews:
- TARGET/CURRENT screenshots:
- Product source owners:
- Design and Surface contracts:
- OpenPencil route receipt:
- Codex-owned output artifact path:

## Read-only boundary

- Read files and run non-mutating inspection commands.
- Keep the Candidate, source, Git history, and GitHub state unchanged.
- Treat Issue and worker claims as assertions requiring evidence.
- Invoke with `--tools read,grep,find,ls --no-extensions --no-skills` for
  source/structure review.

## Review dimensions

- source and evidence provenance;
- module structure and reading order;
- visual fidelity and data coherence;
- state and variant coverage;
- 390/430 responsive and sticky/scroll behavior;
- OpenPencil variables, reusable components, bounds, clipping, and overlap;
- writer scope and unrelated-change preservation;
- approval, commit, PR, and Issue state accuracy.

## Required verdict

| Contract ID | Severity | Evidence | Required correction |
| --- | --- | --- | --- |
|  | PASS / BLOCKER / MAJOR / MINOR |  |  |

Return aggregate BLOCKER, MAJOR, and MINOR counts. State whether images were
actually inspected and name the visual route. Use the configured `vision.ts` or
host image injection for pixel claims. Mark visual fidelity `SHAPE_ONLY` or
`UNKNOWN` when the active route cannot inspect pixels. Return the complete
analysis on stdout; Codex captures it at the supplied artifact path after exit.
