# Excalidraw production

Use for native editable shapes/text, conceptual layouts and whiteboards. The [coleam00 Excalidraw Skill](https://github.com/coleam00/excalidraw-diagram-skill) is a design reference. Its code is not copied; this runtime uses the official pinned `@excalidraw/excalidraw` library.

## Generate a native scene

Use the bundled commands in [backends](backends.md). Input can be a native `.excalidraw` scene, or a JSON skeleton accepted by the official `convertToExcalidrawElements` API. The latter is converted to a complete native scene with stable IDs. See [the tested skeleton](../../../../servers/visual-answer-runtime/test/fixtures/freeform.json).

- Establish scope, reading order, grouping and essential connections before positioning shapes.
- Give shapes stable IDs. Bind arrow `start`/`end` to the intended shape IDs; preserve editable native text.
- Use actual installed type definitions for uncertain fields. Native JSON retains app state and embedded files; SVG/PNG are derived previews.
- Preserve background, transparency and dark-export settings. Empty scenes can be edited and saved; image export reports that there are no drawable elements.

## Optional editing and fixed-path delivery

The final answer is an HTML explanation linking the native scene and previews in the task's fixed artifact directory. A browser editor is needed only when editing is requested or must be verified.

```text
node "RUNTIME/diagrams/render.mjs" edit "OUT/name.excalidraw"
```

This prints a local loopback URL; it does not open a browser, upload a scene or write files through HTTP. After actual editing, read the public `window.visualAnswer.serialize()` string using the host's permitted browser tool, then write that JSON to the agreed `OUT/name.excalidraw` path using the agent's file tool. Preserve the previous source when replacing it would lose required work. Reopen that saved file with the same command and export previews through the CLI. No browser upload/download-dialog automation is required.

The browser's `window.visualAnswer.scene()` is available for inspecting element IDs, positions, native text and bindings. These APIs expose only this canvas; use them within the current task's authorization. An executor lacking a permitted state-read operation blocks interactive persistence verification, not ordinary source generation and preview export.

## Verify

Inspect the image for legibility, clipping and connections. For an editing deliverable, verify a real move/text edit, serialize to the fixed source file, reopen it, and render from that saved source. Check that element IDs and bound connectors still match. Keep those checks separate from image generation success.

All modules and fonts are served locally. The build redirects the official library's CDN font fallback to the same local asset root, with a pinned-source assertion. CSP and export request interception block external resources. Report any blocked external attempt as an offline-readiness defect; do not relax CSP or send the scene to public services.
