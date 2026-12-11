---
name: ecc::security-review
description: Use this skill when adding authentication, handling user input, working with secrets, creating API endpoints, or implementing payment/sensitive features. Provides comprehensive security checklist and patterns.
license: MIT
---

Read [Project Adapter](ecc-adapter.md) before applying host-specific setup or commands.

# Security Review (Workloom Local Host Boundary)

Focus on Workloom's actual local Host, transport, persistence, and subprocess trust boundaries rather than external web/cloud templates.

## Review Checklist
1. **Credentials & Private Data**: Never hardcode secrets, tokens, or keys. Load credentials only from secure storage or environment variables; never log, return in error payloads, or commit secrets, raw sessions, or private user data.
2. **Input & Contract Validation**: Validate all external HTTP/RPC inputs at the boundary via `@workloom/contracts` / Zod schemas (types, lengths, enums). For uploads, enforce size limits, MIME/magic-byte checks, and server-generated filenames (never trust client `name`).
3. **Path Traversal & Filesystem Isolation**: For workspace or attachment paths, normalize and resolve via `resolve` + `realpath` + boundary prefix checks; reject `..`, null bytes, symlink escapes (`O_NOFOLLOW`), and cross-workspace reads/writes.
4. **Command Injection & Subprocess Boundaries**: Invoke `git`, `gh`, and provider CLIs exclusively via `execFile` / `spawn` argument arrays; never interpolate user input into `sh -c` or shell command strings.
5. **Loopback & Write/Read Guards**: Verify the Host binds loopback only, enforces `Host` / `Origin` / `Sec-Fetch-Site` guards across both write and sensitive local-read endpoints, sets safe content headers (`nosniff`, CSP sandbox, CORP where needed), and sanitizes unexpected 5xx/filesystem errors so host paths and stacks are not leaked.
6. **Evidence & Verification Boundaries**: Report findings ranked by severity (`High` / `Medium` / `Low`) with exact `file:line` anchors, existing verified defenses, minimal actionable remediations, and explicit **Unverified Gaps** (out-of-scope callers, runtime/dynamic checks). Do not add or modify test files without explicit authorization.

For cloud infrastructure reviews explicitly in scope, see [cloud-infrastructure-security.md](../../../skills/quality-and-rigor/security-review/cloud-infrastructure-security.md).
