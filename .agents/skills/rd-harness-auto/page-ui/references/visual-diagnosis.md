# Visual Diagnosis for Feedback-led Reconstruction

Use the semantic-copy section during initial and follow-up scoped visual
review. For visual feedback or correction requests, select the other relevant
sections and diagnose the affected region against production facts before
changing code. Record findings in the existing discrepancy ledger; use the
feedback delta when processing user corrections.

## Information hierarchy

Organize the page around the next user decision. For analytical workspaces, use:

1. the known, actionable metric or exception;
2. the scope and time context required to interpret it;
3. trend and comparison evidence;
4. detail, diagnostics, and secondary dimensions.

When a primary metric is unavailable while a known actionable metric exists,
give the known actionable metric the primary position. Keep the unavailable
metric visible with a lower visual weight and a governed state explanation.
For example, a known pending-refund amount belongs ahead of an unknown net-flow
summary when it drives the operator's immediate follow-up.

For list CRUD, prioritize query scope, record distinction, state, and available
record/bulk actions. For tree CRUD, prioritize hierarchy, selected-node context,
and workbench actions. For general pages, derive the hierarchy from the primary
workflow and target basis.

An unavailable state has a source or permission explanation. It does not
displace known operational facts solely because it appeared first in a reference
image.

## Semantic copy, necessity, and repeated descriptions

Before assigning ownership or changing wording, apply the root [Visible
Content](../../../../../DESIGN.md#visible-content) rule to decide whether the
text is needed. Retain necessary error, risk, accessibility, and business-state
feedback; check placement and repetition only after this decision.

Assign each text layer one job:

| Layer | Job |
| --- | --- |
| Page title | Establish the operational purpose |
| Subtitle | State scope, denominator, freshness, or governed state |
| Table header | Identify a field or measure |
| Legend | Identify a visual series |
| Inspector or row detail | Explain the selected record or exception |

For a subtitle that only enumerates table columns, cards, or legend entries,
first determine whether a subtitle has a distinct reading task. Omit it when it
adds no task, decision, state, or accessibility value. When it is needed,
rewrite it with scope, freshness, denominator, or action guidance. Retain a
repeated term only when it changes meaning at a different layer.

## Color roles and contrast

Use semantic roles before choosing a hue:

| Role | Visual purpose |
| --- | --- |
| Brand and action | Navigation, selected controls, primary actions |
| Data comparison | Series distinction and quantitative reading |
| Status | Success, warning, risk, unavailable, and exception state |
| Surface | Canvas, cards, separators, and hierarchy |
| Text and line | Reading contrast and quiet structure |

Reserve high chroma for action, status, and the small number of data marks that
need comparison. Use lower chroma for large surfaces and supporting series.
Keep contrast sufficient for labels, values, grid lines, and selected states at
the intended density. Pair a dark brand shell with a lighter neutral workspace
when it improves scanability; validate the actual semantic tokens and current
component states before changing shared tokens.

## Density, whitespace, and analytical tables

Whitespace expresses grouping when it separates decisions or reading levels.
Sparse operational queues gain value from content-height rows and one useful
secondary fact, such as age, owner, or reason. Keep sidebars aligned to their
own content rather than stretching them to a neighboring grid.

Keep critical fields visible in the matrix. Move technical timestamps and
secondary fields to an inspector when the table becomes dense. Use compact,
single-line timestamp formatting where the contract requires scanability.

## Feedback verdict record

For each correction, record all of the following:

| Field | Required content |
| --- | --- |
| User decision | The latest requested outcome, classified as `PRESERVE`, `CHANGE`, or `RETIRE` |
| Production fact | Source, permission, token, route, or data constraint that governs the outcome |
| Affected Contract IDs | Only the regions, data, visual, or responsive IDs that changed |
| Diagnostic category | Hierarchy, copy, color, density, table, responsive, or state |
| Evidence | The focused source check and capture required to restore the verdict |

Use the feedback wording to identify intent. Use the diagnostic category to
choose the acceptance assertion. Keep subjective visual judgment in the audit
and capture review; keep manifest validation structural and deterministic.
