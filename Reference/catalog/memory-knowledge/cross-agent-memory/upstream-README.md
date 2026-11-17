# Cross-Agent Memory

## Switch coding agents without making your project start over

You spend a week in Claude Code. It ships new features, learns the repository,
and records why key decisions were made. Then you return to Codex, Kimi Code, or
Antigravity—and the agent sees the latest files but not the history behind them.
It repeats old mistakes, questions intentional decisions, or implements the next
feature from an outdated mental model.

Cross-Agent Memory gives every coding-agent system one shared, verified memory
of the repository while letting each system keep its own native memory.

```text
Claude Code native memory ─┐
Codex native memory ───────┼──► verified shared project memory ◄──► repository
Kimi Code native memory ───┤
Antigravity memory ────────┘
```

The shared layer is ordinary Markdown tracked in Git. It records durable
repository knowledge: architecture, feature history, decisions and rationale,
system maps, recurring gotchas, verified outcomes, and working agreements.

## Keep native memory enabled

Cross-Agent Memory does not replace proprietary native or auto-memory.

When your privacy and organization policies allow it, enable the built-in memory
in every agent system you use. Each harness can optimize recall, consolidation,
summaries, preferences, and context selection for its own model. That
client-specific memory helps the current agent perform at its best.

The shared layer solves a different problem: it carries verified project
knowledge across agent boundaries.

| Layer | Best at | Visible to |
|---|---|---|
| Native or auto-memory | Model-specific recall, personal workflow patterns, client-local history | One agent system |
| Cross-Agent Memory | Repository-wide decisions, rationale, feature history, gotchas, current verified knowledge | Every agent working in the repository |
| Live evidence | What is actually true now | Whoever checks it |

Recommended trust order:

1. Current code, Git, tests, CI, APIs, databases, and runtime evidence.
2. Cross-Agent Memory.
3. Native memory from the current client as a useful but potentially stale lead.

## A shared memory, not a shared native-memory folder

Different agent systems use different formats, lifecycle hooks, consolidation
strategies, and retrieval logic. Pointing them at the same writable native store
would mix incompatible schemas, transient work, and stale conclusions.

Cross-Agent Memory keeps those stores separate. Agents promote useful knowledge
into the shared layer only after verification.

This creates a practical consensus:

- every agent reads the same client-neutral project knowledge;
- native memories contribute candidate lessons;
- live evidence resolves disagreements;
- durable conclusions are reconciled back into Git;
- obsolete shared facts are corrected instead of silently surviving.

Consensus does not mean agents vote on reality. It means all clients converge on
the same reviewed evidence and owner decisions.

## Designed for an open-ended agent stack

The model is not tied to two products. It is designed for:

- Claude Code;
- OpenAI Codex;
- Kimi Code;
- Antigravity;
- Cursor and other repository-aware coding agents;
- future harnesses that can read repository instructions and Markdown.

Agent Skills-compatible clients can install the bundled skill directly. Other
clients only need a small adapter that tells them when to read and update the
shared memory.

## How it works

1. The current harness loads its own native memory normally.
2. The agent reads the repository's canonical instructions.
3. It opens the shared memory index and only the topics relevant to the task.
4. It verifies mutable facts against the live repository and external state.
5. After a durable decision, verified feature, incident lesson, or corrected
   belief, it runs the appropriate shared-memory lifecycle operation.
6. The next agent system starts with the same repository-wide understanding.

Shared memory is updated on meaningful events, not after every message and not
on a blind timer.

The lifecycle has seven explicit operations:

- **Bootstrap** seeds an empty or scaffold-only layer from verified evidence.
- **Recall** routes through the index and loads only relevant topics.
- **Promote** adds newly verified durable knowledge.
- **Reconcile** corrects drift and conflicts against live evidence.
- **Consolidate** links, splits, merges, and distills related knowledge.
- **Retire** marks obsolete knowledge historical or superseded.
- **Audit** checks routing, freshness, evidence, and secret hygiene.

The shared layer can hold semantic knowledge, distilled episodic outcomes, and
reflective rationale or lessons. `MEMORY.md` is the routing index, not the whole
memory. Deterministic index routing and repository search come first. A future
lexical, vector, or graph index may improve recall after measured misses, but it
must remain a rebuildable derivative of Markdown and Git.

