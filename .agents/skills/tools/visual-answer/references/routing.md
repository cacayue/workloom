# Choose a view by its question

Read only the rows relevant to the request. The backend is a rendering choice; the diagram's meaning comes first.

## Selection order

1. Preserve the user's explicit medium and output format. Editable Mermaid text and editable Excalidraw scenes are different deliverables.
2. Identify semantics that must survive: message ordering, concurrency, guards, cardinalities, ownership boundaries, dates, or duration.
3. Choose the smallest view that answers the question. Use multiple views only for distinct questions, with consistent names and scope.
4. Check the chosen runtime and instruction availability. A missing dependency changes readiness, not the requested meaning.

## Routing table

| Question | View | Preferred route | Preserve |
| --- | --- | --- | --- |
| What is inside the system, and what connects to it? | Context, container, architecture | Stack for a technical presentation; Mermaid for code-maintained views | System boundaries, external actors, component roles, direction |
| Where does it run? | Deployment, service/network topology | Stack | Known runtime and network boundaries; do not infer public/private placement as a current fact |
| Who depends on whom? | Dependency graph | Mermaid or Stack, according to requested output | Dependency direction; scope of analysis; show selected dependencies explicitly |
| How do calls proceed over time? | Sequence | Mermaid sequenceDiagram | Participants, request/response, sync/async, order, alt/loop/par where required |
| Which changes can an object undergo? | State machine | Mermaid stateDiagram-v2 | Initial/final states, events, guards, valid transitions, composite/concurrent state needs |
| How do entities relate? | ER | Mermaid erDiagram | Entity identity, fields when needed, keys, optionality, cardinalities |
| How do types relate? | Class/domain model | Mermaid classDiagram | Association, composition, inheritance, multiplicities; distinguish domain from storage |
| What happens under each condition? | Flowchart or decision tree | Mermaid; HTML native flow for compact simple cases | Conditions, branches, loops, terminal outcomes |
| Who does each step? | Swimlane / business process | Excalidraw for an editable explanation; a supported semantic engine for strict BPMN | Responsibility and handoff; concurrency, events, gateways if required |
| Where does data come from and change? | Data flow / lineage | Mermaid or Stack | Data source/store, transformation, direction; lineage claims must be evidenced |
| How does the user experience the stages? | Journey | Mermaid journey or Excalidraw | Actor, stage, touchpoint; only use ratings supplied by the user or evidence |
| What belongs under what? | Hierarchy, information architecture | HTML tree; Excalidraw for editable spatial organization | Parent-child meaning, completeness boundary, ordering where meaningful |
| What happened, and when? | Timeline | HTML timeline or Mermaid timeline | Known dates, ordering, uncertainty |
| How long will tasks take and what blocks them? | Gantt | Mermaid gantt | Dates/durations, dependencies, milestones; do not invent scheduling estimates |
| Which option should we choose? | Comparison | HTML table; Excalidraw if spatial relationships matter | Decision criteria, evidence, preferred option |
| How do measured values compare? | Quantitative chart | HTML chart | Real values and units; use illustrative labels when explicitly illustrating |

## Style and semantics

Stack's node/tile/group primitives suit structural and branded diagrams. They do not supply a full UML, BPMN, ER, or schedule model.

Excalidraw supplies an editable canvas. Its ability to draw a symbol does not establish that the symbol or workflow is correct. For strict notation, confirm both the specific pattern instructions and the rendered result.

Mermaid's syntax and available diagram types depend on the installed renderer version. Use the corresponding official documentation for unsupported or uncertain constructs; check support in the target renderer before relying on beta or experimental notation. Never claim BPMN conformance from a flowchart with lane-like groups.

For a requested Excalidraw sequence or ER scene, preserve the requested editable output and its necessary semantics. Use an available, verified conversion only if it preserves those semantics. Otherwise report the concrete capability gap; ask before changing the requested format.

An explanation page may link several diagrams. It should not reproduce an existing diagram in a second notation just for decorative consistency.
