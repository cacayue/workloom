---
name: gitnexus-guide
description: "Use when the user asks how to use GitNexus code intelligence through its CLI, including indexing, graph queries, context, impact, tracing, or change detection."
---

# GitNexus CLI Guide

This repository's supported GitNexus interface is the terminal CLI. Do not call GitNexus MCP tools, resources, or prompts.

## Core commands

| Need | Command |
| --- | --- |
| Index status | gitnexus status |
| Refresh index | gitnexus analyze --index-only |
| Concept search | gitnexus query "<concept>" --content |
| Symbol context | gitnexus context "<Symbol>" --content |
| Upstream impact | gitnexus impact "<Symbol>" --direction upstream |
| Path trace | gitnexus trace "<Start>" "<End>" |
| Graph query | gitnexus cypher "<query>" |
| Change scope | gitnexus detect-changes --scope all |
| Structural checks | gitnexus check --json |

Use --repo /absolute/path for an explicit repository in multi-worktree environments. The index is stored under .gitnexus/ and is local analysis state.

This CLI does not expose an automated rename command. For rename, extract, or split work, use the refactoring workflow: inspect impact and context, make controlled source edits only when authorized, then run detect-changes. Do not invent a command or use MCP as a fallback.
