# Split Strategy (Commits/PRs)

## When to propose split
Propose split if any of these are true:
- multiple unrelated intents (feat + refactor + formatting)
- large formatting pass mixed with logic change
- dependency bump mixed with feature work
- migration/config breaking mixed with unrelated changes
- reviewer burden is high (many modules touched without a single narrative)

## How to split (recommended ordering)
1) Mechanical changes first (optional):
   - rename/move folders, refactor without behavior change
2) Behavior change:
   - feature or fix (smallest coherent unit)
3) Formatting last:
   - prettier/lint changes confined to touched areas

## Suggested split output format
For each suggested commit:
- Purpose (1 line)
- File set (high-level directories)
- Conventional commit message

Example:
1) refactor(auth): extract token parser
   - files: src/auth/*

2) fix(auth): prevent refresh retry loop on 401
   - files: src/auth/refresh*, tests/auth/*

3) style: format auth module
   - files: src/auth/*