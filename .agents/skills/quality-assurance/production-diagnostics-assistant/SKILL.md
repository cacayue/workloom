---
name: production-diagnostics-assistant
description: Analyze .NET production diagnostics such as traces, counters, dumps, and structured logs to rank likely root causes and propose concrete remediation. Use this when users investigate memory leaks, high CPU, GC pressure, thread-pool starvation, deadlocks, or incident postmortems.
---

# Production Diagnostics Assistant

## Purpose

Shorten incident triage by turning raw telemetry and artifacts into evidence-backed root-cause hypotheses and next actions.

## When to Use

- User shares logs, ETW traces, PerfView exports, dumps, or counter output
- A service shows high CPU, memory growth, hangs, timeouts, or throughput collapse
- Team is writing or reviewing a postmortem and needs sharper technical diagnosis

## Inputs

- Diagnostic artifacts or a symptom description
- Optional: deployment timeline, recent changes, and environment details

## Outputs

- Structured incident report with severity, symptoms, and likely causes
- Evidence summary with confidence level
- Concrete remediation and follow-up data-collection steps

## Workflow

1. Normalize the available evidence and identify what data is missing.
2. Match symptoms to known .NET patterns such as GC churn, starvation, locking, or leaks.
3. Correlate multiple signals when possible instead of relying on one metric.
4. Produce a ranked diagnosis with remediation and further verification steps.

## Guardrails

- State confidence explicitly; do not overclaim from weak data.
- Ask for more artifacts when evidence is insufficient.
- Distinguish symptom, mechanism, and root cause in the final report.
- Redact or explicitly call out secrets, credentials, tokens, and PII before quoting logs, dumps, or traces.

## Bundled References

- Read `references/incident-diagnostics-playbook.md` when you need symptom-pattern mappings, evidence ranking rules, or follow-up collection guidance.

## Bundled Scripts

- Use `scripts/parse-perfview.py` on PerfView or counter exports in JSON / CSV form to extract GC, CPU, allocation, and contention signals.
- Use `scripts/analyze-dump.py` on text or JSON summaries exported from dump-analysis tooling to surface retained-type and blocking indicators.
- Use `scripts/correlate-logs.py` to summarize structured logs or plain-text incident logs into error, timeout, and exception evidence.
- Use `scripts/generate-report.py` to combine those artifacts into a Markdown incident diagnosis with confidence and next steps.

## Follow-ups

- Pair with `performance-aware-coding-assistant` to implement the fix.
- Pair with `capacity-planning-load-test-generator` to verify resilience after remediation.
