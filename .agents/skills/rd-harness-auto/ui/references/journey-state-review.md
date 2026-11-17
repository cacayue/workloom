# Journey, state, and visual review

Use this workflow before drawing and when reviewing directions or Candidates.
Reuse the Initiative's screen/state mapping and handoff; keep business facts in
the accepted PM input and reference their IDs.

## Recover and classify feedback

- Recover the latest scoped Human decisions and the accepted input revision.
  Preserve earlier decisions for their original scope; distinguish a workspace
  baseline SHA from the hash of uncommitted accepted input.
- Resolve questions from supplied sources first. An explicit answer already in
  the session is a source to record, not a question to repeat.
- Visual corrections update the current UI revision. Changed business behavior
  returns to PM structured input and its acceptance process. Rebuild affected
  views and identify stale downstream refs; retain unaffected work.
- Engineering ownership, persistence, consistency, and recovery mechanisms go
  to Contract. UI may show confirmed observable behavior while marking those
  mechanisms pending. Resource conflicts retain source evidence and precision
  limits; do not silently promote a proposed baseline into an approved one.

## Derive the operational storyline

Order the journey by prerequisites and user actions across roles and Surfaces.
For configuration-driven work, connect configuration and activation to user
participation and subsequent records/recovery. Derive the order from this task;
avoid imposing a universal Web-first sequence.

Extend the existing mapping with actor, precondition, entry/trigger, action,
observable result, next step/return, and rule/AC refs. Use stable screen IDs.
Explain how secondary detail and exception views are reached. Order previews
by this storyline so a reviewer can follow one complete operation.
In the handoff, name each screen's container and planned preview file. For a
multi-screen revision, include `versions/vNN/<surface>.fig` and ordered
screen/state preview names, following the owning repository's convention.

Choose page, modal, drawer, tab, or inline feedback from task length, context
retention, and established patterns. A business capability such as approval or
version history alone does not prescribe a separate page or workbench. Show
overlay trigger, dismissal, focus/scroll behavior, background interaction, and
the parent screen after success or cancellation.

For Backoffice modals, drawers and detail pages, read the [surface contract](../../../../../docs2/handbook/standards/frontend-modal-governance.md) and [reference cards](../../../../../docs2/handbook/guides/frontend-surface-reference.md). In the existing screen/state mapping, record the reference path/version, adopted structure, business differences and applicable states. Source-reviewed candidates provide structural examples; visual approval requires its own evidence.

## Establish a base screen and state deltas

Design the complete base screen first. For each state, identify stable regions
and changed content/actions. Derive variants from that base; justify changes
to information hierarchy or navigation with an accepted requirement.
Specify availability per action with rule refs. Preserve unrelated actions;
unprovided business semantics remain pending with PM, while technical mechanisms
remain pending with Contract. A blocked claim does not determine sharing or
other actions on the same screen.

For example, a claimed promotion may retain title, poster, rules, and action
position while changing action availability and feedback. Explain separately
whether a control accepts an informational click and whether a business write
is allowed. A success event can be in-place feedback; select a separate result
page only when the task calls for it.

For configurable pages, identify fixed structure, configured content, optional
regions, and permitted theme/skin variation. Map configuration fields to user
display/behavior or operational effects. Pass implementation and field ownership
to Contract; a repeated OpenPencil layout establishes a visual template only.
Describe the confirmed visual template now, including fixed/optional regions
and the bounded visual properties of a proposed skin. Label proposed choices.
Pending engineering ownership alone does not defer the visual contract.

## Review the produced artifacts

1. Walk the exported previews in journey order. Check entry, action, feedback,
   return, and applicable failures. A trace ID alone is insufficient evidence.
2. Compare each variant with its base screen. Check preserved content and
   legitimate changes; match button behavior, progress, and outcome to PM refs.
3. Inspect the actual Surface shell, components, typography, assets, and tokens
   against the recorded sources. Distinguish current implementation, approved
   target, and placeholder precision. Resolve conflicts or bound the claim.
4. Keep design annotations, example-data labels, and interaction explanations
   outside customer-facing UI where possible; mark example values clearly in
   the preview context. Verify popup close controls and surrounding context.
5. Record structural validation, semantic/visual findings, and Human approval
   separately in the existing Stage Result. Name each remaining visual gap or
   non-visual verification and its owner. Major journey or state failures require
   revision before presenting the work as ready for selection or approval.

Apply these checks to the authorized scope. Static OpenPencil review does not establish
runtime or Browser/E2E acceptance. Preserve the task's existing Human gates.
