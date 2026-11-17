---
name: test-audit
description: "Writing/changing/reviewing/sweeping tests: reject duplicate or implementation-coupled proof; remove test-only production seams."
---

# Test Audit

## 66Cafe authority and scope

[Testing Standards](../../../docs2/handbook/standards/testing-standards.md)
is the sole canonical testing policy. Use its existing Test Intent, Test Change
Set, Test Selection Result, inventory/provenance and runners; this skill adds
a review method, no parallel schema, framework or CI gate. Follow root/scoped
AGENTS and the current Issue authorization. Skill invocation grants no writes
or test execution. Read [CAMPAIGN.md](CAMPAIGN.md) first for campaign work,
then the stage-relevant [audit checklist](references/audit.md).

Stage 0 adoption under [#306](https://github.com/66cafe/66cafe_development/issues/306)
stops after static validation for Human acceptance. Stage 1–8 require their
scoped tasks and phase approval; Stage 4 → 5 requires explicit Human cutover
authorization. Historical #304 is only a class-level static ledger input.
See [source and adaptations](UPSTREAM.md) and [MIT license](LICENSE.openclaw).

- Authoring gates every new/changed test.
- Audits: remove low-value proof in coherent owner batches; never chase deletion counts.
- Whole-subsystem campaign: read [CAMPAIGN.md](CAMPAIGN.md) first.

## Authoring gate

Use Socratic questioning for new tests and existing classifications. Answer from
source and contracts first; ask the user only for unresolved business meaning:

1. Which observable contract and current production caller justify this proof?
2. What plausible wrong implementation would fail which assertion? Could another
   guard, equal fixture values, or a mock hide that error?
3. What evidence could overturn this classification? What remains unproved?
4. Which existing keeper detects the same error, with the same relevant inputs
   and boundary? Name one primary owner per contract at its lowest effective
   boundary; another layer needs a distinct transport/lifecycle risk.
5. What is the simplest sufficient proof? Reuse or extend tables/shared fixtures;
   move proof to the real boundary when a test-only production seam is needed.

Apply Occam's razor to redundant mechanisms while preserving independent failure
signals. Rank review candidates by marginal value and measured cost; use no
deletion quota. Apply the [decision and cost method](references/audit.md#decision-and-cost-method)
when reassessing KEEP or proposing consolidation.

- Use [boundary and cost guide](../../../docs2/handbook/standards/testing-standards.md).
- Regressions must fail pre-fix for intended reason, pass after repair; report
  unavailable baseline proof.
- One owner regression covers bug; never replay at every crossed layer.
- Behavior-preserving refactors should not break test.

## Junk patterns

- Reject self-comparisons, copied inventories, source greps,
  implementation/call-shape assertions, duplicate contracts, test-only seams,
  subject-generated expected values, mocks supplying asserted behavior.
- Fixtures must not fabricate owner receipts/order or claim persistence path
  never writes.
- Negative controls must fail at intended guard; names must match exercised behavior.
- Auditing candidates: use [full checklist](references/audit.md#junk-patterns).

## Retention bar

- Keep independent API, SDK, protocol, config, migration, storage, security,
  platform, default, prompt-byte, generated-language, package, release,
  architecture, observable-ordering contracts. Static/slow ≠ disposable.
- Source inspection must survive identifier-only refactors and guard independent
  user-facing contract.
- Baseline failures may be bugs to repair, not tests to delete.

## Audit and validation

- Before audit edit: read [candidate evidence and workflow](references/audit.md#candidate-evidence);
  inspect full owners/callers/history; record remaining proof before deletion.
- Delete obsolete production seams with tests; never optimize for deletion counts.
- Follow [Testing Standards](../../../docs2/handbook/standards/testing-standards.md);
  preserve checkouts with active test runs. Within current authorization, run
  owner/sibling proof and applicable changed checks, then independently review
  under the [review standard](../../../docs2/handbook/standards/code-review-standard.md).
- Report causes, retained contracts, proof/cost, production versus test LOC,
  follow-ups. Commit/push/land only with task authority.
