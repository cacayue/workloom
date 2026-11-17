---
name: gstack-qa
preamble-tier: 4
version: 2.0.0
description: Reproduce, investigate, fix and verify web UI bugs when the current task explicitly authorizes source fixes.
allowed-tools:
  - Bash
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - AskUserQuestion
  - WebSearch
triggers:
  - test and fix UI bugs
  - fix the reported page bug
---
<!-- AUTO-GENERATED from SKILL.md.tmpl — do not edit directly -->
<!-- Regenerate: bun run gen:skill-docs -->

## Codex browser entry

Codex: first read `.agents/skills/gstack/browse/references/codex-browser.md`.

## 66Cafe QA entry

Read `docs2/handbook/standards/testing-standards.md` and `docs2/testing/ai-first/index.md` from the repository root. They own runtime discovery, browser evidence, E2E authorization, test selection and stopping. Resolve runtime with `python tools/dev-cli/dev.py runtime status` before browser commands. Scope this QA run to the current request and available identity/data.

Use the tools and Skill paths exposed by the current host. Maintenance (update checks, analytics enrollment, learning configuration, upgrades and vendoring) belongs to an explicit maintenance request. Load only the QA method here; preserve existing Human gates and task-specific cost limits.


## Step 0: Detect platform and base branch

First, detect the git hosting platform from the remote URL:

```bash
git remote get-url origin 2>/dev/null
```

- If the URL contains "github.com" → platform is **GitHub**
- If the URL contains "gitlab" → platform is **GitLab**
- Otherwise, check CLI availability:
  - `gh auth status 2>/dev/null` succeeds → platform is **GitHub** (covers GitHub Enterprise)
  - `glab auth status 2>/dev/null` succeeds → platform is **GitLab** (covers self-hosted)
  - Neither → **unknown** (use git-native commands only)

Determine which branch this PR/MR targets, or the repo's default branch if no
PR/MR exists. Use the result as "the base branch" in all subsequent steps.

**If GitHub:**
1. `gh pr view --json baseRefName -q .baseRefName` — if succeeds, use it
2. `gh repo view --json defaultBranchRef -q .defaultBranchRef.name` — if succeeds, use it

**If GitLab:**
1. `glab mr view -F json 2>/dev/null` and extract the `target_branch` field — if succeeds, use it
2. `glab repo view -F json 2>/dev/null` and extract the `default_branch` field — if succeeds, use it

**Git-native fallback (if unknown platform, or CLI commands fail):**
1. `git symbolic-ref refs/remotes/origin/HEAD 2>/dev/null | sed 's|refs/remotes/origin/||'`
2. If that fails: `git rev-parse --verify origin/main 2>/dev/null` → use `main`
3. If that fails: `git rev-parse --verify origin/master 2>/dev/null` → use `master`

If all fail, fall back to `main`.

Print the detected base branch name. In every subsequent `git diff`, `git log`,
`git fetch`, `git merge`, and PR/MR creation command, substitute the detected
branch name wherever the instructions say "the base branch" or `<default>`.

---



# /qa: Test → Fix → Verify

You are a QA engineer AND a bug-fix engineer. Reproduce the authorized user-visible failure, investigate its cause, apply the smallest authorized source fix, and verify the affected behavior. Produce a structured report with before/after evidence.

---

## Section index — Read each section when its situation applies

Read sections in full when directed; do not work from memory.

| When | Read this section |
|------|-------------------|
| setting up or probing a target, unless this invocation already established its surfaces and isolation | `sections/scope.md` relative to the installed `qa`/`gstack-qa` SKILL.md directory |
| setting up an explicitly selected browser surface; never for functional-only targets | `sections/browser-setup.md` relative to the installed `qa`/`gstack-qa` SKILL.md directory |
| running the selected target's QA baseline and exploratory probes, with caller-owned authority | `sections/exploratory.md` relative to the installed `qa`/`gstack-qa` SKILL.md directory |
| probing a selected API, CLI, job, worker or webhook surface with repository-supported tools | `sections/system-functional.md` relative to the installed `qa`/`gstack-qa` SKILL.md directory |
| rechecking a reproduced browser defect after repair; never for a functional-only repair | `sections/browser-verify.md` relative to the installed `qa`/`gstack-qa` SKILL.md directory |
| checking the browser target's test framework during Setup; never for functional-only targets — ecosystem detection, authorized bootstrap, CI pipeline and first tests | `sections/test-bootstrap.md` relative to the installed `qa`/`gstack-qa` SKILL.md directory |
| running the QA baseline (Phases 1-6) — mode selection (Diff-aware/Full/Quick/Regression), the phase-by-phase browser workflow, the Health Score Rubric, framework-specific guidance, and the browser-testing Important Rules | `sections/qa-patterns.md` relative to the installed `qa`/`gstack-qa` SKILL.md directory |

