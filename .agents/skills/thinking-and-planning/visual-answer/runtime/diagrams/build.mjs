import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const dist = path.join(import.meta.dirname, 'dist');
export async function buildAssets() {
  await mkdir(dist, { recursive: true });
  let patched = 0;
  await build({
    entryPoints: [path.join(import.meta.dirname, 'browser.jsx')],
    outfile: path.join(dist, 'app.js'),
    bundle: true,
    format: 'iife',
    banner: { js: "window.EXCALIDRAW_ASSET_PATH = location.origin + '/';" },
    platform: 'browser',
    conditions: ['production'],
    define: { 'process.env.NODE_ENV': '"production"' },
    loader: { '.woff2': 'file', '.wasm': 'file' },
    legalComments: 'external',
    plugins: [{ name: 'local-font-fallback', setup(builder) {
      builder.onLoad({ filter: /excalidraw[/\\]dist[/\\]prod[/\\].*\.js$/ }, async ({ path: file }) => {
        const text = await readFile(file, 'utf8');
        const contents = text.replace(/(,"ASSETS_FALLBACK_URL",)`https:\/\/esm\.sh\/[^;]+?(?=\);)/g, (_, prefix) => { patched++; return prefix + 'window.EXCALIDRAW_ASSET_PATH'; });
        return { contents, loader: 'js' };
      });
    } }],
    logLevel: 'warning',
  });
  if (patched !== 1) throw new Error('Excalidraw font fallback changed; inspect the pinned upstream before building');
  await writeFile(path.join(dist, 'index.html'), `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Visual Answer · 可编辑画布</title><link rel="stylesheet" href="/app.css">
<style>body{margin:0;font-family:system-ui;height:100vh;display:flex;flex-direction:column}header{display:flex;gap:12px;padding:12px;align-items:center;flex-wrap:wrap}#canvas{flex:1;min-height:0}#error{color:#b42318;white-space:pre-wrap}#error:empty{display:none}</style>
<header><strong>可编辑画布</strong><span>编辑后由 Agent 保存到本次资料目录；最终 HTML 链接源文件与预览。</span></header>
<pre id="error" role="alert"></pre><div id="canvas"></div><script src="/app.js"></script></html>`);
}
if (process.argv[1] === import.meta.filename) await buildAssets();
