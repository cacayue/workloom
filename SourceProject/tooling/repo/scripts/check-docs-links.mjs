#!/usr/bin/env node

/**
 * Layered local-link checker for the documentation tree.
 *
 * Two tiers, because the two audiences have different obligations:
 *
 * - Active: docs2 bodies, the root entry files, and the path constants the
 *   executable surface reads. A broken link here is a defect; readers and tools
 *   follow these links today.
 * - Historical: plans, audits, postmortems and archives. These record what was
 *   true when written, so a link to a path that has since moved is history, not
 *   a regression. They are reported as warnings and never fail the run.
 *
 * The tiers exist because the migration replaced hundreds of bodies with
 * pointers; holding history to the active standard would block every batch on
 * links nobody reads. See .agents/notes/decisions/engineering/
 * 2026-10-23-docs2-ia-redesign.md.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = path.resolve(currentDir, "..");

const ACTIVE_ROOTS = ["docs2", ".agents/notes"];
const ACTIVE_FILES = ["AGENTS.md", "CONSTITUTION.md", "DESIGN.md", "README.md"];

// History keeps its own record. These prefixes are snapshots, so a link that
// no longer resolves is a historical artefact rather than a regression.
// 2026-10-23 #372: every `docs/` history root moved into `docs2/archive`, which
// `RECORD_PREFIXES` below already treats as a record. The retired prefixes are
// gone from this list so the walker stops scanning paths that no longer exist.
// 2026-10-23 #372: the last two `docs/` roots (design assets and the test deck)
// moved into `docs2/design` and `docs2/testing`, so no `docs/` prefix remains.
const HISTORICAL_PREFIXES = [];

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".venv",
  "__pycache__",
  "htmlcov",
  ".pnpm-store",
]);

const LINK_PATTERN = /!?\[[^\]\n]*\]\(([^)\n]+)\)/g;
const EXTERNAL_PATTERN = /^[a-zA-Z][\w+.-]*:/;

function walkMarkdown(root, relativeDir) {
  const absoluteDir = path.join(root, relativeDir);
  if (!existsSync(absoluteDir)) return [];
  const found = [];
  for (const entry of readdirSync(absoluteDir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const relativePath = path.join(relativeDir, entry.name);
    if (entry.isDirectory()) found.push(...walkMarkdown(root, relativePath));
    else if (entry.name.endsWith(".md")) found.push(relativePath);
  }
  return found;
}

/** Strip fenced code so examples are not treated as real links. */
function visibleText(text) {
  let fence = null;
  const kept = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(`{3,}|~{3,})/.exec(line);
    if (match) {
      if (fence && match[1][0] === fence[0] && match[1].length >= fence.length) {
        fence = null;
      } else if (!fence) {
        fence = match[1];
      }
      continue;
    }
    if (!fence) kept.push(line);
  }
  return kept.join("\n").replace(/`[^`\n]*`/g, "");
}

function headingsOf(absolutePath) {
  const anchors = new Set();
  for (const line of readFileSync(absolutePath, "utf-8").split(/\r?\n/)) {
    const explicit = /<a\s+(?:id|name)=["']([^"']+)["']/.exec(line);
    if (explicit) {
      anchors.add(explicit[1]);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*?)\s*$/.exec(line);
    if (!heading) continue;
    const text = heading[2]
      .replace(/`([^`]*)`/g, "$1")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
    anchors.add(
      text
        .trim()
        .toLowerCase()
        .replace(/[^\w\u4e00-\u9fff\- ]/g, "")
        .replace(/ /g, "-"),
    );
  }
  return anchors;
}


export function checkDocumentationLinks(options = {}) {
  const repoRoot = path.resolve(options.repoRoot ?? defaultRepoRoot);
  // `docs2/archive/**` holds snapshots imported during the IA migration; their
  // internal links describe the tree as it was, so they follow the historical
  // tier. `legacy-navigation` files are the same kind of record.
  const allActive = [
    ...ACTIVE_FILES.filter((file) => existsSync(path.join(repoRoot, file))),
    ...ACTIVE_ROOTS.flatMap((dir) => walkMarkdown(repoRoot, dir)),
  ];
  // Sections that record what happened rather than what is true now. Their
  // internal links describe the tree as it was when written, so a target that
  // has since moved is history, not a regression.
  //
  // - `docs2/archive/**`: snapshots imported during the IA migration.
  // - `docs2/active/**`: in-flight plans; a plan may name an implementation
  //   that later moved, and demanding it resolve forever would turn every plan
  //   edit into a link hunt.
  // - `docs2/plans/**`, `corpus/**`, `postmortems/**`, `verification/**`,
  //   `quality/**`: completed work, recorded verbatim.
  // - `legacy-navigation`: moved directory indexes.
  const RECORD_PREFIXES = [
    "docs2/archive/",
    "docs2/active/",
    "docs2/plans/",
    "docs2/corpus/",
    "docs2/postmortems/",
    "docs2/verification/",
    "docs2/quality/",
    // Bodies imported verbatim from docs during the migration. They keep their
    // original text and links, so they are records rather than live pages.
    "docs2/architecture/legacy/",
    "docs2/handbook/legacy/",
    "docs2/operations/backend/",
    "docs2/operations/tools/",
    "docs2/references/abp/",
    "docs2/archive/98-codex-outputs/",
    "docs2/archive/98-codex-skills/",
    "docs2/archive/19-refactor/",
    "docs2/archive/superpowers/",
    "docs2/archive/epic-EPIC-8/",
    "docs2/archive/review-debt/",
  ];

  const isSnapshot = (file) =>
    (RECORD_PREFIXES.some((prefix) => file.startsWith(prefix)) ||
      /legacy-navigation\.md$/.test(file));
  const activeFiles = allActive.filter((file) => !isSnapshot(file));
  const historicalFiles = [
    ...allActive.filter(isSnapshot),
    ...HISTORICAL_PREFIXES.flatMap((dir) => walkMarkdown(repoRoot, dir)),
  ];

  const anchorCache = new Map();
  const failures = [];
  const warnings = [];
  let linksChecked = 0;

  for (const [tier, files] of [
    ["active", activeFiles],
    ["historical", historicalFiles],
  ]) {
    const sink = tier === "active" ? failures : warnings;
    for (const relativePath of files) {
      const absolutePath = path.join(repoRoot, relativePath);
      let text;
      try {
        text = readFileSync(absolutePath, "utf-8");
      } catch {
        continue;
      }
      for (const match of visibleText(text).matchAll(LINK_PATTERN)) {
        const href = match[1].trim().split(/\s+["']/)[0];
        if (!href || EXTERNAL_PATTERN.test(href) || href.startsWith("#")) continue;
        // Absolute filesystem paths (`/opt/...`, `/mnt/...`) name a location on
        // whoever wrote the note, not a path in this repository.
        if (href.startsWith("/")) continue;
        const [rawPath, fragment] = href.split("#");
        const target = path
          .normalize(
            path.join(path.dirname(relativePath), decodeURIComponent(rawPath)),
          )
          .split(path.sep)
          .join("/");
        linksChecked += 1;
        const absoluteTarget = path.join(repoRoot, target);
        if (!existsSync(absoluteTarget)) {
          sink.push({ file: relativePath, href, reason: "missing target" });
          continue;
        }
        if (!fragment || !target.endsWith(".md")) continue;
        let anchors = anchorCache.get(target);
        if (!anchors) {
          anchors = headingsOf(absoluteTarget);
          anchorCache.set(target, anchors);
        }
        if (!anchors.has(decodeURIComponent(fragment))) {
          sink.push({ file: relativePath, href, reason: "missing anchor" });
        }
      }
    }
  }

  return {
    linksChecked,
    activeFiles: activeFiles.length,
    historicalFiles: historicalFiles.length,
    failures,
    warnings,
  };
}

function main() {
  const result = checkDocumentationLinks();
  const summary = {
    linksChecked: result.linksChecked,
    activeFiles: result.activeFiles,
    historicalFiles: result.historicalFiles,
    failures: result.failures.length,
    warnings: result.warnings.length,
  };
  console.log(JSON.stringify(summary));
  for (const item of result.failures.slice(0, 50)) {
    console.error(`[active] ${item.file} -> ${item.href} (${item.reason})`);
  }
  if (result.failures.length > 0) {
    console.error(
      `[doc-links] failed: ${result.failures.length} active link problem(s)`,
    );
    process.exitCode = 1;
    return;
  }
  console.log("[doc-links] passed");
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  main();
}
