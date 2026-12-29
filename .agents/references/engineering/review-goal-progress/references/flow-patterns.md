# Flow Patterns

Use this reference when a review needs an ASCII flow. Build the diagram from the target under review. Start with the user-visible trigger, end with the evidence that proves readiness, and place each required system handoff in order.

Generic shape:

```text
User / system trigger
  -> input contract
  -> domain command or decision
  -> persistence / event / job handoff
  -> downstream consumer
  -> observable state
  -> operator or user-facing view
  -> verification artifact
```

Target type patterns:

| Target type | Typical flow nodes |
| --- | --- |
| Issue or plan | goal -> invariant -> journey -> acceptance criteria -> implementation -> verification -> governance |
| Implementation change | proposal -> task -> spec delta -> code path -> tests -> archive evidence |
| Runtime chain | trigger -> API -> domain service -> event/job -> downstream state -> observation -> recovery |
| UI workflow | menu -> page -> API client -> backend route -> data contract -> user-visible result -> E2E |
| Data contract | source schema -> DTO -> mapper -> storage -> consumer -> compatibility test |
| Manual-test readiness | Issue acceptance criteria -> plan item -> runtime health -> test data -> user path -> artifact |

Use node labels from the actual repo. Avoid generic labels when code, route, job, or artifact names are known.
