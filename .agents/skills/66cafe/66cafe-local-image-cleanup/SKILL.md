---
name: 66cafe-local-image-cleanup
description: Inspect and safely reclaim old 66Cafe local Docker image tags, local Registry manifests, and Registry storage after local packaging or testing. Use for explicit historical package-tag cleanup, preservation of the latest immutable package tag plus named local-local release tags, and Registry manifest deletion followed by garbage collection.
---

# 66Cafe Local Image Cleanup

Use `scripts/image_cleanup.py` from the repository root. The script writes
run-scoped JSON evidence under `test-reports/image-cleanup/runs/<run-id>/`.

## Retention Contract

- Protect the latest immutable `package-*` tag by passing it explicitly with
  `--keep-tag`.
- Protect each explicitly named `local-local-*` release tag with
  `--keep-release-tag`.
- Delete historical package tags only when each tag is supplied explicitly with
  `--delete-tag`. The script never chooses a deletion tag from `latest`, age,
  or a count heuristic.
- `inspect` reports the retention window of one day and one retained package
  tag by default. Use `--retention-days` and `--keep-count` only to change the
  report; these options do not authorize deletion.

## Routes

```text
python .agents/skills/66cafe/66cafe-local-image-cleanup/scripts/image_cleanup.py inspect

python .agents/skills/66cafe/66cafe-local-image-cleanup/scripts/image_cleanup.py local-images \
  --keep-tag package-YYYYMMDD-HHMMSS \
  --keep-release-tag local-local-<release-id> \
  --delete-tag package-YYYYMMDD-HHMMSS \
  --dry-run

python .agents/skills/66cafe/66cafe-local-image-cleanup/scripts/image_cleanup.py registry-tags \
  --keep-tag package-YYYYMMDD-HHMMSS \
  --keep-release-tag local-local-<release-id> \
  --delete-tag package-YYYYMMDD-HHMMSS \
  --confirm

python .agents/skills/66cafe/66cafe-local-image-cleanup/scripts/image_cleanup.py registry-gc \
  --confirm

python tools/dev-cli/dev.py release clean <release-id> --json
```

`release-clean` remains the existing release lifecycle command. It may remove
the local Stack, the owned Registry container, the owned PFX Secret, release
evidence, and `built-images.json`; use it only when that lifecycle cleanup is
intended.

## Safety Gates

1. Run `inspect` before any destructive route and save its evidence path.
2. Require `--confirm` for local deletion, manifest deletion, Registry restart,
   and garbage collection. `--dry-run` is the default when confirmation is
   absent.
3. Verify each protected package tag against every target in
   `deploy/swarm2/assets/config/release-target-catalog.json`; preserve each
   explicitly listed release tag on every target where it exists.
4. Check all running and stopped container image references. Preserve image IDs
   referenced by a container.
5. Check Swarm service image references before Registry mutation. Any matching
   active reference returns `BLOCKED` with the service list.
6. Preserve unknown `local-local-*` tags. Delete manifests by the exact
   `Docker-Content-Digest` returned by Registry `HEAD`.
7. Registry GC requires an owned local Registry container, a mounted Registry
   data volume, and a quiet write window. The script temporarily enables
   manifest deletion, restores the original Registry configuration, restarts
   the container, and verifies `/v2/` plus all protected manifests.
8. Never use `docker image prune -a` or `docker system prune` in this workflow.

## Result Contract

The final line is machine-readable:

```text
66Cafe image cleanup: PASSED | DRY_RUN | BLOCKED | FAILED
Route: inspect | local-images | registry-tags | registry-gc | release-clean
Kept tags: <exact tags>
Removed local tags: <count>
Removed Registry manifests: <count>
Garbage collection: PASSED | NOT_REQUESTED | FAILED
Evidence: <absolute path>
Next action: <one reproducible command>
```
