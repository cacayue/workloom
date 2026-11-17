# AIDLC Skill Family

This family keeps the reviewed AIDLC Core separate from the repo-local Codex
Host Adapter:

- `core/` is a vendored, non-callable reference snapshot;
- `codex-host-adapter/` is the callable repository Skill and owns Codex path,
  question, pause and answer-persistence behavior.

The Core remains source-compatible with its pinned upstream revision. Host
behavior changes belong only to the Adapter.
