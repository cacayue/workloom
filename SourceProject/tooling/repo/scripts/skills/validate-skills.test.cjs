const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const canonical = '.agents/skills/current/SKILL.md';
const alias = '.agents/skills/legacy/SKILL.md';
const validRow = `| current | description | result | [source](${canonical})<br>[legacy: source](${alias}) |`;

function runFixture(t, index, names = ['current', 'legacy']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-index-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (file, content) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  };
  write(canonical, '---\nname: current\n---\n# Current\n');
  write(alias, '---\nname: legacy\n---\n# Legacy\n');
  write('.agents/skills/gstack/.agents/skills/generated/SKILL.md', 'name: generated');
  write('.agents/skills/gstack/test/fixtures/alpha/SKILL.md', 'name: alpha');
  write('.agents/policies/local-skill-allowlist.txt', names.join('\n'));
  write('.agents/policies/local-skill-allowlist.json', JSON.stringify({ skills: names }));
  write('.agents/skills/CATALOG.md', index);
  const script = 'scripts/skills/validate-skills.cjs';
  write(script, fs.readFileSync(path.join(__dirname, 'validate-skills.cjs')));
  return spawnSync(process.execPath, [path.join(root, script)], { cwd: root, encoding: 'utf8' });
}

test('accepts all paths and an explicitly labelled historical alias without Git state', t => {
  assert.equal(runFixture(t, validRow).status, 0);
});

test('rejects a missing unchanged skill even outside a Git repository', t => {
  const result = runFixture(t, '');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /index missing source/);
});

test('rejects a missing alias source path', t => {
  const result = runFixture(t, `| current | description | result | [source](${canonical}) |`);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /index missing source.*legacy/);
});

test('rejects a stale source link', t => {
  const result = runFixture(t, validRow + '\n| stale | description | result | [source](.agents/skills/deleted/SKILL.md) |');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /unknown source/);
});

test('checks the source of an existing link with a fragment', t => {
  assert.equal(runFixture(t, validRow.replace(`(${canonical})`, `(${canonical}#usage)`)).status, 0);
});

test('rejects a stale source link with a fragment', t => {
  const result = runFixture(t, validRow + '\n| stale | description | result | [source](.agents/skills/deleted/SKILL.md#usage) |');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /unknown source/);
});

test('rejects a path attached to the wrong name or an unlabelled alias', t => {
  const result = runFixture(t, validRow.replace('legacy: source', 'source'));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /name.*legacy/);
});

test('prose links do not substitute for index rows', t => {
  const result = runFixture(t, `[current](${canonical}) [legacy](${alias})`);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /index missing source/);
});

test('retains allowlist mismatch detection', t => {
  const result = runFixture(t, validRow, ['current']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Allowlist TXT is out of sync/);
});
