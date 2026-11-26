# Install and move Visual Answer

The portable unit is this entire repository directory, containing one SKILL.md plus relative references and runtime assets. `agents/openai.yaml` is optional UI metadata; execution does not depend on it. The original four skills are source references, not required installed skill dependencies.

## Install one entry

Clone or copy this repository into the target host's supported skill directory/import mechanism. Example clone source: `https://github.com/cacayue/visual-answer.git`. A private repository requires authorized GitHub access. Never put tokens into clone URLs or Skill files.

| Host | Deployment example | Verify on the target |
| --- | --- | --- |
| Claude Code | `.claude/skills/visual-answer/` | Discovery, invocation, tools and runtime |
| Gemini CLI | `.agents/skills/thinking-and-planning/visual-answer/` | Discovery, activation consent, tools and runtime |
| Codex | Current version's supported skill importer/directory | Actual discovery, invocation and tools |
| Other Agent Skills hosts | Supported Agent Skills import mechanism | File loading, runtime and working output links |
| No skill loader | Have the agent read this SKILL.md explicitly | Instructions take effect only after the read |

Keep one editable source repository. A project installation is a deployed copy: update it from an explicitly selected source revision and preserve local adaptations. Follow repository-local Issue and Skill governance before writing a governed project.

## Prepare only the needed runtime

| Mode | Bundled | External capability |
| --- | --- | --- |
| HTML | CLI, format guide and notices | Node.js 20+ |
| Stack | Build/icon/capture scripts, template, fonts, generic SVGs and guides | Python; PNG additionally needs compatible browser capture |
| Mermaid | Driver, pinned official CLI dependency, semantic guide and fixtures | Node >=22.13.0, prepared dependencies and local browser |
| PostgreSQL DDL documentation | Conditional parser, snapshot/dictionary workflow, HTML and Mermaid reuse | Same extended environment; no database connection or driver |
| Excalidraw | Official scene API driver, local editor, export and fixtures | Same extended environment; build local editor once |

Copying the directory does not install interpreters or package dependencies. Use the authorized preparation commands in [backends](backends.md); build locally after migration, without copying node_modules across hosts. Resolve actual tools from the host inventory or deployment record. Missing unused modes do not block HTML output. Never download missing dependencies silently. Third-party notices must travel with the bundled runtime.

## Activate always-on

Discovery makes a capability selectable. Consistent use needs a rule in the host's actually loaded instruction surface (AGENTS.md, CLAUDE.md, GEMINI.md or equivalent):

```markdown
[visual-answer always-on]
对结论、总结、计划、比较、评审和解释，使用 visual-answer。
普通回答通常生成 2–4 面板 HTML，按需附图。
纯文本、纯源码和指定格式遵从用户要求；闲聊与纯命令输出跳过。
先生成并检查，再答复；保持本地交付，不自动打开浏览器。
保留源文件，按当前宿主格式提供可用链接。
```

When replacing answer-me-with-html always-on, replace only that presentation rule and preserve unrelated engineering/safety instructions. A more specific project rule may select Visual Answer for that project while a global legacy skill remains available elsewhere. Avoid running two independent presentation routers for the same answer.

Hooks are optional host adapters for loading/reminding the same rule. This package has no host-specific hook configuration or message interceptor. If an existing hook injects a legacy rule, identify its actual source before changing it. Installation does not authorize global configuration or hook changes.

## Migration acceptance

In a fresh target-host session verify discovery/activation and these cases:

1. Always-on comparison creates a small HTML page without a needless diagram or browser popup.
2. Ordered interactions preserve participants, message order and requested source/render outputs.
3. Editable requests retain native editable text/shapes in the requested format.
4. Missing required renderers block the affected output without silent format substitution.
5. Explicit plaintext/source-only requests omit unrequested wrappers.
6. Supplied supported PostgreSQL DDL produces the same snapshot/dictionary/ER/HTML; unsupported constructs fail before output creation and existing directories are refused.
7. Output links and source assets remain usable after moving the delivery package.

Record static checks, behavioral evaluation, rendering, visual inspection and host activation separately. Specification compatibility is not proof of actual activation in every host.

References: [Agent Skills](https://agentskills.io/specification), [Claude Code](https://code.claude.com/docs/en/skills), [Gemini CLI](https://geminicli.com/docs/cli/skills/).