See [Research foundations](https://github.com/VladimirGutuev/cross-agent-memory/blob/ff4fabf8e5fd3218be1b2c6bd6eb6b60df3ff215/RESEARCH.md) for the primary papers behind these
choices, the ideas already adopted, and the benchmark gates for future
lexical, vector, temporal, or graph retrieval.

## Install the Agent Skill

From the root of your project:

```bash
npx skills add VladimirGutuev/cross-agent-memory@cross-agent-memory --agent "*" --yes
```

Install the separate unfinished-work skill only when you want explicit
mid-feature transfers:

```bash
npx skills add VladimirGutuev/cross-agent-memory@cross-agent-handoff --agent "*" --yes
```

On Agent Skills-compatible clients, installing the handoff skill makes its
compact metadata discoverable; the detailed workflow should load only when its
trigger matches. The skill itself also contains a fail-fast gate for unrelated
work.

Then ask an agent:

```text
Use $cross-agent-memory to initialize shared project memory in this repository.
Keep every client's native memory separate and recommend leaving it enabled.
```

For manual installation, keep the canonical skill in
`.agents/skills/` and link or adapt it into each client's project-skill
directory. Do not maintain divergent copies.

## First run: structure is not memory

Initializing creates `MEMORY.md`, `topics/`, and the handoff directories. At that
point the validator reports a valid layer, but no agent knows anything new: your
project's decisions, incidents, and history are still only in Git, in your head,
and in one client's native memory.

The second step is the one that pays off:

```text
Use $cross-agent-memory to bootstrap this repository's shared memory.
Work from merged pull requests, release and CI evidence, existing docs, and your
own native memory as candidates only. Verify every claim against the live
repository before promoting it, keep volatile numbers as dated checkpoints, and
tell me which domains you covered and which you deliberately left out.
```

Bootstrap decomposes the project by durable domain rather than by past session,
verifies each candidate against live evidence, and records what could not be
verified as a dated historical checkpoint instead of silently promoting it.

The validator distinguishes the two states for you. A layer that is structurally
valid but carries no re-openable evidence reports:

```text
[WARN] No topic cites re-openable evidence; bootstrap this layer from verified
       project sources

Coverage: 1 topic(s): 1 active, 0 historical, 0 superseded; 0 cite evidence.
```

Treat that line, not the green result, as the signal that the layer is ready.

## Shared repository layout

```text
docs/agent-memory/
  MEMORY.md
  topics/
  handoffs/
    active/
    archive/
```

- `MEMORY.md` is a compact routing index.
- `topics/` contains verified, durable, client-neutral repository knowledge.
- The machine-managed `Active handoffs` block in `MEMORY.md` points only to
  unfinished work that is currently transferable.
- `handoffs/active/` optionally carries unfinished feature state between agents.
- `handoffs/archive/` preserves closed or superseded transfers.

A neutral starter is available in
[`starter/docs/agent-memory`](https://github.com/VladimirGutuev/cross-agent-memory/blob/ff4fabf8e5fd3218be1b2c6bd6eb6b60df3ff215/starter/docs/agent-memory).

## What belongs where

Put in Cross-Agent Memory:

- architectural decisions and why they were made;
- implemented features and verified behavior;
- repository and system maps that are expensive to reconstruct;
- recurring bugs, failed approaches, and prevention rules;
- current integration boundaries and important historical context;
- user or team working agreements needed by every agent.

Keep in native memory:

- client-specific summaries and retrieval metadata;
- model-specific workflow preferences;
- raw session history and short-lived observations;
- proprietary consolidation artifacts.

Keep out of both committed shared memory and public repositories:

- credentials, private keys, cookies, or signed URLs;
- unnecessary personal or customer data;
- raw private transcripts;
- unverified speculation presented as fact.

## Optional feature handoff

Most switches do not need a handoff: shared memory and current Git state are
enough. `cross-agent-handoff` is a separate, narrowly triggered skill. Its body
is needed only when the user explicitly transfers or resumes work, names a
handoff, or an active index pointer clearly matches the task. A new unrelated
task must not enumerate or open handoffs.

A handoff records the exact worktree, branch, SHAs, dirty state, scope,
verification evidence, failed attempts, and next safe action. It transfers
context—not authority to push, deploy, delete, pay, call, or mutate external
systems.

## Validate

PowerShell 7 on Windows, macOS, or Linux:

```powershell
pwsh -NoProfile -File `
  .agents/skills/cross-agent-memory/scripts/validate-memory.ps1
```

Windows PowerShell 5.1:

```powershell
powershell -ExecutionPolicy Bypass -File `
  .agents/skills/cross-agent-memory/scripts/validate-memory.ps1
```

Validate optional handoffs independently:

```powershell
pwsh -NoProfile -File `
  .agents/skills/cross-agent-handoff/scripts/validate-handoffs.ps1
```

## Measure routing before buying an index

The validator proves the layer is well formed. It cannot tell you whether a real
question would reach the topic that holds the answer. A routing benchmark does:

```powershell
pwsh -NoProfile -File `
  .agents/skills/cross-agent-memory/scripts/run-benchmark.ps1
```

Write questions from real work into `<memory root>/benchmark/questions.json`,
including **abstention questions** whose answer must not be in memory. The runner
scores index descriptions, cue anchors, topic bodies, and BM25 side by side, with
no model in the loop, so results are reproducible and identical on every harness.

Read the gap between `score:ans` and `abstain` before you read recall. Recall says
whether the right topic can be found; that gap says whether the layer knows when
it should stay silent and check live evidence instead. Adopt vector or graph
retrieval only against failures this benchmark actually shows.

Format and interpretation:
[benchmark-schema.md](https://github.com/VladimirGutuev/cross-agent-memory/blob/ff4fabf8e5fd3218be1b2c6bd6eb6b60df3ff215/skills/cross-agent-memory/references/benchmark-schema.md).

## Check that real sessions actually open it

The shared layer is not injected into context. Repository instructions tell the
agent to read the index before non-trivial work, and the agent complies or does
not. Every other question about the layer is downstream of that one behaviour, so
measure it first:

```powershell
pwsh -NoProfile -File `
  .agents/skills/cross-agent-memory/scripts/report-memory-usage.ps1
```

It reads session transcripts your harnesses already write, and reports how often
memory was opened, how far into the session, reads versus writes, which topics
were never reached, and which topics were last verified before a burst of commits
in their own scope. That last line is the earliest warning available: stale
confidence is worse than a gap.

Transcripts are a record of behaviour, so counting them is fair game; a
native-memory store holds another client's beliefs, and this tool never opens
one. Output is counts, never transcript content.

Agree on kill criteria before collecting data — including what result would make
you shrink the layer. See
[usage-report.md](https://github.com/VladimirGutuev/cross-agent-memory/blob/ff4fabf8e5fd3218be1b2c6bd6eb6b60df3ff215/skills/cross-agent-memory/references/usage-report.md).

A layer installed today has no track record, but the sessions that ran before it
do. Rather than waiting a month for the first signal:

```powershell
pwsh -NoProfile -File `
  .agents/skills/cross-agent-memory/scripts/estimate-rediscovery.ps1 -ShowTerms
```

Using each topic's own `scope`, evidence locators, and the discriminating part of
its keywords, this counts how often separate sessions each re-entered the same
domain before any of it was written down. The first session in a domain always
has to discover it, so only the repeats were ever preventable.

Treat the output as an upper bound for triage, not as history: working in a
domain is not the same as rediscovering it, and none of these numbers may be
copied into the incident ledger. See
[rediscovery-report.md](https://github.com/VladimirGutuev/cross-agent-memory/blob/ff4fabf8e5fd3218be1b2c6bd6eb6b60df3ff215/skills/cross-agent-memory/references/rediscovery-report.md).

### Put the cues where routing can see them

An agent choosing topics reads the index; a topic's front matter is visible only
after the file is open, which is already too late. Cue fields kept only in front
matter therefore do nothing for routing:

```powershell
pwsh -NoProfile -File `
  .agents/skills/cross-agent-memory/scripts/sync-index-anchors.ps1
```

This copies each topic's declared cues into its index line as a trailing comment,
leaving the visible text untouched, and `-Check` fails when they drift. On a
46-question set it moved recall@1 from 0.375 to 0.575 and MRR from 0.468 to 0.625
without adding any new content.

Generating anchors from topic bodies was also tried, and measured to do nothing —
extracted terms and real questions share almost no vocabulary. See
[index-anchors.md](https://github.com/VladimirGutuev/cross-agent-memory/blob/ff4fabf8e5fd3218be1b2c6bd6eb6b60df3ff215/skills/cross-agent-memory/references/index-anchors.md) for
that result and for what would have to change before retrying it.

## Security

Committed memory has the same visibility as the repository. Read
[SECURITY.md](https://github.com/VladimirGutuev/cross-agent-memory/blob/ff4fabf8e5fd3218be1b2c6bd6eb6b60df3ff215/SECURITY.md) before using Cross-Agent Memory in a public project.

## License

MIT. See [LICENSE](https://github.com/VladimirGutuev/cross-agent-memory/blob/ff4fabf8e5fd3218be1b2c6bd6eb6b60df3ff215/LICENSE).
