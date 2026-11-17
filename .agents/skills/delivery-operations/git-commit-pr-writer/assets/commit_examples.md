# Commit / PR Examples

## Example 1: Simple fix
Diff summary:
- Fix null pointer in payment callback handler
- Add unit test

Commit (Option A):
fix(payment): prevent null callback crash
- guard against missing callback payload
- add unit test for null payload

PR Title:
Prevent payment callback crash on missing payload

PR Body (short):
What: guard + tests
Why: production crash
Testing: unit tests + manual callback replay
Risk: low, isolated handler


## Example 2: Feature + migration (needs rollout)
Diff summary:
- Add rememberMe option to login
- Add DB column session_ttl
- Add feature flag

Commit:
feat(auth): add rememberMe session ttl support
- introduce session_ttl for long-lived sessions behind flag
- add migration and rollout notes

Footer:
BREAKING CHANGE: requires DB migration before enabling rememberMe

PR notes:
- include migration steps + rollback + flag rollout plan


## Example 3: Mixed intent (suggest split)
Diff summary:
- Add new endpoint
- Refactor folder structure
- Prettier reformat

Suggested split:
1) refactor(api): reorganize auth handlers (no behavior change)
2) feat(auth): add /login/remember-me endpoint
3) style: run prettier on touched files