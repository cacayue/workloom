import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { renderMermaid } from '@mermaid-js/mermaid-cli';
import { launch, offlinePage } from './browser.mjs';
import { serve } from './server.mjs';
import { dist } from './build.mjs';

export async function render({ mode, input, out, browser, overwrite = false }) {
  if (!['mermaid', 'excalidraw'].includes(mode)) throw new Error('Mode must be mermaid or excalidraw');
  const text = await readFile(input, 'utf8');
  const source = mode === 'mermaid' ? text : JSON.parse(text);
  const base = path.resolve(out);
  const result = { source: base + (mode === 'mermaid' ? '.mmd' : '.excalidraw'), svg: base + '.svg', png: base + '.png', report: base + '.report.json', externalRequests: [] };
  const preserveSource = !overwrite && path.resolve(input) === result.source && (mode === 'mermaid' || source.type === 'excalidraw');
  if (!overwrite) for (const file of [result.source, result.svg, result.png, result.report].filter(file => !preserveSource || file !== result.source)) {
    try { await access(file); } catch { continue; }
    throw new Error(`Output already exists: ${file}`);
  }
  let server;
  const instance = await launch(browser);
  try {
    let rendered;
    if (mode === 'mermaid') {
      const protectedBrowser = { newPage: () => offlinePage(instance, result.externalRequests) };
      const options = { mermaidConfig: { securityLevel: 'strict', theme: 'default', fontFamily: 'Arial, Noto Sans CJK SC, sans-serif' } };
      const svg = await renderMermaid(protectedBrowser, text, 'svg', options);
      const png = await renderMermaid(protectedBrowser, text, 'png', options);
      rendered = { source: text, svg: svg.data, png: png.data };
    } else {
      await access(path.join(dist, 'app.js'));
      server = await serve(source);
      const page = await offlinePage(instance, result.externalRequests, server.url);
      await page.goto(server.url, { waitUntil: 'networkidle0' });
      await page.waitForFunction(() => !!window.visualAnswer);
      const value = await page.evaluate(input => window.visualAnswer.exportScene(input), source);
      rendered = { source: value.source, svg: value.svg, png: Buffer.from(value.png, 'base64') };
    }
    if (result.externalRequests.length) throw new Error('External resource blocked: ' + result.externalRequests.join(', '));
    await mkdir(path.dirname(base), { recursive: true });
    const flags = { flag: overwrite ? 'w' : 'wx' };
    for (const type of ['source', 'svg', 'png']) if (type !== 'source' || !preserveSource) await writeFile(result[type], rendered[type], flags);
    await writeFile(result.report, JSON.stringify({ mode, ...result, rendered: true, visualInspection: 'REQUIRED' }, null, 2), flags);
    return result;
  } finally { await instance.close(); if (server) await server.close(); }
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { browser: { type: 'string' }, overwrite: { type: 'boolean' } } });
  const [mode, input, out] = positionals;
  if (mode === 'edit' && input) {
    await access(path.join(dist, 'app.js'));
    const server = await serve(JSON.parse(await readFile(input, 'utf8')));
    console.log(`Editor: ${server.url}/?editor\nLocal only; use Ctrl+C to stop. No browser opened automatically.`);
    const stop = async () => { await server.close(); process.exit(0); };
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
    return;
  }
  if (!input || !out) throw new Error('Usage: node render.mjs mermaid|excalidraw INPUT OUT_PREFIX [--browser PATH] [--overwrite]; or edit SCENE');
  console.log(JSON.stringify(await render({ mode, input, out, browser: values.browser, overwrite: values.overwrite }), null, 2));
}
if (process.argv[1] === import.meta.filename) main().catch(error => { console.error(error.message); process.exitCode = 1; });
