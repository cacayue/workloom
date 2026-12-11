---
name: git-commit-pr-writer
description: Generates conventional commit messages and PR title/body from git diff or changed files; suggests split commits, testing notes, and risks.
---

# Git Commit Message & PR Summary Writer

## When to use
Use this skill when the user provides **git diff / git show / patch / changed file list** and asks for:
- commit message (Conventional Commits)
- PR title / PR description summary
- "how to split commits / PRs" suggestions

## Preferred inputs (best -> ok)
1) `git diff --staged` (or PR diff)
2) `git show <sha>` / patch
3) `git status` + file list + short change context (issue/story)

If only file list is provided, produce a **minimal-faithful** summary; avoid guessing business intent.

## Fast path procedure (optimize for speed)
1) Extract facts (do not over-explain):
   - changed files (A/M/D), main modules/services
   - user-facing behavior changes vs refactor/formatting
   - public API / config / DB migration / feature flags
   - tests added/updated

2) Decide primary intent:
   - Choose ONE primary type: feat/fix/refactor/perf/docs/test/chore/build/ci/style
   - Choose scope = most impacted module/service (see references/type-scope-rules.md if needed)

3) Detect multi-intent & propose split (only if necessary):
   - If unrelated changes exist (feature + refactor + formatting / dependency bump), propose 2–5 commits:
     - each commit: purpose + file set + suggested message
   - Use references/split-strategy.md only when split is needed.

4) Generate Commit Message (always provide 2 options):
   - Option A (recommended): Conventional Commit title + short bullet body
   - Option B (short): title only
   Rules:
   - format: `<type>(<scope>): <subject>`
   - subject is outcome-oriented, avoid "update/modify"
   - add footer when needed: `Closes #`, `Refs:`, `BREAKING CHANGE:`

5) Generate PR Title & PR Description (concise by default):
   - Title: 1 line, outcome-oriented
   - Body must include: What / Why / How / Testing / Impact & Risk
   - Include Rollout only if flags/migrations/gradual release exist
   - If user asks for full template, load assets/pr_template_zh.md or assets/pr_template_en.md

6) Safety checks (must do):
   - Redact secrets/tokens/keys/PII found in diff text (warn user to rotate/remove)
   - If DB migration or public API breaking:
     - mark BREAKING CHANGE (commit)
     - include migration & rollback notes (PR)

## Output format (Markdown)
## Commit Message
**Option A**
<type>(<scope>): <subject>
- ...
- ...

**Option B**
<type>(<scope>): <subject>

## PR Title
...

## PR Description
### What
- ...

### Why
- ...

### How
- ...

### Testing
- ...

### Impact / Risk
- ...

### Rollout (optional)
- ...

## Where to find details
- PR templates: assets/pr_template_zh.md, assets/pr_template_en.md
- Examples: assets/commit_examples.md
- Rules: references/type-scope-rules.md, references/split-strategy.md