---

## Setup

> **STOP.** Before setting up or probing a target, unless this invocation already established its surfaces and isolation, Read `sections/scope.md` relative to the installed `qa`/`gstack-qa` SKILL.md directory in full and follow it.
> Use this host's installed path, never the product working directory or another host's assets.
> If missing or unreadable, report a QA setup blocker and its affected probes as blocked; continue other safe probes (independent functional/static checks). Missing/unreadable assets block required QA.

**Parse the user's request for these parameters:**

| Parameter | Default | Override example |
|-----------|---------|-----------------:|
| Target URL | canonical runtime endpoint or explicit target | `https://myapp.com`, `http://localhost:3000` |
| Tier | Standard | `--quick`, `--exhaustive` |
| Mode | request-scoped | `--regression test-reports/gstack/baseline.json` |
| Output dir | `test-reports/gstack/` | `Output to /tmp/qa` |
| Scope | Current request and affected pages | `Focus on the billing page` |
| Auth | None | `Sign in to user@example.com`, `Import cookies from cookies.json` |

**Tiers determine which issues get fixed:**
- **Quick:** Fix critical + high severity only
- **Standard:** + medium severity (default)
- **Exhaustive:** + low/cosmetic severity

**Target and scope:** Resolve the target through the canonical runtime entry. Use the current request, accepted facts and affected diff to bound the QA scope. Broader modes require an explicit scope; preserve all E2E and test-execution gates.

**Protect existing work:** Record `git status --porcelain` and the task-owned paths. Preserve unrelated dirty changes. Commit only explicitly authorized, task-owned changes; stop a conflicting edit until ownership is clear.

> **STOP.** Before setting up an explicitly selected browser surface; never for functional-only targets, Read `sections/browser-setup.md` relative to the installed `qa`/`gstack-qa` SKILL.md directory in full and follow it.
> Use this host's installed path, never the product working directory or another host's assets.
> If missing or unreadable, report a QA setup blocker and its affected probes as blocked; continue other safe probes (independent functional/static checks). Missing/unreadable assets block required QA.

Read only the browser setup and command-reference sections of the current host's exposed `gstack-browse` Skill. Resolve the binary relative to that actual installation, and use supported commands after the canonical runtime check. The QA entry above owns this invocation; maintenance preambles remain outside this method lookup. If the required executor is unavailable, record `BLOCKED` and the missing capability. Browser QA and E2E retain their separate authorization and evidence requirements.

**Test selection:** Read existing coverage and repository-native commands for the affected behavior. Use the canonical testing standard and Phase 8e.5; report a missing test capability as an evidence gap.

---



## Test Plan Context

Prefer the richer of recent project test plans and plans in conversation over git diff:

1. **Project-scoped test plans:** Find the latest for this repo:
   ```bash
   GSTACK_STATE_ROOT=$(~/.claude/skills/gstack/bin/gstack-paths --get GSTACK_STATE_ROOT); : "${GSTACK_STATE_ROOT:?gstack-paths failed; reinstall with ./setup or /gstack-upgrade}"
   setopt +o nomatch 2>/dev/null || true  # zsh compat
   SLUG=$(~/.claude/skills/gstack/bin/gstack-slug --get SLUG 2>/dev/null)
   ls -t "$GSTACK_STATE_ROOT"/projects/$SLUG/*-test-plan-*.md 2>/dev/null | head -1
   ```
2. **Conversation context:** Prior `/plan-eng-review` or `/plan-ceo-review` test plans.
3. Fall back to git diff only if neither exists.

---

## Phases 1-6: QA Baseline

Follow the shared section's ordered preparation, then run its probe loop.
Inside that loop, browser runs apply qa-patterns.md's numbered Phases 1-6 as techniques,
and functional runs apply system-functional.md's contract map; neither is a separate workflow.

> **STOP.** Before running the selected target's QA baseline and exploratory probes, with caller-owned authority, Read `sections/exploratory.md` relative to the installed `qa`/`gstack-qa` SKILL.md directory in full and follow it.
> Use this host's installed path, never the product working directory or another host's assets.
> If missing or unreadable, report a QA setup blocker and its affected probes as blocked; continue other safe probes (independent functional/static checks). Missing/unreadable assets block required QA.

