---
name: visual-answer
description: Coordinate visual explanations and diagram deliverables using HTML explainers, Mermaid, stack diagrams, or editable Excalidraw. Use for architecture, relationships, processes, lifecycle, data models, comparisons, reviews, and read-only PostgreSQL DDL documentation, or when visual-answer always-on is configured. Respect explicit plain-text and source-only requests.
metadata:
  version: "0.4.0"
---

# Visual Answer

Produce an answer the reader can understand and use: a clear conclusion, the right diagram when useful, editable sources, and verified presentation. Match the user's language.

This skill owns **selection, composition, verification, and final delivery**. It is one discoverable entry with internal production modes. HTML and Stack assets and the Mermaid/Excalidraw drivers are bundled; extended diagram dependencies are pinned in the runtime manifest and prepared only when needed. No separate original skill installation is required. Keep settings changes and publishing outside ordinary execution.

## Select the answer

1. Read the user's explicit format, audience, purpose, and meaningful constraints. Preserve an explicit backend or editable-file request; report an incompatibility before proposing another route.
2. For small talk, command output, or an explicit plain-text answer, omit visual artifacts. An explicit source-only request receives the requested source without a mandatory HTML wrapper or raster preview.
3. Otherwise make an HTML explainer when relationships, steps, comparisons, or several findings benefit from it. With `[visual-answer always-on]`, attach HTML to conclusions, summaries, plans, comparisons, reviews, and explanations even when short. A diagram is still optional.
4. Use the smallest sufficient presentation. An ordinary explanation usually needs 2–4 panels. A table can be better than a diagram; do not invent a graph to meet a quota.

## Select the diagram

Read [references/routing.md](references/routing.md) when a diagram is needed. Explicit format and essential semantics govern selection:

| Need | Preferred backend |
| --- | --- |
| Branded technical stack, service topology, deployment, static request path | Internal Stack mode |
| Ordered messages, states and transitions, ER cardinalities, classes, Gantt | Bundled official Mermaid CLI driver |
| Editable whiteboard, conceptual composition, workshop or spatial diagram | Bundled official Excalidraw driver |
| Compact tree, timeline, table, chart, or simple diagram inside the explanation | Bundled HTML components, if their semantics suffice |

Do not flatten a sequence, ER model, or parallel workflow into generic boxes merely to use a preferred style. Strict BPMN or unsupported constructs require an appropriate supported route; report the specific gap when none is available.

## Database documentation

For a supplied PostgreSQL DDL documentation request, read [the database workflow](references/database-documentation.md). It adds a source-traceable structure snapshot and dictionary before using existing renderers. This read-only P0 supports a documented DDL subset; database connections, SQL execution, EF/ORM extraction, automatic Excalidraw ER mapping and incremental synchronization are outside this implementation. Ordinary visual replies do not load this module.

## Resolve the backend

Read [references/backends.md](references/backends.md) for the selected mode only. Resolve `ROOT` as the directory containing this SKILL.md. Resolve RUNTIME at `../../../servers/visual-answer-runtime` from ROOT. Resolve external interpreters/renderers from the host's available tools or deployment record. A file path alone proves neither activation nor runtime readiness. Do not scan unrelated directories or assume another named skill is callable.

Dependencies are conditional: an HTML-only answer does not require all three diagram backends. Confirm only the runtime, assets, permissions, and image-view capability needed by this answer. Report missing capabilities precisely; do not install, download, publish, or silently change backend to hide a failure.

For source-only output, a missing renderer or optional notation guide does not by itself block authoring familiar syntax. Review the requested semantics; distinguish manual source review from parser validation. If the syntax or required construct cannot be established with permitted resources, report that exact gap.

## Produce and compose

- Establish the diagram's question, scope, nodes or entities, relationships, and required labels from supplied material or owning sources. Label assumptions and unknowns; distinguish current and proposed states.
- Keep one editable source per diagram in its native format: Mermaid text, Excalidraw JSON, or stack draft HTML plus its input assets. These are diagram sources; business facts remain in their owning sources.
- Render derived files from that source. Keep the explanation draft separately or recoverably embedded in the generated HTML. A package may contain different views when each answers a different question.
- Use the bundled HTML CLI to compose the explanation. Link existing diagram outputs from it; do not redraw the same diagram using the explanation engine. Preserve required labels, relationships, and evidence in the delivered view.
- Reuse one fixed authorized artifact directory for the task, with HTML, native sources and previews linked together. Do not overwrite existing work, emit files at a repository root, or embed workstation paths in a portable deliverable. Readable text alternatives must convey important relationships hidden in image/SVG output.
- Keep output local and avoid automatically opening browser windows. Publishing, gallery submissions, cleanup, updates, and changes to persistent settings require the applicable user authorization.

## Verify and deliver

A generated file is not a verified diagram. Separate content checks, successful rendering, and actual visual inspection. For rendered diagrams, inspect the final image for labels, direction, cardinalities or message order, readability, collisions, and clipping. Confirm the explanation links resolve and all required assets accompany editable sources. Use the image-view capability available in the current host; no named host tool is required.

If a required renderer or image-view capability is missing, report **BLOCKED** for that requirement and identify what restores it. Return useful completed work, with any unrendered or uninspected source marked **UNVERIFIED**. Do not describe the requested visual deliverable as complete. An explicitly requested source-only deliverable can be complete after its applicable source checks.

Deliver a concise conclusion and links to the explanation, requested outputs, and editable sources. Keep normal chat replies short; honor requests for detail. Use the current host's working attachment/link format, preferring relative links inside the artifact package. Do not inherit backend-specific rules that hide required deliverables or force a gallery offer.

For installation, always-on integration, or host migration, read [references/portability.md](references/portability.md). Source identities, integration boundaries, and licensing observations are in [references/sources.md](references/sources.md).
