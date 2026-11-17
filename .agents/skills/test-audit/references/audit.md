# Audit workflow

- Use after [authoring gate](../SKILL.md#authoring-gate).
- Whole-subsystem campaigns: also require [CAMPAIGN.md](../CAMPAIGN.md).

## Junk patterns

Reject new matches unless [retention bar](#retention-bar) identifies independent
contract. Audit existing matches:

- Assertion-free probes, self-comparisons, identity copiers, subject-generated
  expected values.
- Copied inventories/manifests/export lists; exact source/import/string greps.
- Private predicate/call-shape tests duplicating boundary proof; repeated
  invocations/provider-local replays of shared helpers.
- Test-only exports/globals/wrappers; production paths called only by tests.
- Mocks implementing asserted behavior or pretending distinct APIs match.
- Fixtures supplying receipts, admission, callback ordering owner should produce;
  persistence asserted against store path never writes.
- Capability flags asserted instead of promised delivery/acknowledgement.
- Negative controls passing on unrelated guard or unreachable rejection.
- Names promising behavior inputs/assertions never exercise.

## Retention bar

- Keep independent public API, SDK, protocol, config, migration, storage,
  security, platform, default, prompt-byte, generated cross-language, package,
  release, architecture contracts. Keep observable ordering + credible regressions.
- Source inspection valid when cheapest independent guard of user-facing key,
  byte, path, and survives identifier-only refactoring.
- Static/slow ≠ deletion reason. Baseline failure may be product bug:
  reproduce + repair owner; never delete test for it.

## Candidate evidence

- Before editing: read full test, production owner, entry point, callers,
  callees, siblings, overlapping proof, CI routing, history. Dependency-backed
  claims: inspect dependency source/types. Read root/scoped instructions.
- Record each candidate's:
  - Exact name/location + detectable failure.
  - Non-test callers of covered production/support seam.
  - Stronger remaining owner proof, or why none needed.
  - History/reason it exists + deletion it unlocks.
  - Risk + focused validation command.
- Missing evidence: no deletion. Discovery read-only; report before edits.
  Prefer few high-confidence candidates. Parallel discovery may split independent
  owners.
- Delete obsolete seams/dead paths; move retained regressions to owner;
  consolidate generic package/dependency contracts.
- Prefer net-negative production LOC. Never add replacement implementation tests
  or turn uncertainty into cleanup.

## Decision and cost method

- Treat model/Jev findings as hypotheses. Check the full test and current caller
  path; confidence, votes, a test name or an old passing run cannot settle them.
- Keep the original ledger immutable. In existing review/action fields separate
  contract value, assertion adequacy and evidence status. A valuable contract
  with weak proof is F/FIX (existing MODIFY action); a narrower valid contract
  may remain KEEP with its description corrected. Uncertainty stays deferred.
- For C/D, name the receiving keeper and the input, assertion and boundary it
  preserves. Migrate unique proof first. A green reduced suite alone does not
  establish equivalent defect detection. A retired runtime path needs caller
  migration evidence; old-path tests cannot prove the new path.
- First establish that the proposed counterexample is reachable or required by
  an independent defensive contract. A redundant subcondition alone does not
  justify manufacturing an inconsistent internal return value for a new test.
  For that established contract, isolate the intended guard with valid inputs.
  Preserve an existing multi-invalid/empty-input case if it has an independent
  contract. Use distinct values/order/times when equality could hide a wrong
  source, association or selection. Add only the missing independent signal.
- For regression repairs and Campaign-prescribed restored contracts, use the
  authorized stage's historical defect/control or deliberate break to fail at
  the intended assertion and the repaired candidate to pass. Other audit items
  follow their selected risk-based checks; static classification alone does not
  require executing mutations.
  Compilation errors, skips, zero selected tests and unrelated timeouts do not
  count. Static reasoning remains unexecuted evidence; restore mutations byte
  for byte under Campaign rules.
- Compare declarations, parameter rows/execution identities, fixtures and
  production seams separately. Parameterization may reduce declarations while
  preserving all scenarios. Review the redundant layer as well as each test.
- Measure cost with existing runners and source-matched evidence. First remove
  repeated setup, uncontrolled clocks/waits and state leakage; then consider a
  cheaper sufficient layer or execution tier through Testing Standards. Record
  delayed-detection risk. Do not import upstream time limits or CI assumptions.
- Diagnose intermittent failures in their original order/environment. Repair
  product or fixture causes; retries, weaker assertions and removal cannot stand
  in for diagnosis. Stop when the selected contract and applicable checks are
  satisfied; expand only for changed inputs, failures or a named remaining risk.

## Validation and handoff

- Follow [Testing Standards](../../../../docs2/handbook/standards/testing-standards.md)
  and current stage authorization. Never edit a checkout during an active test
  run. Run owner/sibling tests only within the authorized execution scope.
- Removed source greps/plan assertions: exercise owning executable/dry-run.
- Run `git diff --name-only`, select FOCUSED/AFFECTED/FULL and applicable checks
  from Testing Standards and scoped AGENTS; command truth is the existing
  scripts/config/package.json. Run targeted formatting and `git diff --check`.
  Stage 0 performs Skill/document static checks only; product tests, Mutation,
  Runtime, Browser, Native and E2E are NOT_RUN. Do not install Jev.
- Inspect `git diff --numstat`; independently review using the
  [review standard](../../../../docs2/handbook/standards/code-review-standard.md).
- Report causes, removed categories/seams, retained false positives, proof/cost,
  production versus test/support LOC, GitLab MR state, follow-ups.
- Commit/push/land only when authorized through native maintainer workflow.
  Reconcile with the approved base branch and rediscover before another audit
  batch; Git writes require current task authority.