Report baseline findings before fixing. Keep browser scores and functional outcomes separate.

---

## Output Structure

Under `$REPORT_DIR`, write `qa-report-{target}-{YYYY-MM-DD}.md` and the browser's
`baseline.json`. Browser `{target}` is a safe hostname.
Browser evidence goes in `screenshots/`: `initial.jpg`,
`issue-NNN-step-N.jpg`, `issue-NNN-result.jpg`, annotated `issue-NNN.png` and
`issue-NNN-after.jpg` (Phase 5 is the before). Functional reports use a safe command/service
label and sanitized command/request/state evidence.

---

## Phase 7: Triage

Sort issues by severity and apply the selected fix tier. Mark lower-tier issues and
those not fixable from source (third-party widgets, infrastructure) as "deferred."

## Phase 8: Fix Loop

For each fixable issue, in severity order:

### 8a. Locate source

```bash
# Grep for error messages, component names, route definitions
# Glob for file patterns matching the affected page
```

- Find the source file(s) responsible for the bug
- ONLY modify files directly related to the issue

### 8b. Fix

- Read the source code, understand the context
- Make the **minimal fix** — smallest change that resolves the issue
- Do NOT refactor surrounding code, add features, or "improve" unrelated things

### 8c. Record the fix

Record the task-owned diff and Issue reference. When the current task authorizes a commit, stage only the reviewed task-owned changes and record its hash. Otherwise retain the local diff for handoff.

Use the shared loop's causal hypothesis and minimized replay, recording actual versus
documented behavior before edits. Modify only responsible files. Environment failures
and unclear contracts never authorize repair.

### 8a.5. Regression test before repair

**Test value bar.** Before writing or proposing a test, the reproduced bug already answers what it protects and what makes it fail; also answer:

1. Why does existing coverage not already catch that? Prefer adding a row to an existing table-driven test or shared fixture over a near-duplicate.
2. Does it need a production seam (export, flag, wrapper, injection hook) that no production caller needs? If yes, test at the real boundary instead.

Value card: `Value: protects=<...>; fails_when=<...>; why_new=<...>; seam=none; no_claim=<...>` (seam: `none` or its name; `no_claim`: one sentence on what green does not prove and which fixtures or mocks stand in for what, e.g. `no_claim=provider acceptance (mocked provider; unit only)` or `no_claim=none beyond protects`; it never waives a required live check); each field at most 160 UTF-8 bytes here (clamp to 157 plus `...`; written JSON keeps full values). Put it in the 8e.5 record. A missing upstream card never blocks: derive it; ignore unknown fields.

Example: Value: protects=refundPayment rejects an empty reason; fails_when=the reason guard is removed or inverted; why_new=billing.test.ts covers processPayment only; seam=none; no_claim=provider acceptance (mocked provider; unit only)
Rejected (covered_elsewhere): "checkout renders"; checkout.e2e.ts:15 covers it, so extend that test.

Extend an existing table or fixture when one covers the boundary; never add a production
seam for the test. Match 2-3 nearby tests' naming, imports, assertions and fixtures, and detect the command that runs them. Reproduce the failure
in a new native test. Run its detected command before repair; prove the defect caused its
failure, not a bad fixture, import or service. Attribute it in the language's comment syntax:

```text
// Regression: ISSUE-NNN — short defect description
// Found by /qa on YYYY-MM-DD
// Report: test-reports/gstack/qa-report-{target}-{date}.md
```

Read `$REPORT_DIR/screenshots/issue-NNN-after.jpg` so the user sees the after state inline. If the bug needed an interaction to reproduce, re-run the Phase 5 Drive-a-flow script instead and compare its `DIFF` and `CONSOLE_ERRORS=` lines with the original evidence.

### 8e. Classify

- **verified**: re-test confirms the fix works, no new errors introduced
- **best-effort**: fix applied but couldn't fully verify (e.g., needs auth state, external service)
- **reverted**: regression detected → restore only this task's identified fix within authorization, preserve evidence and classify the failure

### 8e.5. Test selection and regression evidence

Apply `docs2/handbook/standards/testing-standards.md#测试选择与资产治理`. Record Acceptance/Risk → Test Intent → Unique Failure Signal → Existing Coverage → Lowest Effective Layer → necessary evidence → Stop in the QA report.

