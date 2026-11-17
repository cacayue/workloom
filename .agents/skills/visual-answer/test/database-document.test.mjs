import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { documentDatabase } from '../runtime/database/document.mjs';

const root = await mkdtemp(path.join(process.env.VISUAL_ANSWER_TEST_OUT || tmpdir(), 'database-'));
const input = path.join(import.meta.dirname, 'fixtures/database.sql');
const options = { input, revision: 'fixture-v1' };
console.log('Database evidence: ' + root);

test('complete document pipeline renders the same snapshot, dictionary, ER and HTML', async () => {
  const result = await documentDatabase({ ...options, out: path.join(root, 'complete') });
  const model = JSON.parse(await readFile(path.join(result.out, 'schema.json'), 'utf8'));
  const report = JSON.parse(await readFile(result.report, 'utf8'));
  assert.equal(report.status, 'generated');
  assert.equal(
    report.columns,
    model.tables.reduce((n, t) => n + t.columns.length, 0)
  );
  assert.equal(report.relationships, model.relationships.length);
  assert.deepEqual(report.externalRequests, []);
  assert.equal(report.visualInspection, 'REQUIRED');
  for (let i = 0; i < model.tables.length; i++) {
    assert.ok((await stat(path.join(result.out, 'tables', `table-${i + 1}.html`))).size > 1000);
  }
  assert.match(await readFile(result.page, 'utf8'), /tables\/table-1.html/);
  assert.ok((await stat(path.join(result.out, 'er.png'))).size > 1000);
});

test('an existing directory and its annotations are never overwritten', async () => {
  const out = path.join(root, 'existing');
  await mkdir(out);
  await writeFile(path.join(out, 'annotations.md'), 'human notes');
  await assert.rejects(documentDatabase({ ...options, out }), /EEXIST/);
  assert.equal(await readFile(path.join(out, 'annotations.md'), 'utf8'), 'human notes');
});

test('unsupported SQL fails before creating output', async () => {
  const bad = path.join(root, 'bad.sql');
  await writeFile(bad, 'SELECT * FROM customers;');
  const out = path.join(root, 'bad-output');
  await assert.rejects(documentDatabase({ input: bad, revision: 'bad', out }), /Unsupported/);
  await assert.rejects(stat(out), /ENOENT/);
});

test('missing browser leaves an incomplete report and no completed overview', async () => {
  const out = path.join(root, 'missing-browser');
  await assert.rejects(documentDatabase({ ...options, out, browser: path.join(root, 'absent-browser') }), /Browser unavailable/);
  assert.equal(JSON.parse(await readFile(path.join(out, 'report.json'), 'utf8')).status, 'incomplete');
  await assert.rejects(stat(path.join(out, 'index.html')), /ENOENT/);
});

test('actual ER and HTML retain literal entity, percent, dollar and tilde text', async () => {
  const input = path.join(root, 'literal.sql');
  await writeFile(
    input,
    `CREATE TABLE "hash#quot;name" ("x#lt;y" text DEFAULT '$x$');
CREATE TABLE "C%20" ("discount%%rate" int);
COMMENT ON TABLE "hash#quot;name" IS 'literal $amount$ and ~~removed~~';`
  );
  const result = await documentDatabase({ input, revision: 'literal-v1', out: path.join(root, 'literal') });
  const svg = await readFile(path.join(result.out, 'er.svg'), 'utf8');
  for (const name of ['hash#quot;name', 'x#lt;y', 'C%20', 'discount%%rate']) assert.ok(svg.includes(name), name);
  const html = await readFile(path.join(result.out, 'tables/table-1.html'), 'utf8');
  assert.ok(html.includes('literal $amount$ and ~~removed~~'));
  assert.ok(html.includes('$x$'));
  assert.ok(!html.includes('<del>removed</del>'));
});
