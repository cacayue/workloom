#!/usr/bin/env node
/**
 * Validate repo-local skill files and generated synchronization artifacts.
 */

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../..');
const SKILL_ROOTS = [
  path.join(REPO_ROOT, '.agents', 'skills'),
];
const ALLOWLIST_TXT = path.join(REPO_ROOT, '.agents', 'policies', 'local-skill-allowlist.txt');
const ALLOWLIST_JSON = path.join(REPO_ROOT, '.agents', 'policies', 'local-skill-allowlist.json');
const SKILLS_INDEX = path.join(REPO_ROOT, '.agents', 'skills', 'CATALOG.md');

function walkSkillFiles(dir, results = []) {
  if (!fs.existsSync(dir)) {
    return results;
  }

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const gstackRoot = path.join(REPO_ROOT, '.agents', 'skills', 'gstack');
      if (entry.name === 'node_modules' || (dir === gstackRoot && (entry.name.startsWith('.') || entry.name === 'test'))) {
        continue;
      }
      walkSkillFiles(fullPath, results);
      continue;
    }

    if (entry.isFile() && entry.name === 'SKILL.md') {
      results.push(fullPath);
    }
  }

  return results;
}

function extractName(content) {
  const match = content.match(/^\s*name:\s*(.+?)\s*$/m);
  if (match) {
    return match[1].trim().replace(/^['"]|['"]$/g, '');
  }

  const headingMatch = content.match(/^#\s+(.+?)\s*$/m);
  return headingMatch ? headingMatch[1].trim() : '';
}

function normalizeLines(content) {
  return content
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .sort();
}

function fail(message) {
  console.error(`ERROR: ${message}`);
  return 1;
}

// The catalog uses repository-root paths and explicit "alias: ..." link labels.
// Validate the complete discovered set, independently of Git working-tree state.
function validateIndex(indexContent, skillsByPath) {
  let exitCode = 0;
  const covered = new Set();
  for (const line of indexContent.split(/\r?\n/)) {
    if (!line.trim().startsWith('|')) continue;
    const cells = line.split('|').map(cell => cell.trim());
    const rowName = cells[1];
    const pathCell = cells[4] || '';
    for (const link of pathCell.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)) {
      const [, label, target] = link;
      const source = target.split('#')[0];
      const name = skillsByPath.get(source);
      if (!name) {
        exitCode = fail(`Skills index unknown source "${source}"`);
      } else if (rowName !== name && !label.startsWith(`${name}: `)) {
        exitCode = fail(`Skills index name "${name}" missing from row or alias label for "${source}"`);
      } else {
        covered.add(source);
      }
    }
  }
  for (const source of skillsByPath.keys()) {
    if (!covered.has(source)) {
      exitCode = fail(`Skills index missing source "${source}". Refresh via skills-index-updater`);
    }
  }
  return exitCode;
}

function validateSkills() {
  let exitCode = 0;
  const skillFiles = SKILL_ROOTS.flatMap(root => walkSkillFiles(root));

  if (skillFiles.length === 0) {
    console.log('No repo-local skills found, skipping validation');
    process.exit(0);
  }

  const discoveredNames = [];
  const skillsByPath = new Map();

  for (const skillFile of skillFiles) {
    const relative = path.relative(REPO_ROOT, skillFile);
    const content = fs.readFileSync(skillFile, 'utf-8');

    if (content.trim().length === 0) {
      exitCode ||= fail(`${relative} - Empty file`);
      continue;
    }

    const skillName = extractName(content) || path.basename(path.dirname(skillFile));
    if (!skillName) {
      exitCode ||= fail(`${relative} - Missing frontmatter name`);
      continue;
    }

    discoveredNames.push(skillName);
    skillsByPath.set(relative.split(path.sep).join('/'), skillName);
  }

  const expectedNames = [...new Set(discoveredNames)].sort();

  if (!fs.existsSync(ALLOWLIST_TXT)) {
    exitCode ||= fail(`Missing allowlist: ${path.relative(REPO_ROOT, ALLOWLIST_TXT)}`);
  } else {
    const txtNames = normalizeLines(fs.readFileSync(ALLOWLIST_TXT, 'utf-8'));
    if (JSON.stringify(txtNames) !== JSON.stringify(expectedNames)) {
      exitCode ||= fail(
        `Allowlist TXT is out of sync. Re-run pwsh .agents/skills/local-skills-manifest/generate-manifest.ps1`,
      );
    }
  }

  if (!fs.existsSync(ALLOWLIST_JSON)) {
    exitCode ||= fail(`Missing allowlist: ${path.relative(REPO_ROOT, ALLOWLIST_JSON)}`);
  } else {
    const json = JSON.parse(fs.readFileSync(ALLOWLIST_JSON, 'utf-8'));
    const jsonNames = Array.isArray(json.skills) ? [...json.skills].sort() : [];
    if (JSON.stringify(jsonNames) !== JSON.stringify(expectedNames)) {
      exitCode ||= fail(
        `Allowlist JSON is out of sync. Re-run pwsh .agents/skills/local-skills-manifest/generate-manifest.ps1`,
      );
    }
  }

  if (!fs.existsSync(SKILLS_INDEX)) {
    exitCode ||= fail(`Missing skills index: ${path.relative(REPO_ROOT, SKILLS_INDEX)}`);
  } else {
    const indexContent = fs.readFileSync(SKILLS_INDEX, 'utf-8');
    const indexExitCode = validateIndex(indexContent, skillsByPath);
    exitCode ||= indexExitCode;
  }

  if (exitCode !== 0) {
    process.exit(exitCode);
  }

  console.log(`Validated ${skillFiles.length} SKILL.md files`);
  console.log(`Validated ${expectedNames.length} unique repo-local skill names`);
  console.log('Validated local skill allowlist and SKILLS_INDEX.md synchronization');
}

validateSkills();
