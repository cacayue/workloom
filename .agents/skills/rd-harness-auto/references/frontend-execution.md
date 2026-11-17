# Frontend Execution

## Routing and ownership

Use `pi-agent-cli` with `ollama/deepseek-v4.1-flash:1017` for bounded frontend implementation: pages, components, interactions, API consumers and their selected checks. Follow an explicit task executor/model choice first. Pass `--model ollama/deepseek-v4.1-flash:1017 --thinking max` explicitly, using the Pi `frontend` profile. Run the wrapper's read-only preflight; avoid `pi --help` probing because it initializes local credential/model-cache files. Preflight validates requested configuration only; authentication and successful execution need actual provider invocation evidence.

Root owns the objective, permissions, dependencies and final acceptance. One native Worker owns each external task through implementation, verification, recovery and handoff. An independent Reviewer checks the stopped Worker's diff and evidence when the [shared review trigger](task-coordination.md#independent-review-trigger) applies. Keep ordinary implementation feedback in the external conversation to reduce repeated Codex context loading.

For cross-layer work, dispatch the frontend portion when its approved API/design dependencies are ready. Keep backend and shared generated-client ownership explicit. Interface changes or paths outside the permission envelope return to Root under the existing authorization rules. UI design and Pen work continue through their own stage and model-authorization requirements.

## Dispatch

Load the target project's instructions and the installed `pi-agent-cli` entrypoint. Verify the working directory, Git/WIP, tool, authentication and authorized model before implementation. A new session may use a bounded read-only invocation to establish readiness. Preserve unrelated WIP and use an isolated checkout when concurrent writers would overlap; STANDARD keeps its canonical worktree binding.

Pass only the goal, accepted decision/design/API refs, allowed paths, applicable project-instruction refs, relevant source refs, verification commands, expected outputs and stopping conditions. Let Pi read the referenced files in place. When file access is unavailable, provide the applicable source text verbatim, including project scope and artifact constraints, and keep evaluation metadata outside task instructions. Reuse accepted dependencies, existing status values and evidence fields; introduce additional prerequisites or records only under the task's authorization. Keep credentials in approved environment/storage and exclude sensitive data from prompts and returned logs.

For Backoffice modal, drawer and detail work, include the [surface contract](../../../../docs2/handbook/standards/frontend-modal-governance.md) and the relevant [reference card](../../../../docs2/handbook/guides/frontend-surface-reference.md) in the existing brief. Name the reference version, adopted portion, business differences, applicable states and selected checks. Preserve the task’s LIGHT/STANDARD record and runtime authorization.

For modal action changes, pass the existing [container action contract](../../../../docs2/handbook/standards/frontend-modal-governance.md#container-action-contract) ref, parent/child ownership, affected action states and selected composed-container scenarios. The handoff distinguishes component/mock-fixture evidence from required target-runtime and business evidence, naming the verification owner for remaining gaps. Reuse the current task record rather than creating another checklist or artifact.

Use `.agents/skills/agent-tools/pi-agent-cli/scripts/run-pi-agent-cli.sh` from the target worktree with explicit `--cwd`, `--role worker`, `--prompt`, and native `--model ollama/deepseek-v4.1-flash:1017 --thinking max` after `--`. Select tools explicitly for the task and keep the session under its existing evidence directory using `--session-id` and `--session-dir`. The wrapper's default `--approve` does not enforce `allowedPaths`. Check the actual changed files against the permission envelope and account for pre-existing changes before acceptance. Runtime, Browser/E2E, data writes and release keep their existing permissions.

## Continuous execution and recovery

Record the native owner/session separately from the Pi session ID/file, process handle, working directory, requested model/options and provider receipt when available. Preserve the wrapper's sanitized `PI_*` receipts; `PI_PROVIDER_RECEIPT: unavailable` leaves the actual provider model unverified. Use the existing STANDARD Checkpoint/Stage Result execution fields; LIGHT uses its existing concise delivery record and creates no STANDARD checkpoint or `.gos/rd` state.

Keep source reading, implementation, selected checks and one targeted repair in the same Pi session. Reopen its exact session file with `--session <path>` and the same working directory. Resolve a missing session path from execution evidence before resuming; never choose the latest unrelated session with `--continue`.

Return completion, a permission/dependency change or a blocker to Root with a concise summary and evidence refs. Retain raw logs at the task's existing artifact location and inspect relevant excerpts on failure. Record elapsed time and usage when supplied; unavailable provider usage or fees remain `Unknown`.

After a failed targeted repair, quota/auth/model failure or unknown execution state, preserve WIP and return `BLOCKED` or `NEEDS_CONTEXT` with the recovery condition. Root chooses recovery or escalation within existing authorization. Do not automatically substitute Codex implementation or another model. Confirm the external execution stopped before replacement or another writer takes ownership; cancellation includes checking both local and external state.

## Handoff and acceptance

Return changed paths, command exit codes, selected/run/unrun checks, evidence refs, unresolved findings and external execution state. Worker inspects the actual artifacts before handing them to the Reviewer. For adopted surface references, compare the result with the adopted structure and the task’s business behavior; keep source review, rendered evidence and human acceptance distinct. CLI exit zero and a completion message do not establish acceptance.

An independent native Reviewer checks the actual diff, scope, accepted behavior and required evidence after the writer stops when triggered by the project, the user, or a security/permission, money, migration, public-contract or cross-service risk. Keep the existing frontend and vertical-slice QA reports when the project requires them. Use an isolated Antigravity second opinion when selected by the task or applicable stage capability. Root accepts the result against the task's existing criteria. Visual conclusions require actual image input; Browser/E2E evidence and unrun permissions are reported separately. Keep implementation, verification and final acceptance as distinct results.
