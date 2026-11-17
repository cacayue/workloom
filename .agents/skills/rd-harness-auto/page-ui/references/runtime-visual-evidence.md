# Runtime and Visual Evidence

Use this reference for implementation checks, runtime startup, authenticated
capture, visual comparison, and feedback-driven rework.

## Screenshot origin and session boundary

Classify every image before assigning a verdict:

| Origin | Role | Acceptance use |
| --- | --- | --- |
| `DESIGN_REFERENCE` | Target appearance or supplied design direction | Contract and comparison input |
| `USER_SUPPLIED` | User-visible observation from their session or device | Diagnosis and visible-correction review |
| `RUNTIME_CAPTURE` | Current repository-owned runtime captured in an authorized session | Required target-page visual acceptance evidence |

Desktop login state, browser automation state, and a user's browser state can
use separate cookie and storage containers. Probe the selected browser and
record the redirect or target-page result. A login redirect creates an auth
handoff requirement while supplied screenshots continue to support diagnosis.
Current authorized `RUNTIME_CAPTURE` evidence is required before target-page
visual acceptance can close.

## Command finality

Record each check with a unique `Check ID`. Repeated evidence layers are valid.

| State | Meaning |
| --- | --- |
| `PENDING` | Process has not started or evidence is unavailable |
| `RUNNING` | Process or returned session is active |
| `TERMINAL` | Final exit code and output are available |

A command receives `PASS` only when state is `TERMINAL` and exit code is `0`.
Poll every returned session until terminal. Preserve the final command, exit
code, relevant output, and artifact path.

## Runtime identity chain

Use repository-owned runtime commands. For this repository:

```bash
python tools/dev-cli/dev.py runtime status
python tools/dev-cli/dev.py runtime ensure --frontend backoffice-admin
python tools/dev-cli/dev.py service health --service backoffice-admin --json
```

Record the resolved route, runtime/run ID, Git ref, worktree, frontend identity,
and health artifact. An ad-hoc server provides diagnostic evidence and leaves
repository-runtime acceptance open.

## Browser and account execution contract

Use these owners together:

| Concern | Owner | Required evidence |
| --- | --- | --- |
| Runtime, endpoint, and E2E verdict | `python tools/dev-cli/dev.py` | Runtime status/health; gate artifact after an explicitly authorized E2E run, otherwise `NOT_AUTHORIZED` and `E2E_DEFERRED_BY_REPOSITORY_POLICY` |
| Account, tenant, and credential semantics | `docs2/testing/preparation.md` | Execution Profile, semantic identity, tenant, permission, auth evidence |
| Deterministic page assertions and visual capture | Testing Standards-selected executor with all required health channels | Same-tab target snapshot, interactions, complete console/network/runtime observation, viewport screenshots, computed styles |
| Exploratory page QA | `gstack-qa-only` | Scoped report, screenshots, reproduced findings, health summary |

Follow this order:

1. Read `docs2/handbook/standards/testing-standards.md`,
   `docs2/testing/ai-first/index.md`, and
   `docs2/testing/preparation.md`.
2. Run `python tools/dev-cli/dev.py runtime status --json` and
   `python tools/dev-cli/dev.py service health --service backoffice-admin --json`.
3. Select the required AI-first execution Profile. Keep credentials in env or
   the repository auth-state workflow and keep their values out of commands,
   logs, screenshots, and artifacts.
4. Use the selected browser driver to open the exact health endpoint and route, complete or
   reuse the authorized session, assert page identity, exercise required
   interactions, inspect console/network, and capture each required viewport.
5. Record the actual `browser.driver`, the account Profile source,
   execution Profile, semantic identity, auth evidence, console/network
   artifacts, and browser status in `evidence-manifest.json`.
6. When the request or repository policy calls for exploratory QA, invoke
   `gstack-qa-only` with the resolved endpoint and authorized session. For
   `DELTA`, use diff-aware exploration limited to the target route, reopened
   repair or Contract IDs, and directly affected adjacent routes. For `FULL`, use full
   exploration scoped to the target page workflow. Record its report and
   screenshot directory under `exploratory_qa`. Omit this step for a small
   quick fix when focused browser comparison is sufficient.
7. Map every in-scope QA finding to a discrepancy. When
   `ACCEPTANCE_READY` is the requested status, a reproducible open finding
   blocks it; a resolved finding needs recaptured evidence and an accepted
   deviation needs named approval.
8. Use `python tools/dev-cli/dev.py test run` only when the current task explicitly
   authorizes E2E execution. Vertical-slice, complete-user-path, and full-gate
   requirements follow the browser acceptance route. Without authorization,
   record `NOT_AUTHORIZED` and `E2E_DEFERRED_BY_REPOSITORY_POLICY` for E2E.

The selected browser driver owns browser observations. `dev.py` owns repository runtime and
E2E release verdicts. The AI-first account contract owns identity semantics.
`gstack-qa-only` authority is limited to report-only exploration. Fix, commit,
and deployment authority remains with the selected delivery mode.

