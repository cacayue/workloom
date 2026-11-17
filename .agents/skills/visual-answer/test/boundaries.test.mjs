import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { serve } from '../runtime/diagrams/server.mjs';
import { launch, offlinePage } from '../runtime/diagrams/browser.mjs';

function foreignHost(url) {
  return new Promise((resolve, reject) => {
    http.get(url + '/scene.json', { headers: { Host: 'untrusted.example' } }, response => { response.resume(); resolve(response.statusCode); }).on('error', reject);
  });
}
test('editor serves only its local origin and static roots', async () => {
  const server = await serve({ elements: [] });
  try {
    assert.equal((await fetch(server.url + '/scene.json')).status, 200);
    assert.equal(await foreignHost(server.url), 403);
    assert.equal((await fetch(server.url + '/fonts/../../package.json')).status, 404);
    assert.equal((await fetch(server.url + '/', { method: 'POST' })).status, 405);
  } finally { await server.close(); }
});
test('browser aborts external requests before network delivery', async () => {
  const browser = await launch(); const attempted = [];
  try {
    const page = await offlinePage(browser, attempted);
    await assert.rejects(page.goto('https://example.invalid/private-scene'));
    assert.deepEqual(attempted, ['https://example.invalid/private-scene']);
  } finally { await browser.close(); }
});
test('empty native scenes remain editable; blank previews report a clear error', async () => {
  const server = await serve({ elements: [] }); const browser = await launch();
  try {
    const page = await offlinePage(browser, [], server.url);
    await page.goto(server.url);
    await page.waitForFunction(() => !!window.visualAnswer);
    assert.equal(await page.evaluate(() => window.visualAnswer.normalize({ type: 'excalidraw', elements: [], appState: {}, files: {} }).elements.length), 0);
    await assert.rejects(page.evaluate(() => window.visualAnswer.exportScene({ elements: [] })), /没有可导出元素/);
  } finally { await browser.close(); await server.close(); }
});
