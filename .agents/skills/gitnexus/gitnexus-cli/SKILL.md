---
name: gitnexus-cli
description: "Use when the user needs GitNexus code intelligence through the terminal, including indexing, status, queries, impact checks, or change detection. This repository uses GitNexus through CLI only."
---

# GitNexus CLI

This repository uses GitNexus through the terminal CLI only. Do not call GitNexus MCP tools, resources, or prompts, and do not start gitnexus mcp.

Run commands from the target repository. In a multi-worktree checkout, pass the target absolute path with --repo when needed.

## Index lifecycle

~~~bash
gitnexus status
gitnexus analyze --index-only
gitnexus list
gitnexus doctor
~~~

Use --index-only when refreshing the repository index. The repository .gitnexusrc keeps normal analysis index-only.

## Code intelligence

~~~bash
gitnexus query "<concept>" --content
gitnexus context "<Symbol>" --content
gitnexus impact "<Symbol>" --direction upstream
gitnexus trace "<Start>" "<End>"
gitnexus cypher "<query>"
gitnexus check --json
gitnexus detect-changes --scope all
~~~

Use gitnexus impact before editing a function, class, or method. Use gitnexus detect-changes before committing.

gitnexus clean and gitnexus remove affect local index state. Run them only for an explicit index-cleanup request; they are not MCP configuration controls.

If the CLI is unavailable or fails, report the real failure and continue with precise source inspection. Do not fall back to MCP.