The optional page-contract template illustrates an explicitly selected
`codex-browser-cdp` session, not the default executor. Record the actual driver.
Under Testing Standards, every browser session records
`runtime_artifact` for exception observations and `pre_action_artifact` for the
tab/session, capture start and inspected action. Set boolean `same_tab`,
`health_complete` and `health_truncated` from the actual evidence. Acceptance
requires true, true and false respectively. These fields summarize linked
evidence; reviewers must inspect that evidence before accepting the summary.

## Quick-fix comparison policy

For a quick fix, run only the evidence layers that can observe the reported
problem. After source verification, the normal browser comparison sequence is:

1. repository runtime and health resolution;
2. AI-first identity and authorization resolution;
3. deterministic repair or contract assertions using the selected browser driver;
4. captures at the affected viewport and state;
5. before/after comparison and discrepancy closure.

Use `gstack-qa-only` only when the requested scope or repository policy calls
for a report-only exploratory sweep. A small visual fix does not require a
full-page exploratory report by default.

An explicit user deferral records `DEFERRED_BY_USER`. Missing runtime, account,
permission, route, browser setup, or terminal command evidence records
`BLOCKED` with the first recovery command. Human review records
`PENDING_HUMAN_REVIEW` until a named reviewer accepts the stated regions.

The existing `ACCEPTANCE_READY` and `ACCEPTED` promotion rules apply when the
optional page-contract mode or a repository workflow explicitly requests those
states; they are not mandatory gates for every quick fix.

## Authenticated page identity

Before a screenshot counts as target-page evidence, record:

- expected and resolved route;
- visible heading or stable page test ID;
- tenant scope and permission context;
- relevant API request or committed query identity;
- runtime/run ID;
- confirmation that the target page was reached.
- the actual browser driver and the selected AI-first account
  Profile/auth evidence.

Login, tenant selection, redirects, errors, and loading screens are evidence for
their visible state. They keep target-page visual acceptance blocked.

## Visual comparison

Use the canonical Testing Standards Browser Acceptance protocol for same-tab,
pre-action Console/Network/Runtime capture and event pagination. Record the
observed window and completeness with the visual result. A truncated capture
leaves whole-window health blocked even when the screenshot looks correct.

For approved-design acceptance, resolve the approval reference, `.fig` source
revision and frame ID before comparing. Candidate previews support exploration;
an exported candidate image supports approved acceptance only when its source
is verified to match the approved design. Keep the design and runtime images
available for actual visual inspection; text descriptions alone leave the
visual verdict unknown.

Record CSS viewport, DPR, exported image dimensions and any resize/crop scale
separately. Match route, identity, data and UI state. Observe font readiness and
computed font family, theme/color scheme, locale, animation/loading state,
browser version and capture timing. Wait for the target state and fonts;
unmatched data or rendering conditions limit the affected comparison.

Compare regions in this order:

1. shell and region geometry;
2. content and data semantics;
3. interaction and overlays;
4. color, typography, spacing, alignment, and icons;
5. responsive and lifecycle states.

Capture the viewport configured by the browser. Derive responsive assertions
from the target artifacts and repository Source of Truth. For disputed visual
properties, record computed `font-family`, size, weight, foreground/background
colors, spacing, radius, and rendered icon/component identity.

For every compared region, record `region_id`, linked discrepancy IDs, target
crop, candidate crop, and the fixed fixture or authorized runtime data state.
For icons, include the production component and icon identifier. For charts,
include the selected render state and the target-derived mark specification.

Use region overlays or image diffs as quantitative supporting evidence. Keep the
repair assertion, or the contract assertion in `contract` mode, as the
acceptance authority; universal pixel thresholds are too brittle across fonts
and rendering environments.

Start with expected structure and visible state, measure disputed geometry,
then inspect the corresponding screenshots. A 2x export of a 430×842 CSS frame
is an 860×1684 image; compare positions in CSS pixels after accounting for
scale. Record expected and actual values for meaningful differences. Separate
content-state mismatches from confirmed layout or token defects.

## Feedback loop

Maintain one discrepancy row per repair ID and category; use Contract IDs when
the optional `contract` mode is active. On new user feedback:

1. map each complaint to target, current, and candidate evidence;
2. set affected discrepancy rows to `OPEN`;
3. reopen prior visual and manual verdicts for those repair or contract IDs;
4. implement the scoped correction;
5. rerun terminal checks and capture affected regions;
6. set `RESOLVED` with new evidence or `DEVIATION_ACCEPTED` with approval.

Record the screenshot origin and affected repair or Contract IDs in each
recapture.

Before each authorized patch, identify the affected element, observed mismatch,
likely cause, smallest correction and same-condition recheck. Keep only the
task's scoped Git patch; discard a worsening patch without reverting concurrent
work. Stop as soon as acceptance is satisfied. Use at most three targeted repair
rounds unless the task states another budget; exhaustion leaves unresolved
findings and their FAIL/BLOCKED result visible. Product or design decisions
outside the current scope return to the owner before further changes.

Run `scripts/validate_evidence_manifest.py --stage acceptance-ready` before
`ACCEPTANCE_READY` and `--stage accepted` before `ACCEPTED`.
