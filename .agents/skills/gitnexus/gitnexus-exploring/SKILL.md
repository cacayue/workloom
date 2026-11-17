---
name: gitnexus-exploring
description: "Use when the user asks how code works, wants to understand architecture, trace execution flows, or explore unfamiliar code with the GitNexus CLI."
---

# Exploring Code with GitNexus CLI

Use the terminal CLI to build a focused view of unfamiliar code. Do not call GitNexus MCP tools, resources, or prompts.

## Workflow

1. Confirm the target index with gitnexus status.
2. If the index is stale, run gitnexus analyze --index-only.
3. Search by concept and inspect the returned process groups.

~~~bash
gitnexus query "<concept>" --content --limit 20
gitnexus context "<Symbol>" --content
gitnexus trace "<Start>" "<End>"
~~~

Use --repo /absolute/path when the current working directory is not the target repository. Treat CLI output as candidate navigation evidence and confirm behavior in the source files.

For an architecture question, combine query, context, and trace results into a short execution-flow summary. If a command fails, keep the failure visible and use direct source inspection; do not switch to MCP.
