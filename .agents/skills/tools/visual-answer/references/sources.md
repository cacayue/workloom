# Sources and third-party notices

Visual Answer is maintained at [cacayue/visual-answer](https://github.com/cacayue/visual-answer). Version 0.4.0 builds on the user's 0.1.0 instruction candidate, retains HTML/Stack assets and adds pinned official Mermaid/Excalidraw runtime drivers. The old standalone skills are no longer runtime dependencies.

## Four reference projects

| Project | Contribution | Inclusion and identity |
| --- | --- | --- |
| [answer-me-with-html](https://github.com/QingYunA/answer-me-with-html) | Markdown-to-HTML engine, native components, concise explanation guidance | Local installed generated CLI reports v0.5.5; exact originating source commit is unknown. Copied without executable modification on 2026-11-05; adapted format/composition sections are in runtime/html/FORMAT.md. |
| [stack-diagram](https://github.com/caru-ini/stack-diagram) | Branded structural diagrams, geometry, build and PNG mechanics | Source [revision 1ed53e3e9525364ae5d82e0430f2bb3f7ef4c838](https://github.com/caru-ini/stack-diagram/tree/1ed53e3e9525364ae5d82e0430f2bb3f7ef4c838/skills/stack-diagram). Production scripts/assets copied without executable modification. Gallery sharing omitted; instructions adapted to an internal production reference. |
| [mermaid-diagrams](https://github.com/softaworks/agent-toolkit/blob/main/skills/mermaid-diagrams/SKILL.md) | Diagram selection and notation inspiration | Reference link only; no upstream code/instruction bundle copied. The internal Mermaid guide is original coordination prose. |
| [Excalidraw Skill](https://github.com/coleam00/excalidraw-diagram-skill) | Editable composition and render/view/fix workflow inspiration | Reference link only. Redistribution terms remain unconfirmed; no upstream code/instruction bundle copied. The internal guide uses the official library and a local fixed-path delivery workflow. |

Upstream branch URLs may change. Inspect installed source, current APIs and notices before updating; never overwrite local adaptations from a main-branch download automatically.

## Bundled licenses

- HTML engine and adapted guide: [MIT notice](../../../../servers/visual-answer-runtime/html/LICENSE), copyright 2026 Answer me with HTML contributors.
- HTML embedded libraries: [Marked MIT](../../../../servers/visual-answer-runtime/html/licenses/marked/LICENSE), [Dagre MIT](../../../../servers/visual-answer-runtime/html/licenses/dagre/LICENSE), [Dagre generated legal notice](../../../../servers/visual-answer-runtime/html/scripts/dagre.esm.js.LEGAL.txt), [Graphlib MIT](../../../../servers/visual-answer-runtime/html/licenses/graphlib/LICENSE), [Temml MIT](../../../../servers/visual-answer-runtime/html/licenses/temml/LICENSE), and [Apache-2.0](../../../../servers/visual-answer-runtime/html/licenses/Apache-2.0.txt) for Temml's mhchem/React-derived portions. The CLI retains their embedded attribution comments.
- HTML embedded Bangers font: [SIL OFL](../../../../servers/visual-answer-runtime/html/licenses/OFL-Bangers.txt).
- Stack scripts, template, generic SVGs and adapted references: [MIT notice](../../../../servers/visual-answer-runtime/stack/LICENSE), copyright 2026 caru-ini.
- Stack fonts: [Geist OFL](../../../../servers/visual-answer-runtime/stack/assets/fonts/OFL-Geist.txt), [JetBrains Mono OFL](../../../../servers/visual-answer-runtime/stack/assets/fonts/OFL-JetBrainsMono.txt).
- No loose AWS/GCP/Azure icon packages or restricted vendor assets are included. Runtime icon fetching remains subject to source/vendor permissions.

Keep these notices with redistributed runtime files. The original Visual Answer coordination instructions have no additional license grant in this private repository; do not assume the bundled MIT notices license every file in this repository.

Dependency notices were obtained from official npm distributions for Marked 18.0.14, Dagre 3.1.1, Graphlib 4.0.5 and Temml 0.14.0, matching the dependency versions recorded in the HTML upstream's [v0.5.5 lockfile](https://github.com/QingYunA/answer-me-with-html/blob/bc3798a87c5721b296b2d0f464c8fc4a0bcea2a5/package-lock.json). The copied local CLI differs from that tag's generated file; its exact source commit remains unknown. No source revision equivalence or executable upgrade is claimed.

## Extended diagram dependencies

Direct dependencies are pinned in [the runtime manifest](../../../../servers/visual-answer-runtime/package.json). Direct versions: Mermaid CLI 12.2.0, Excalidraw 0.18.1, React/React DOM 18.3.1, esbuild 0.28.2 and Puppeteer 25.16.0. Official packages carry their own licenses and notices; preserve these when redistributing installed dependencies. No node_modules or generated bundle is committed.

Excalidraw's upstream production library always appends a CDN font fallback. Our [build script](../../../../servers/visual-answer-runtime/diagrams/build.mjs) changes that single fallback expression to the configured local asset root during bundling, retaining legal comments and asserting exactly one replacement. It does not edit installed packages. An upstream change fails the build for explicit review. Local fonts remain served from the official package, with its accompanying notices. Generated bundles retain external legal-comment files.

## Database documentation references

- [github/awesome-copilot Excalidraw generator](https://github.com/github/awesome-copilot/tree/main/skills/excalidraw-diagram-generator): ER composition reference only; no template/script/instruction copy. Its repository has an MIT license; importing material later requires retaining the applicable notice and adapting to the pinned official runtime.
- [BytesAgain Database Designer](https://github.com/bytesagain/ai-skills/blob/main/database-design/SKILL.md): task-classification reference only. The external CLI is not invoked, bundled or a dependency; its advertised runtime capabilities were not verified.
- [pgsql-ast-parser](https://github.com/oguimbal/pgsql-ast-parser) 12.0.2: pinned npm dependency, package-declared MIT; used for PostgreSQL AST parsing, never SQL execution. Its supported grammar does not cover all PostgreSQL syntax; the workflow additionally rejects unhandled options instead of dropping them.
- Constraint interpretation follows [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html); diagram notation follows [Mermaid ER](https://mermaid.js.org/syntax/entityRelationshipDiagram.html).

## Integration boundaries

There is one discoverable SKILL.md. Its rules control selection, safety, verification and final delivery. Production references are loaded only for the selected mode. Broad triggers, gallery promotion and host-specific final response conventions from the original projects are not independent entrypoints.

Each diagram retains its native source; no universal interchange schema or automatic equivalence is claimed. The runtime drivers are bundled; dependency/browser readiness and target-host activation still need deployment evidence. See [portability](portability.md).
