# Test Design Playbook

## Read this when

- You need a more deliberate matrix than “happy path plus one failure.”
- You are deciding whether to write characterization tests or specification-style tests first.
- You need to explain why a collaborator or exception path deserves its own test.

## 1. Start from observable behavior

- Prefer public methods and externally visible side effects.
- Assert returned values, emitted exceptions, state transitions, and collaborator-facing effects.
- Avoid brittle assertions on private helpers, intermediate locals, or exact call order unless that order is itself contractual.

## 2. Characterization before refactoring

- For legacy code, capture what the code currently does before trying to improve it.
- If business intent is unclear, name the test after the observed scenario and mark ambiguity explicitly.
- Favor narrow, descriptive tests over one giant “legacy behavior” test.

## 3. Coverage dimensions

- Happy path
- Boundary values
- Invalid input and exceptions
- Dependency interaction and side effects
- Async completion and async failure paths
- Regression case for recently fixed bugs

## 4. Seam-finding hints

- Inject time, randomness, I/O, and external gateways.
- Prefer constructor seams over hidden service locators.
- If the code instantiates dependencies inline, call that out as a testability gap instead of faking certainty.

## 5. Useful starter-test structure

- **Arrange**: create the SUT, dependencies, and input state.
- **Act**: call one public method.
- **Assert**: check one primary outcome plus any essential collaborator effect.
- Add TODO comments where a domain-specific assertion still needs human review.

## 6. Mock guidance

- Mock collaborators when the unit under test delegates work externally.
- Do not mock simple value objects or pure transformations.
- Verify collaborator calls only when they are part of the contract, such as persistence, publishing, or gateway invocation.

## 7. Ambiguity protocol

- If code and intent disagree, say so.
- If a thrown exception type is inferred from patterns rather than explicitly visible, label it as a candidate.
- If no clear seam exists, recommend extracting one before claiming robust unit coverage.
