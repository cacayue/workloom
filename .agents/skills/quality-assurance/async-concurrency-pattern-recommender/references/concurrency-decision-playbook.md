# Concurrency Decision Playbook

## Read this when

- You need a quick mapping from workload shape to a .NET concurrency primitive.

## Workload mapping

- Independent finite fan-out -> `Task.WhenAll`
- Producer/consumer with backpressure -> `Channel<T>`
- Multi-stage pipeline -> TPL Dataflow
- Reactive push streams -> Rx
- Shared mutable state with low complexity -> lock or `SemaphoreSlim`

## Failure-mode checklist

- What happens on cancellation?
- Is ordering required?
- Do retries need idempotency?
- Can one slow consumer stall the whole system?

## Validation guidance

- Verify bounded concurrency.
- Verify no blocking waits remain.
- Verify logging and metrics around queue depth or lag.
