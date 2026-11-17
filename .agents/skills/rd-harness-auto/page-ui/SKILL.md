---
name: rd-harness-page-ui
description: >-
  Diagnose and repair an existing frontend page from screenshots, a concrete
  visual problem report, or follow-up feedback. Use this skill for page-local
  UI fixes, visual comparison, OpenPencil previews, direct implementation, and browser
  or human review. Do not use it as the default route for a new product UI,
  PM-driven design baseline, or a full RD Harness Initiative; use
  rd-harness-ui for those cases.
---

# RD Harness Page UI

Use this skill for a bounded repair of an existing page. The normal path is
`problem → diagnosis → repair options → selected approach → OpenPencil preview or
direct fix → browser comparison or human review`. Keep the repair small enough
to attribute and verify. Do not create a full page contract just because a
screenshot was supplied.

## Scope and routing

Use this skill when the user points to an existing page and asks to fix,
align, tighten, redraw, or review a visible problem. A screenshot is the usual
input, but a precise runtime observation or follow-up feedback is also valid.

Use `rd-harness-ui` when the work starts from an approved PM Skeleton and needs
a new or materially changed UI baseline, information architecture, or formal
OpenPencil candidate. Use the repository CRUD remediation flow when a CRUD preflight
or governed page contract is explicitly required. This skill may produce the
page-local contract needed by that downstream flow, but the quick-fix path does
not require PM refs, `uiRef`, or an AIDLC stage package.

Do not expand a visual correction into new product behavior, new data, a new
route, a shared token change, or a redesign without a user decision and the
necessary repository authorization.

## Modes

Choose the smallest mode that matches the request and state it before work:

| Mode | Use | Writes |
| --- | --- | --- |
| `diagnose` | Inspect screenshots, source, and runtime facts; explain the root cause and options | None |
| `preview` | Build a bounded OpenPencil view so the user can compare a proposed direction | OpenPencil artifacts only |
| `apply` | Implement the selected repair and verify the affected scope | Authorized page changes |
| `verify` | Compare an existing repair or candidate against the reported problem | None unless separately authorized |
| `contract` | Produce the existing page contract for a CRUD or multi-region handoff when explicitly required | Contract artifacts only |

`diagnose` is the default. Move to `preview` or `apply` only when the user has
selected or already specified the next action. A user request such as
“complete the adjustment” is implementation authorization when the target and
scope are clear; do not reopen settled choices.

## Step 1: establish the evidence

Read the applicable `AGENTS.md`, repository `DESIGN.md`, frontend Source of
Truth, and the target page. Capture the branch, Git ref, scoped status, target
paths, and overlapping dirty work. Preserve unrelated changes.

For Backoffice modal, drawer or detail-page repairs, read the [surface contract](../../../../docs2/handbook/standards/frontend-modal-governance.md) and [reference cards](../../../../docs2/handbook/guides/frontend-surface-reference.md). Record only the relevant adopted structure, business differences and affected states in the existing repair record. Preserve LIGHT scope; this reference adds no OpenPencil or AIDLC prerequisite.

Classify every supplied image as `TARGET`, `CURRENT`, `CANDIDATE`, or
`SUPPORTING`, and record whether it covers `FULL_SHELL`, `PAGE`, `CROP`, or
`SUPPORTING` context. Keep image dimensions separate from browser viewport
dimensions. Resolve Windows paths with `wslpath -u` and `test -r` before using
them. Read [input-and-scope.md](references/input-and-scope.md) when there are
multiple images, crops, or non-visual inputs.

For the current page, record the route, component/module, relevant state,
viewport, data or fixture identity, and whether the image came from the
user's browser or the repository runtime. A user screenshot is valid for
diagnosis; it is not by itself current runtime acceptance evidence.

## Step 2: diagnose the reported problem

