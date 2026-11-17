---
name: gitnexus-debugging
description: "Use when the user is debugging a bug, tracing an error, or asking why something fails with the GitNexus CLI."
---

# Debugging with GitNexus CLI

Use GitNexus CLI output to narrow a failure to symbols and execution flows. Do not call GitNexus MCP tools, resources, or prompts.

## Workflow

1. Confirm index state with gitnexus status.
2. Search the error text, domain concept, or suspected entry point.
3. Inspect candidate symbols and trace the relevant path.
4. Verify the conclusion against source code, tests, and runtime evidence.

~~~bash
gitnexus query "<error or concept>" --content --limit 20
gitnexus context "<Symbol>" --content
gitnexus trace "<EntryPoint>" "<FailurePoint>"
gitnexus check --json
~~~

For a change-related regression, run gitnexus detect-changes --scope all and compare its affected symbols with the intended scope. A stale or failed index is an evidence limitation, not a reason to invoke MCP.
