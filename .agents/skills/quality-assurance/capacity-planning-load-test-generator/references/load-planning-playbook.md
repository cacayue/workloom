# Load Planning Playbook

## Read this when

- You need to turn traffic facts into a mixed-workload plan, a bottleneck checklist, or a safe k6 starter bundle.

## Core principles

- Model by user journey and workload mix, not only by endpoint count.
- Keep assumptions explicit. Capacity work is evidence-based only when the inputs are visible.
- Treat the plan as a hypothesis until staging confirms it.

## Traffic modeling heuristics

- Model by user journey, not only by endpoint count.
- Include read/write ratio, burstiness, and background jobs.
- Make third-party dependency limits explicit.
- Keep the shape of reads, writes, and long-running jobs visible so the test can mimic the real system.

## Bottleneck-first checklist

- App server CPU, memory, thread pool, or event-loop pressure.
- Database connection pool, lock contention, or slow queries.
- Cache hit ratio, eviction churn, or hot-key pressure.
- Third-party dependency quotas, latency, or sandbox limitations.

## Scenario ladder

- Warm-up
- Steady-state load
- Burst/spike window
- Degradation and recovery observation
- Soak time long enough to reveal leaks, retries, or queue buildup.

## Validation checklist

- Use staging or a controlled pre-production environment.
- Capture app, database, cache, and dependency metrics together.
- Separate smoke validation from peak-capacity claims.
- Stop or roll back if the environment reaches a safety threshold or a dependency budget is exhausted.

## Anti-patterns

- Claiming server counts without stating the assumptions behind them.
- Running the same single-endpoint test and calling it capacity planning.
- Hitting production write paths or real third-party services without authorization.
- Ignoring background jobs, retries, or recovery behavior when the system is mixed workload.

## Output checklist

- Mixed workload description with weights or rates.
- Explicit assumptions and headroom target.
- Bottleneck-first findings and dependency limits.
- Staging validation plan and stop conditions.
- Starter k6 bundle with stage plan and request mix.
