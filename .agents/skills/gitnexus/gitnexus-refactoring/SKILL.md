---
name: gitnexus-refactoring
description: "Use when the user wants to rename, extract, split, move, or restructure code with GitNexus CLI safety checks."
---

# Refactoring with GitNexus CLI

Use the CLI to establish the dependency surface before a structural edit. Do not call GitNexus MCP tools, resources, or prompts.

## Workflow

1. Check the target index with gitnexus status.
2. Run upstream impact for every symbol that will change.
3. Use query, context, and trace to identify callers, callees, and execution flows.
4. Make the smallest authorized source change using the repository's established refactoring tools.
5. Run detect-changes and review the affected symbols and flows.

~~~bash
gitnexus impact "<Symbol>" --direction upstream
gitnexus query "<concept>" --content
gitnexus context "<Symbol>" --content
gitnexus trace "<OldPath>" "<NewPath>"
gitnexus detect-changes --scope all
~~~

Use --repo /absolute/path when the target repository is not the current working directory. Do not use blind global replacement for symbol changes.

This CLI does not provide an automated rename command. If automated rename is required, report that limitation and stop at the evidence boundary. Do not invent a command or use MCP as a fallback. Validate source edits with the focused tests required by the repository.
