# Portable Source Reference Contract

## Purpose

Persist repository identity and repository-relative coordinates. Resolve machine-local checkout roots only at execution time. A persisted artifact never stores a workstation path such as `/opt/...`.

## Source binding

A hashed `sourceRefs` entry uses:

```json
{
  "kind": "pm|ui|contract",
  "repository": "product|management",
  "path": "repository/relative/path",
  "commit": "40-hex-git-commit",
  "sha256": "file-bytes-sha256"
}
```

`commit` pins the bytes used for validation. The checker reads the pinned Git blob, so a checkout may have a different working-tree HEAD. The executing stage still validates the repository remote and active approval state.

## Step references

Path-valued `uiRefs`, `contractRefs`, and other asset refs use:

```text
repo://management/design/features/issue-151/versions/v03/previews/example.png
repo://product/.gos/rd/aidlc-docs/initiatives/example/contract/v01/shared-interfaces.md#I01
```

Plain semantic identifiers such as `UI01`, `I01`, and `TI01` remain unchanged. The checker rejects absolute path refs and missing repository roots with `BLOCKED`/non-zero status.

## Runtime roots

The command caller supplies `--product-root` and, for management refs, `--management-root`. The roots come from the active Issue and the management repository's local mapping. The resolver checks repository-relative containment, file existence, and pinned bytes.

## Migration

Use `migrate_main_flow_refs.py` to create a reviewable candidate. It writes a separate output file by default and accepts explicit legacy prefixes for historical artifacts. Review source ownership, approval state, hashes, flow revision and companion hash updates before replacing any canonical artifact.

A missing checkout, missing commit, path escape, byte mismatch, or unresolved legacy prefix remains fail-closed. No management snapshot or guessed local path is a fallback.
