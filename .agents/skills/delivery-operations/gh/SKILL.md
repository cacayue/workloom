---
description: Patterns for invoking the GitHub CLI (gh) from agents. Covers structured output, pagination, repo targeting, search vs list, gh api fallback.
metadata:
    github-path: skills/gh
    github-ref: refs/tags/v2.100.0
    github-repo: https://github.com/cli/cli
    github-tree-sha: 5cf8c343d459cc0fdd839100c02b6fbb1ddda8e1
name: gh
---

# GitHub CLI (`gh`) Agent Quick Reference

## Non-TTY & Structured Output
- `gh` automatically disables pagers and ANSI colors in non-TTY contexts and fails fast instead of prompting. Do **not** pass `--no-pager` (no such flag exists) or set `GH_PAGER`.
- Use `--json <field1,field2,...>` for structured output; run with bare `--json` (no field list) to print all available fields for a subcommand.
- Use `--jq '<expr>'` for direct filtering on normal `gh` commands (except `gh api --slurp`, see below).
- `--template` / `-T` collides with body-template flags on `gh pr create` / `gh issue create`; prefer `--json` + `--jq` for data extraction.

## Pagination & Silent Truncation
- `list` and `search` subcommands default to **30 items**; always pass `-L <N>` when scanning larger sets.
- `gh issue list --json` / `gh pr list --json` do **not** expose `totalCount`; when exact totals are required, query `gh api graphql`.
- On `gh issue view/list --json`, relationship fields `subIssues` (cap **100**) and `blockedBy` / `blocking` (cap **50**) return `{ nodes, totalCount }`. Always compare `nodes.length < totalCount` to detect silent truncation.

## Repo Targeting & Search
- Pass `-R OWNER/REPO` on subcommands that support it (`gh pr`, `gh issue`, `gh run`, etc.) when outside a checkout or targeting another repository; for `gh api`, pass `repos/OWNER/REPO/...` explicitly or set `GH_REPO`.
- In `gh search`, pass each qualifier as a separate bare token (e.g., `gh search prs repo:OWNER/REPO is:open`), never wrapped in one quoted string.
- To filter PRs/issues created by GitHub App bots (e.g., Dependabot), use `--app dependabot` or `--author "dependabot[bot]"` (`--author dependabot` will not match).

## `gh api` Fallback & Branch-Safe Checkout
- `gh pr view --comments` only returns **issue-level** conversation comments, not inline diff review threads. Fetch inline review comments via (`gh api` expands `{owner}` / `{repo}` inside a checkout, not PR numbers):
  ```bash
  pr=123 # replace with target PR number
  gh api --paginate --slurp "repos/{owner}/{repo}/pulls/$pr/comments" | jq 'add // []'
  ```
- **Important (`--slurp` incompatibility)**: `gh api` rejects combining `--slurp` with built-in `--jq` or `--template` (`the --slurp option is not supported with --jq or --template`). Always pipe `--slurp` output to external `jq`.
- Inspect PRs read-only with `gh pr view` / `gh pr diff`. To check out a PR locally without switching the current branch, use `gh pr checkout <n> --worktree <path>`.
