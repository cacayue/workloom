import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { render } from '../runtime/diagrams/render.mjs';

const fixtures = path.join(import.meta.dirname, 'fixtures');
const out = await mkdtemp(path.join(process.env.VISUAL_ANSWER_TEST_OUT || tmpdir(), 'diagrams-'));

for (const name of ['sequence', 'state', 'er', 'gantt']) {
  test(`Mermaid ${name}: native source to SVG and PNG`, async () => {
    const result = await render({ mode: 'mermaid', input: path.join(fixtures, `${name}.mmd`), out: path.join(out, name) });
    assert.match(await readFile(result.svg, 'utf8'), /<svg/);
    assert.deepEqual([...await readFile(result.png)].slice(0, 8), [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.ok((await stat(result.png)).size > 1000);
    assert.deepEqual(result.externalRequests, []);
  });
}

test('Excalidraw: editable native scene and derived images', async () => {
  const result = await render({ mode: 'excalidraw', input: path.join(fixtures, 'freeform.json'), out: path.join(out, 'freeform') });
  const scene = JSON.parse(await readFile(result.source, 'utf8'));
  assert.equal(scene.type, 'excalidraw');
  const arrow = scene.elements.find(el => el.id === 'request-arrow');
  assert.equal(arrow.startBinding.elementId, 'client');
  assert.equal(arrow.endBinding.elementId, 'service');
  assert.ok(scene.elements.some(el => el.type === 'text' && el.text.includes('请求入口')));
  assert.ok(scene.elements.find(el => el.id === 'title').width > 340, 'loaded local scene fonts must determine Chinese title bounds');
  assert.match(await readFile(result.svg, 'utf8'), /<svg/);
  assert.deepEqual(result.externalRequests, []);
});

test('invalid Mermaid fails without a completed preview', async () => {
  await assert.rejects(render({ mode: 'mermaid', input: path.join(fixtures, 'invalid.mmd'), out: path.join(out, 'invalid') }));
  await assert.rejects(stat(path.join(out, 'invalid.png')));
});

test('missing browser reports failure, without downloading', async () => {
  await assert.rejects(render({ mode: 'mermaid', input: path.join(fixtures, 'sequence.mmd'), out: path.join(out, 'no-browser'), browser: path.join(out, 'absent-browser') }), /browser|executable|ENOENT/i);
});

console.log(`Evidence: ${out}`);

test('source already beside previews is preserved', async () => {
  const { copyFile } = await import('node:fs/promises');
  const source = path.join(out, 'in-place.mmd');
  await copyFile(path.join(fixtures, 'sequence.mmd'), source);
  const original = await readFile(source, 'utf8');
  const result = await render({ mode: 'mermaid', input: source, out: path.join(out, 'in-place') });
  assert.equal(await readFile(result.source, 'utf8'), original);
});

test('native scene background survives export', async () => {
  const { writeFile } = await import('node:fs/promises');
  const spec = JSON.parse(await readFile(path.join(fixtures, 'freeform.json'), 'utf8'));
  spec.appState.viewBackgroundColor = '#ff0000';
  spec.appState.exportBackground = false;
  spec.appState.exportWithDarkMode = true;
  const input = path.join(out, 'red.json'); await writeFile(input, JSON.stringify(spec));
  const result = await render({ mode: 'excalidraw', input, out: path.join(out, 'red') });
  const scene = JSON.parse(await readFile(result.source, 'utf8'));
  assert.equal(scene.appState.viewBackgroundColor, '#ff0000');
  assert.equal(scene.appState.exportBackground, false);
  assert.equal(scene.appState.exportWithDarkMode, true);
  const again = await render({ mode: 'excalidraw', input: result.source, out: path.join(out, 'red-again') });
  assert.match(await readFile(again.svg, 'utf8'), /filter="invert/);
});