动画卡顿、切走仍耗资源或反复进入后变慢时，使用[动效性能诊断](../references/design-techniques.md#motion-performance)。页面拥挤、主操作难找时，使用[界面冗余审查](../references/design-techniques.md#redundancy-review)。

Describe the visible observation in concrete terms, then inspect the source
and, where needed, the managed runtime to identify its cause. Separate:

- `OBSERVED`: what the supplied image or page visibly proves;
- `CONFIRMED_CAUSE`: a source or runtime fact that explains it;
- `HYPOTHESIS`: a likely cause that still needs a check;
- `DECISION`: a product or visual choice the user must make.

Check the affected region in this order: shell and geometry, content and data
semantics, interaction and overlays, typography/color/spacing/iconography, then
responsive and lifecycle states. For cross-page component or spacing drift, load
[consistency checks](../../frontend-experience/frontend-design-guidance/references/ui-consistency.md).
For fixed bars, safe areas or keyboard displacement, load the
[responsibility and device checks](../../frontend-experience/frontend-design-guidance/references/safe-area-audit.md).
Use these only for the reported scope; keep source, browser and device evidence separate.
Use [visual-diagnosis.md](references/visual-diagnosis.md)
for hierarchy, copy, color, density, table, and state-specific checks.

For modal button/layout repairs, trace task-wide controls across the parent container and child editors using the [container action contract](../../../../docs2/handbook/standards/frontend-modal-governance.md#container-action-contract). Record action ownership, state rules and scroll/wrap boundaries in the existing diagnosis; verify the composed modal against those conditions. A child-only test or mocked fixture leaves required target-runtime evidence unverified.

For stiff carousel, swipe, or pagination transitions, use the [touch motion guide](references/touch-carousel-motion.md) during diagnosis, implementation and review.

Do not infer API, permission, or business-rule failures from appearance alone.
Trace the route, component, style/token owner, data consumer, and state before
calling a root cause confirmed. Before editing an existing function, class, or
method, run the repository-required impact analysis and stop or warn on a high
or critical blast radius.

## Step 3: present repair options

Offer options only when they produce a meaningful difference. A typical record
contains:

| Field | Meaning |
| --- | --- |
| Problem | The affected region and visible symptom |
| Cause | Confirmed fact, hypothesis, or missing evidence |
| Option | Concrete visual or interaction change |
| Scope | Files, components, tokens, states, and viewports touched |
| Trade-off | Fidelity, density, accessibility, compatibility, or effort |
| Verification | The source check and visual evidence needed |

Recommend one option and explain why it fits the reported goal. For a small,
clear correction, give one option and proceed when authorized. If the user
changes direction, treat the latest choice as authoritative and keep artifacts
and output aligned with it.

## Step 4: choose OpenPencil or direct implementation

For the `apply` branch, use [Frontend Execution](../references/frontend-execution.md), including when this skill is called directly. One continuous native Worker manages Pi implementation and selected checks; Root retains final acceptance, and an independent Reviewer checks the result when the [shared trigger](../references/task-coordination.md#independent-review-trigger) applies. Keep the page's existing authorization and concise evidence record. Load only the rules for the selected delivery mode.

Choose `preview` when the user needs to see or compare a direction, when two
layouts are plausible, or when several regions change together. Use structured
`open-pencil` operations on the identified candidate. Build only the affected
context, use repository design language, and keep the `.fig` source beside its
exported preview. An OpenPencil preview is a design proposal; it does not change
production code or prove runtime behavior.

Export project previews from the verified desktop document ID using the [desktop preview workflow](../../../../docs2/handbook/workflows/ui-design.md#桌面预览导出).

Choose `apply` when the cause and target are clear, the user has authorized the
change, or an accepted OpenPencil preview is ready to translate into code. Make the
smallest coherent change. Keep page-specific data, permissions, copy, and
bindings in the page adapter; do not alter shared Modules or tokens unless the
consumer impact is understood and authorized.

If OpenPencil is unavailable or a structured operation fails, report the exact
blocked step and recovery. Do not silently invoke Pen Agent Mode or another
provider. The structured OpenPencil route and its connection options are defined by
`open-pencil`.

## Step 5: verify the selected repair

Select checks from the actual diff and the reported symptom:

- run focused component, mapping, accessibility, or interaction tests when
  the change affects those behaviors;
- run affected type, route, token, or consumer checks when shared code is
  touched;
- use the repository runtime commands before browser work;
- compare the same route, state, viewport, and data context before and after
  the repair whenever possible.

Read [runtime-visual-evidence.md](references/runtime-visual-evidence.md) for
runtime identity, browser session boundaries, and capture rules. The browser
comparison path uses the repository's managed runtime and the browser driver
selected under Testing Standards with all required health channels; it
may include computed styles, console/network inspection, the relevant
interaction, and only the viewports affected by the repair. Use
`gstack-qa-only` when the requested scope or repository policy calls for an
additional report-only sweep; it is not a mandatory full-page gate for every
small visual fix.

If the user chooses human review, provide the OpenPencil preview or runtime capture,
identify the exact regions and states to inspect, and label the result as
`PENDING_HUMAN_REVIEW` until a named reviewer decides. A login redirect,
loading screen, error page, or health check proves only that visible state.

## Evidence and completion

For chat-only diagnosis, return the observation, cause classification, options,
recommendation, and first recovery action for any blocker. For implementation,
keep a concise repair record when an artifact is needed:

- `repair-diagnosis.md` — images, observations, causes, decisions, and scope;
- `repair-options.md` — alternatives and the selected approach, when options
  were discussed;
- `designs/<name>.fig` and its preview for an OpenPencil path;
- `repair-evidence.json` or `acceptance.md` for source, runtime, visual, and
  human-review evidence.

Report separate verdicts for `SOURCE`, `RUNTIME`, `VISUAL`, and `MANUAL`.
`SOURCE_PASS` does not imply visual acceptance. `VISUAL_PASS` requires a
current target-page runtime capture or an explicitly named approved design
comparison. `ACCEPTED` requires named human approval; otherwise use
`PENDING_HUMAN_REVIEW` or `BLOCKED` with the first recovery action.

## Optional page-contract handoff

Use `contract` only when a CRUD executor, a multi-region change, or another
explicit downstream consumer requires stable Contract IDs and an implementation
handoff. In that mode, read [page-profile-routing.md](references/page-profile-routing.md),
the selected profile, [contract-schema.md](references/contract-schema.md), and
[query-action-content-contract.md](references/query-action-content-contract.md).
The existing `design-contract.md`, `implementation-slices.md`, and
`design-review-context.json` templates remain available for this path.

The optional contract path must still begin with the same screenshot diagnosis
and selected repair scope. It is an escalation for traceability, not the
default entry condition for a page-local fix and not a substitute for
`rd-harness-ui`'s PM-driven design approval.

## Stop conditions

Stop with a fail-closed diagnosis when the target page or screenshot cannot be
identified, the proposed change would alter a business rule or shared contract
without authorization, the dirty worktree prevents attribution, the requested
runtime cannot be reached, or the only available evidence is a non-target
state. State the missing fact and one concrete recovery action.

## Related skills

- `rd-harness-ui`: new or materially changed PM-approved UI baselines;
- `open-pencil`: structured OpenPencil creation and export;
- `gstack-browse`: Testing Standards-selected browser interaction, same-tab evidence/CDP and comparison;
- `codex-browser-cdp`: explicitly user-selected Codex Browser under the same evidence contract;
- `gstack-qa-only`: bounded report-only exploratory QA;
- `crud-page-remediation`: governed CRUD implementation after the optional
  page-contract handoff.
