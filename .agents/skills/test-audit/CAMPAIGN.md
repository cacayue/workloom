# Test-pruning campaign

Campaign mode audits one complete subsystem's test surface, such as an
approved Coffee.Device behavior boundary. Delivery uses the authorized GitLab
MR scope; Stage 0 adopts the skill only. The value bar, retention bar,
candidate evidence, and validation in [SKILL.md](SKILL.md) apply to every
lane. This file adds the order of work and the lessons of a full campaign.
Each step ends on its completion criterion; do not start the next step early.

## 66Cafe phase entry

[Testing Standards](../../../docs2/handbook/standards/testing-standards.md)
remains the sole testing authority. Reuse existing Test Intent, Test Change Set,
Test Selection Result, inventory/provenance, runner and evidence locations.
Before each stage, read the current management Issue, confirm Human approval
of that scoped stage and the previous Done gate; load this Campaign before
the stage-relevant [audit checklist](references/audit.md). Read-only discovery
cannot authorize edits, test execution, Git writes or live operations.

Stage 0 ends at Human acceptance of the Skill/source/license/static checks.
To start Stage 1: Human accepts #306, then creates or authorizes a scoped Stage 1
task under #303; bind the selected checkout, branch and current HEAD/dirty
state; define one complete subsystem containing the Device receipt behavior,
its in/out scope and every test file; record the baseline commands, execution
budget, dependencies, identity/data scope and evidence destinations using the
existing Test Selection Result. Obtain explicit authorization for the required
execution layers and satisfy Testing Standards preflight before running them.
Unapproved or unavailable layers remain NOT_RUN/BLOCKED, with their gaps kept
open; they cannot count as a completed baseline. #304 supplies historical
class-level static evidence only; it does not complete Stages 1, 2 or 4.

Stage 4 → 5 requires explicit Human approval of the exact cutover scope.
Stage 6 Mutation and Stage 7 defect repairs require their own scoped authority.
Do not install Jev or create a framework, schema, scheduler or test platform.

## 1. Baseline

Record the subsystem's test and support line counts and every test file's
pass/fail state, discovered/executed identities and execution cost at a pinned
approved base SHA. Record blocked/unrun files and reasons separately; keep
baseline failures in their own list for evidence-based attribution. The
upstream Telegram campaign's failures illustrate why failure alone cannot
justify deletion.

Done when every in-scope test file has a recorded baseline result.

## 2. Lanes and inventory

Split the surface into **lanes** along production owner boundaries, not file
prefixes. Use actual 66Cafe ownership and callers to define the lanes; upstream
Telegram lanes are examples only, not a product inventory. Include the
subsystem's cases at shared core boundaries and its QA
and live-proof harness tests.

Done when every test file and QA scenario the subsystem owns belongs to exactly
one lane.

## 3. Read-only ledger per lane

Give each lane to its own read-only agent. The agent reads every assigned test
in full, including parameter tables. It also reads the production owners and
their entry points, callers, history, and CI routing. Each test declaration
goes into a written **ledger** with one mark. A parameterized test (for example
xUnit Theory or Vitest `it.each`) is one declaration
unless its rows need different marks; then mark each row.

- `R`: retain, naming the contract and the bug it catches; a retained test that
  only moves to a better-named file stays `R` with the move noted;
- `F`: retain the contract but repair the assertion, such as a vacuous negative
  that passes when only one of several items is missing;
- `C`: consolidate, naming the owner that absorbs the assertion first: a sibling
  table case, a stronger boundary suite, or the shared owner in another package;
- `D`: delete, naming the proof that remains, or why no contract exists.

Judge a test by its assertions, not its name. One Telegram test named for
retiring a progress window asserted the window was _not_ cleared.

Done when every declaration in the lane has a mark and an evidence line.

## 4. Layer plan per lane

Treat the per-test ledger as input, not as the edit list. A second read-only
pass, starting from the ledger, looks for the redundant **layer**. In Telegram,
several dispatch suites replayed the same shared compositor through one mocked
preview, around stronger real-stream and HTTP-fixture suites. Name the
**keeper** suite for each contract. Prefer the real transport boundary with a
fake network over a mocked collaborator. Correct any ledger errors this pass
finds.

Apply the [decision and cost method](references/audit.md#decision-and-cost-method)
to KEEP as well: test-level validity can coexist with layer-level redundancy.
Preserve the original marks and record proposed changes in existing review
fields, including the counterexample, receiving keeper and unrun proof. Keep
declaration reduction separate from scenario or execution-identity reduction.

Done when each lane plan names its retired files, its keeper per contract, the
assertions to carry into keepers, and the test-only production seams unlocked.

## 5. Cutover

Edit lane by lane. Serialize changes to shared harnesses and support files
through one owner. With each lane, remove the test-only production seams it
unlocks: injection parameters, getters, reset exports, and indirection layers.
Reconcile moved suites with actual local runner routing and test inventories.
Update an existing line-cap baseline only if one applies; do not create one.
Only add missing, durable subsystem ownership rules to its `AGENTS.md` when
the campaign provides evidence, preserving the sole Testing Standards authority.
CI gate changes remain outside this campaign unless explicitly authorized.

Done when every lane plan is applied and each lane's keepers pass.

## 6. Preservation review

Before claiming completion, have independent reviewers compare deleted
coverage against the keepers, one reviewer per boundary group. They look for
contracts that lost their only proof. They also look for new assertions that
cannot fail, such as a rejection row the production code never reaches. The
Telegram review found nine real gaps and one unreachable assertion.

For each restored contract, make one deliberate **mutation** of the production
owner and confirm the keeper goes red. Then restore the source byte for byte.

Done when every reported gap is restored or rejected with source evidence, and
every restored contract has a caught mutation.

## 7. Product defects

A baseline failure that survives into a keeper is a bug report. Fix it at its
owner under a separately authorized defect task (and separate commit only
when Git writes are authorized), and prove it through the real user flow, with a
**control** run that reverts the fix and shows the old behavior. Record
unrelated product discrepancies you find as follow-ups instead of fixing them
in the campaign.

Done when each repaired defect has a failing control and a passing candidate
on the same harness.

## 8. Reconcile and hand off

Campaigns may outlive many base-branch commits. Reconcile with the currently
approved base only under explicit Git authority and repository workflow;
never assume `main` or automatically merge, rebase, commit or push. If the base
modified a retired file, compare its new contracts against the keeper and port
missing protection before retaining the approved deletion. Confirm every new
base regression still has a home; unresolved conflicts block reconciliation.

Select local checks and required gates from Testing Standards for the actual
merged source and affected inputs. The current 66Cafe GitLab CI does not run
product tests; its success cannot replace local test evidence. Repeat live
proof only within current authorization when merged inputs affect that
contract; otherwise record the missing required evidence and block completion.

Expect review tooling to see a truncated file list on a diff this large.
Record maintainer decisions for generic compatibility flags in the GitLab MR evidence
rather than editing gates.

Hand off with the [SKILL.md](SKILL.md) report, plus:

- baseline and final test/support line counts, with production counted separately;
- lanes, retired layers, and keepers;
- preservation gaps found and their mutations;
- product defects with control and candidate proof.

Done when all new base contracts have a keeper, required checks have current
source-matched evidence, conflicts and preservation findings are resolved, and
the handoff records counts, costs, production/test LOC, proof, remaining gaps
and Human acceptance status. Missing required evidence blocks completion.
