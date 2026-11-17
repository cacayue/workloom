# {{TITLE}} k6 starter bundle

This bundle is meant for staging or controlled pre-production validation only.
It assumes synthetic data and no billable external calls unless the facts say otherwise.

## Files

- `load-test.js` — mixed-workload starter script.

## Before you run

- Confirm the base URL, headers, and payloads match the staging environment.
- Stub or sandbox any third-party service that could be billed or rate-limited.
- Make sure the data set is synthetic or anonymized.

## Command

```bash
k6 run ./load-test.js
```

## Stop conditions

- Stop when a safety threshold is crossed.
- Stop when error rate, latency, or saturation exceeds the stated target.
- Stop if the test would leave staging in an unsafe state.