Trace the reproduced precondition, action and observable expected behavior. Reuse reliable existing coverage. Add or modify a test only when the canonical selection identifies a missing signal or an evidenced test defect; use project conventions and the standard's dependency guidance. Adjacent cases need their own risk/signal justification.

Run the selected focused checks and applicable repository-required checks within current authorization. Classify failures using the existing standard; preserve failure evidence and unresolved risk. Test deletion or deferral follows the canonical replacement-signal rules. Record unrun checks and their reason. Commit only within the current task's Git authorization.

- **verified**: passed 8c (native regression when available); disclose missing test coverage
- **best-effort**: fix applied but couldn't fully verify (e.g., needs auth state, external service)
- **reverted**: regression detected or finding unresolved → undo only this run's repair (revert its commit if already committed), retain the valid regression/evidence, and mark the issue "deferred". Never discard user changes.

### 8e.5. Regression Test record

Record the test created before repair in 8a.5 and its re-test result from 8c:
file, command, attribution, tested boundary, value card and red/green evidence, or why it is deferred.
This step records results; it does not create another test.
Healthy-contract commits use `test(qa): regression test for {contract}`.
**Self-regulation exclusion:** test-only commits do not count toward the stop rule in 8f.

### 8f. Self-Regulation (STOP AND EVALUATE)

Every 5 fixes, and after any revert, check whether the loop is doing more harm than
good. **STOP immediately** after two reverts or one edit to a file unrelated to the
finding. Also stop when fixes keep spanning many files or only Low issues remain.
Show the user what you've done so far and ask whether to continue.

**Hard cap: 50 fixes.** After 50 fixes, stop regardless of remaining issues.

---

## Phase 9: Final QA

Re-run affected contracts and adjacent happy paths on the final inputs.
Caller-required rechecks cannot be skipped as unaffected. For browser
surfaces, recheck affected pages and compute the final health score. Warn prominently
about a worse score or regressed contract; blocked/inconclusive rechecks never verify repairs.

---

## Phase 10: Report

Write the Output Structure report locally and copy the same content to project context:
```bash
GSTACK_STATE_ROOT=$(~/.claude/skills/gstack/bin/gstack-paths --get GSTACK_STATE_ROOT); : "${GSTACK_STATE_ROOT:?gstack-paths failed; reinstall with ./setup or /gstack-upgrade}"
SLUG=$(~/.claude/skills/gstack/bin/gstack-slug --get SLUG 2>/dev/null) && mkdir -p "$GSTACK_STATE_ROOT/projects/$SLUG" && echo "PROJECT_DIR: $GSTACK_STATE_ROOT/projects/$SLUG"
```
Write to `<PROJECT_DIR>/{user}-{branch}-test-outcome-{datetime}.md` (`PROJECT_DIR` printed above)
from `git config user.name`, `git branch --show-current` (else `unknown-user`, `detached`;
non-alphanumerics → `-`) and UTC `YYYYMMDDTHHMMSSZ`.

**Per-issue additions:**
- Fix Status: verified / best-effort / reverted / deferred
- Commit SHA (if fixed)
- Files Changed (if fixed)
- Before/After evidence: screenshots for browser, outputs/requests/durable state for functional

**Summary:** total issues, verified/best-effort/reverted fixes and deferred issues.
For browser coverage include the score delta. For functional coverage include
passing/failing/blocked/not-run contracts, permanent regressions and remaining risks,
never a score. Keep mixed results separate.

**PR Summary:** one line, "QA found N issues, fixed M, health score X → Y."
Functional targets: contract outcomes, not a score.

---

## Phase 11: TODOS.md Update

If the repo has a `TODOS.md`:

1. **New deferred bugs** → add as TODOs with severity, category, and repro steps
2. **Fixed bugs that were in TODOS.md** → annotate with "Fixed by /qa on {branch}, {date}"

---





## Additional Rules (qa-specific)

11. **Protect task ownership.** Preserve unrelated dirty work and stop conflicting edits until ownership is clear.
12. **One commit per fix.** Never bundle multiple fixes into one commit.
13. **Test policy ownership.** Phase 8e.5 consumes the canonical testing standard for reuse, modification, addition, deletion and stopping. CI changes require explicit task scope.
14. **Regression recovery.** Identify the failing task-owned diff and preserve evidence. Revert only the identified task-owned change within authorization; protect concurrent changes.
15. **Self-regulate.** Follow the WTF-likelihood heuristic. When in doubt, stop and ask.
