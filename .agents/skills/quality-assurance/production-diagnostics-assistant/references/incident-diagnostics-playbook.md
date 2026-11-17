# Incident Diagnostics Playbook

## Read this when

- You need sharper evidence ranking or follow-up collection guidance.

## Symptom patterns

- High GC + allocation hotspot -> allocation pressure or LOH fragmentation
- Hanging requests + blocked threads -> lock contention, sync-over-async, or starvation
- CPU spike + hot method -> tight loops, serialization, parsing, or retries

## Evidence ranking

- Correlated signals across trace, logs, and counters outrank one noisy metric.
- Prefer artifact-backed claims over anecdotal timing.
- State low confidence when the dataset is incomplete or stale.

## Follow-up collection

- Ask for the shortest artifact that can confirm or falsify the leading hypothesis.
- Redact secrets and PII before quoting evidence in the report.
