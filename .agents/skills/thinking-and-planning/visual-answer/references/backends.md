# Production modes

Resolve `ROOT` from the directory containing this skill's SKILL.md; `OUT` is an authorized artifact directory. `RUNTIME` is `../../../servers/visual-answer-runtime` relative to ROOT. These names are argument placeholders, not required shell environment variables. Quote substituted paths using the host's process API. The original projects are references, not separately callable dependencies.

Read only the selected mode's guide. Check the needed interpreter, renderer, assets, permission and image viewer. Do not install, fetch dependencies, publish, change persistent settings, or switch the requested format to conceal a failure.

## HTML explanation

Guide: [HTML format and components](../../../../servers/visual-answer-runtime/html/FORMAT.md). Runtime: Node.js 20+.

```text
node "RUNTIME/html/scripts/am.mjs" render "OUT/answer.md" --no-open -o "OUT/answer.html"
```

Set child-process `AM_NO_UPDATE_CHECK=1` for ordinary local generation. When metadata writes must stay in the task, also set `AM_HOME=OUT/.am-state`. These affect that process only. `--no-open` alone does not stop update checks. Neither flag authorizes network access or installs.

Use native components for small views. Preserve the Markdown source. Link already generated diagrams and editable files, preferably using relative targets within a delivery package; do not redraw the same view in another notation. Use an embedding capability only when actually supported and offline-safe.

Errors fail the build. Correct concrete lint warnings within the CLI's retry policy (at most two correction rounds); report remaining warnings without disabling checks. Configuration, cleanup, update, video and serving are outside ordinary explanation mode. Visual Answer controls final response and link format for the actual host.

## Stack structure and topology

Guides: [production](../../../../servers/visual-answer-runtime/stack/PRODUCTION.md), [geometry](../../../../servers/visual-answer-runtime/stack/references/geometry.md); [TSX](../../../../servers/visual-answer-runtime/stack/references/tsx.md) only when requested. Runtime: Python 3.9+; PNG also needs the documented Python Playwright and Chromium environment, or an already available compatible browser capture tool.

```text
PYTHON "RUNTIME/stack/scripts/build.py" "OUT/stack-draft.html" "OUT/icons" "OUT/stack.html" --fonts "RUNTIME/stack/assets/fonts"
PYTHON "RUNTIME/stack/scripts/render_png.py" "OUT/stack.html" "OUT/stack.png" --selector .canvas --scale 2
```

`PYTHON` is a verified interpreter executable. Keep the editable draft and its icon inputs with the output. Copy the bundled template; preserve its tokens and geometry. Generic local SVGs are under `../../../servers/visual-answer-runtime/stack/assets/generic/`. Build fails on unresolved tokens.

PNG derives from the built HTML. The bundled renderer defaults to light/dark outputs; inspect both when delivering both. Prior evaluation found intermittent icon loss in element screenshots; if encountered, use an available full-page/viewport browser capture and inspect the actual exported file. Do not change the source geometry merely to mask a capture defect.

The bundled icon-fetch helper may access vendor/CDN sources. Identify sources and purpose before authorized fetching. Keep restricted loose vendor assets/packages out of repositories; preserve source credits and MIT/OFL notices in distributions. Publishing/gallery submission is excluded; no gallery script is bundled. Production-guide examples do not authorize installation or publishing.

## Mermaid and Excalidraw runtime

Read [Mermaid](mermaid.md) or [Excalidraw](excalidraw.md) for the selected mode. The package supplies the driver and a version-pinned dependency manifest: official Mermaid CLI 12.2.0 and Excalidraw 0.18.1. Extended diagrams require Node.js >=22.13.0 and a working local Chrome/Chromium; HTML-only remains Node.js 20+.

When dependency preparation is authorized, run in RUNTIME:

```text
PUPPETEER_SKIP_DOWNLOAD=true npm install --no-package-lock --no-audit --no-fund
npm run build
```

The environment assignment above is POSIX syntax; on other hosts set the same child-process variable through the host's process API. It skips browser download during dependency installation. npm registry access is a separate preparation step; runtime generation stays local. The installed browser must be usable with its sandbox enabled. Configure its verified executable using child-process `PUPPETEER_EXECUTABLE_PATH` or the per-invocation `--browser PATH` option. An already prepared compatible Puppeteer browser cache also works. Missing browser/dependencies fail explicitly without automatic download.

```text
node "RUNTIME/diagrams/render.mjs" mermaid "OUT/name.mmd" "OUT/name"
node "RUNTIME/diagrams/render.mjs" excalidraw "OUT/draft.json" "OUT/name"
```

Each command writes native source (`.mmd` / `.excalidraw`), SVG, PNG and a render report. An existing native input at the same output prefix is preserved. Other existing outputs are refused unless `--overwrite` is explicitly supplied for an intended regeneration. Keep user edits and required prior evidence before overwriting. A report's `visualInspection: REQUIRED` means actual image inspection still needs to be done.

The Excalidraw runtime also provides an optional local editor, described in its guide. Default delivery uses fixed-path artifacts and HTML links, with no browser file upload/download steps.

## Use one fixed artifact directory

Reuse the directory already agreed for this task. A user-specified path takes precedence. For Codex, an established task directory under `$CODEX_HOME/visualizations/YYYY/MM/DD/<conversation-id>/` can be reused; when CODEX_HOME is unset its conventional base is `~/.codex`. Other hosts use their authorized artifact directory or an agreed task directory. Select it once, keep source/previews/HTML together, and resolve paths through the current host rather than embedding a workstation home path in the Skill.

Link source and preview files relatively inside HTML, and provide the final HTML's absolute local path in hosts that require it. Local delivery needs no public sharing service or browser download dialogs.

## Evidence and failures

For each selected view retain its source path, derived files, fact references, executed checks, render result and actual visual-inspection result. Plain task notes suffice. If a required runtime/viewer is absent, mark that requested output BLOCKED and unfinished sources UNVERIFIED. Explicit source-only requests can finish after applicable source checks. Missing unused modes do not block completed independent work.
