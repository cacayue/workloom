#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";

const ROOT_FILES = new Set([
  ".dockerignore", ".editorconfig", ".env.example", ".gitattributes", ".gitignore",
  ".gitlab-ci.yml", ".gitnexusrc", ".mcp.json", "AGENTS.md", "CLAUDE.md",
  "CONSTITUTION.md", "DESIGN.md", "Directory.Build.props", "Directory.Build.targets",
  "Makefile", "PROGRESS.md", "README.md", "TODOS.md", "docker-bake.hcl", "global.json",
  "lefthook.yml", "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml",
  "skills-lock.json", "turbo.json", "dotnet-tools.json",
]);

const ROOT_DIRECTORIES = new Set([
  ".agent_context", ".agents", ".codex", ".config", 
  ".dev", ".git", ".gitlab", ".gitnexus", ".gos", ".multica", 
  ".pi", ".pnpm-store", ".ruff_cache", ".tmp", ".venv", ".worktree-id", ".worktrees", "deploy",
  "docs2", "node_modules", "scripts", "src", "test-reports", "tmp", "tools",
]);

const PROTECTED_ROOT_PATTERNS = [
  /^\.env(?:\..+)?$/i,
  /\.(?:cer|crt|der|jks|key|p12|pem|pfx)$/i,
  /(?:^|[._-])(credential|credentials|secret|secrets)(?:[._-]|$)/i,
];

function repositoryRoot(explicitRoot) {
  const cwd = explicitRoot ? path.resolve(explicitRoot) : process.cwd();
  return execFileSync("git", ["rev-parse", "--show-toplevel"], {
    cwd,
    encoding: "utf8",
  }).trim();
}

function gitOutput(root, args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

function entryState(root, name) {
  if (gitOutput(root, ["ls-files", "--", name, `${name}/**`])) {
    return "tracked";
  }

  try {
    execFileSync("git", ["check-ignore", "-q", "--", name], { cwd: root });
    return "ignored";
  } catch {
    return "untracked";
  }
}

function isProtected(name) {
  return PROTECTED_ROOT_PATTERNS.some((pattern) => pattern.test(name));
}

function parseRepoRoot() {
  const index = process.argv.indexOf("--repo-root");
  if (index === -1) return undefined;
  const value = process.argv[index + 1];
  if (!value || process.argv.length > index + 2) {
    throw new Error("usage: node scripts/verify-root-hygiene.mjs [--repo-root <path>]");
  }
  return value;
}

function main() {
  const root = repositoryRoot(parseRepoRoot());
  const unexpected = [];
  let protectedCount = 0;

  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const { name } = entry;
    if (ROOT_FILES.has(name) || ROOT_DIRECTORIES.has(name)) continue;
    if (isProtected(name)) {
      protectedCount += 1;
      continue;
    }
    unexpected.push(`${name} [${entryState(root, name)}]`);
  }

  if (unexpected.length > 0) {
    console.error(`ROOT_HYGIENE_FAIL root=${root} unexpected=${unexpected.length}`);
    for (const entry of unexpected) console.error(`- ${entry}`);
    console.error("Move generated reports, validation output, and temporary files to their governed paths before retrying.");
    process.exitCode = 1;
    return;
  }

  console.log(`ROOT_HYGIENE_PASS root=${root} protected=${protectedCount}`);
}

try {
  main();
} catch (error) {
  console.error(`ROOT_HYGIENE_ERROR ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
}
