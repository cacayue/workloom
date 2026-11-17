---
name: gitnexus-impact-analysis
description: "Use when the user wants to know what may break if code changes, or needs GitNexus CLI safety analysis before editing."
---

# Impact Analysis with GitNexus CLI

Use the CLI before editing a function, class, or method. Do not call GitNexus MCP tools, resources, or prompts.

## Required pre-edit check

~~~bash
gitnexus status
gitnexus impact "<Symbol>" --direction upstream
~~~

The upstream result identifies callers and affected execution flows. Use downstream impact when the changed symbol's dependencies also matter.

~~~bash
gitnexus impact "<Symbol>" --direction downstream
gitnexus context "<Symbol>" --content
gitnexus trace "<Caller>" "<Callee>"
~~~

Use --repo /absolute/path for the target worktree. Report the direct callers, affected processes, and the CLI-reported risk level. Pause for user review when the output marks the change HIGH or CRITICAL risk.

After an authorized edit, inspect the changed scope:

~~~bash
gitnexus detect-changes --scope all
~~~

A stale or failed index limits the analysis evidence. Preserve that status and supplement it with source inspection; never fall back to MCP.
