# Input and Scope Resolution

Use this reference before inventory when the task contains visual references,
repository contracts, user requirements, source/runtime evidence, Windows paths,
shell differences, or example values.

## Quick-fix intake

The default page-ui path is a bounded repair of an existing page. Start with
the reported problem and the smallest evidence needed to locate it:

1. identify the target route or page from the screenshot, description, or
   supplied URL;
2. classify the screenshot and mark the affected region;
3. record the visible state, viewport, and data/fixture context when known;
4. capture the current source path and overlapping dirty files before editing.

Do not require a PM Skeleton, `uiRef`, full page inventory, or contract
frontmatter for a page-local diagnosis. Load the full contract sections below
only when the `contract` mode is selected for a CRUD or multi-region handoff.

## Input roles

Assign every artifact one role:

| Role | Meaning |
| --- | --- |
| `TARGET` | Approved design, requirement, repository contract, or current-product reference to implement or reconcile |
| `CURRENT` | Current production or baseline rendering |
| `CANDIDATE` | Rendering produced by the active implementation |
| `SUPPORTING` | Asset, annotation, alternate state, or contextual reference |

Assign one reference scope:

| Scope | Meaning |
| --- | --- |
| `FULL_SHELL` | App frame and page content are visible |
| `PAGE` | Page-owned content is visible |
| `CROP` | Partial region; image dimensions are crop dimensions |
| `SUPPORTING` | Context only |

Keep artifact dimensions and capture viewport as separate fields. Derive the
viewport from capture metadata, browser configuration, or explicit evidence.
Use `N/A: non-visual input` for requirements, documents, and source inputs.

## Windows paths under WSL

Resolve each Windows path before reporting readability:

```bash
wslpath -u 'C:\Users\name\image.png'
test -r '/mnt/c/Users/name/image.png'
```

Prefer the bundled inventory command:

```bash
python scripts/inspect_design_inputs.py \
  --item TARGET FULL_SHELL 'docs/design/screen.png' \
  --item CURRENT PAGE 'C:\Users\name\current.png' \
  --output design-inputs.json
```

Record both original and resolved paths. A failed resolution remains a blocked
input with its concrete error and recovery action.

## Contract-mode product decisions

These values are required only for the optional `contract` mode. A quick fix
may record them when they materially clarify the selected repair, but must not
invent them merely to make a small visual correction look formal.

Record these values in contract frontmatter:

| Field | Values | Decision rule |
| --- | --- | --- |
| `page_family` | `GENERAL`, `ANALYTICAL`, `CRUD` | Select the page grammar before inventory |
| `crud_archetype` | `LIST`, `TREE`, `N/A` | Consume the CRUD preflight result or use `N/A` |
| `contract_depth` | `FULL`, `DELTA` | Select complete-page or affected-ID coverage |
| `target_basis` | `DESIGN_REFERENCE`, `REPOSITORY_CONTRACT`, `USER_REQUIREMENTS`, `CURRENT_PRODUCT` | Select the authority that defines the target result |
| `shell_mode` | `ALIGN`, `INHERIT`, `OUT_OF_SCOPE` | Select from the visible target/current shell relationship and user scope |
| `content_mode` | `PRODUCTION_FACTS`, `DESIGN_FIXTURE`, `HYBRID` | Select how labels, values, and unavailable data are sourced |
| `token_scope` | `PAGE`, `SHARED` | Select the consumer scope of visual token changes |

Require explicit approval for `OUT_OF_SCOPE`, production use of design fixtures,
and shared token changes that affect additional pages.

## Scope checkpoints

Before implementation, confirm:

1. every input has a role and scope;
2. at least one readable `TARGET` exists;
3. page profile, contract depth, and target basis are resolved;
4. CRUD lane and archetype evidence is recorded for CRUD pages;
5. target shell differences have a selected `shell_mode`;
6. example values have a selected `content_mode`;
7. shared tokens list their consumers and affected evidence;
8. dirty target files have an attribution decision.
