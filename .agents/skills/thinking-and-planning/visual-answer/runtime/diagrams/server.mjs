import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { dist } from './build.mjs';

const fonts = path.resolve(import.meta.dirname, '../../node_modules/@excalidraw/excalidraw/dist/prod/fonts');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
export async function serve(input) {
  let origin;
  const server = http.createServer(async (request, response) => {
    try {
      if (request.headers.host !== new URL(origin).host) { response.writeHead(403).end(); return; }
      response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self'");
      if (request.method !== 'GET') { response.writeHead(405).end(); return; }
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (pathname === '/scene.json') {
        response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(input)); return;
      }
      const root = pathname.startsWith('/fonts/') ? fonts : dist;
      const relative = pathname.startsWith('/fonts/') ? pathname.slice(7) : pathname.slice(1) || 'index.html';
      const file = path.resolve(root, relative);
      if (!file.startsWith(root + path.sep)) { response.writeHead(403).end(); return; }
      const body = await readFile(file);
      response.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
    } catch (error) { response.writeHead(error.code === 'ENOENT' ? 404 : 400).end('Unavailable resource'); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
  return { url: origin, close: () => new Promise(resolve => server.close(resolve)) };
}
