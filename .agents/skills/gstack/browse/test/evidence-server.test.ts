import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { startTestServer } from './test-server';

const root = mkdtempSync(join(tmpdir(), 'gstack-evidence-server-'));
const stateFile = join(root, 'browse.json');
let server: ReturnType<typeof Bun.spawn>;
let fixture: ReturnType<typeof startTestServer>;
let state: { port: number; token: string };

beforeAll(async () => {
  fixture = startTestServer();
  server = Bun.spawn([process.execPath, resolve(import.meta.dir, '../src/server.ts')], {
    env: { ...process.env, HOME: root, GSTACK_HOME: join(root, 'home'),
      PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), process.platform === 'darwin' ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright'),
      BROWSE_STATE_FILE: stateFile, CHROMIUM_PROFILE: join(root, 'profile'),
      DISPLAY: '', WAYLAND_DISPLAY: '',
      BROWSE_PORT: '0', BROWSE_PARENT_PID: '0', BROWSE_TUNNEL: '0', BROWSE_TUNNEL_LOCAL_ONLY: '0' },
    stdout: Bun.file(join(root, 'stdout.log')), stderr: Bun.file(join(root, 'stderr.log')),
  });
  const deadline = Date.now() + 15000;
  while (!existsSync(stateFile) && server.exitCode === null && Date.now() < deadline) await Bun.sleep(50);
  expect(existsSync(stateFile), readFileSync(join(root, 'stderr.log'), 'utf8')).toBe(true);
  state = JSON.parse(readFileSync(stateFile, 'utf8'));
}, 18000);

afterAll(async () => {
  fixture?.server.stop(true);
  server?.kill('SIGTERM');
  if (server && await Promise.race([server.exited, Bun.sleep(3000).then(() => null)]) === null) {
    server.kill('SIGKILL');
    await server.exited;
  }
  rmSync(root, { recursive: true, force: true });
});

function request(path: string, body: unknown, token = state.token) {
  return fetch(`http://127.0.0.1:${state.port}${path}`, { method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
const command = (name: string, args: string[], token = state.token) => request('/command', { command: name, args }, token);

test('HTTP evidence retains navigation, errors, network and closed-tab evidence with root-only access', async () => {
  expect((await command('evidence', ['start'])).status).toBe(200);
  expect((await command('goto', [`${fixture.url}/basic.html?code=SYNTHETIC_CODE`])).status).toBe(200);
  expect((await command('js', ["console.error('password=SYNTHETIC_PASSWORD'); setTimeout(() => { throw new Error('SYNTHETIC_EXCEPTION'); }, 0); await fetch('/missing-evidence-fixture').then(r => r.text())"])).status).toBe(200);
  expect((await command('evidence', ['stop'])).status).toBe(200);
  const file = join(root, 'capture.json');
  expect((await command('evidence', ['export', file])).status).toBe(200);
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const tab = data.window.tabId;
  expect(data.window).toMatchObject({ missingWindow: false, overflowed: false, pendingRequests: 0 });
  for (const kind of ['navigation', 'console', 'exception', 'request', 'response', 'requestfinished']) {
    expect(data.events.some((event: any) => event.kind === kind)).toBe(true);
  }
  expect(JSON.stringify(data)).not.toContain('SYNTHETIC_CODE');
  expect(JSON.stringify(data)).not.toContain('SYNTHETIC_PASSWORD');
  const mint = await request('/token', { clientId: 'synthetic-agent', scopes: ['read', 'write', 'admin', 'meta'] });
  expect(mint.status).toBe(200);
  const scoped = await mint.json() as { token: string };
  expect((await command('evidence', ['drain', '--evidence-tab', String(tab)], scoped.token)).status).toBe(403);
  expect((await command('evidence', ['list'], scoped.token)).status).toBe(403);
  expect((await command('closetab', [String(tab)])).status).toBe(200);
  const response = await command('evidence', ['drain', '--evidence-tab', String(tab)]);
  expect(response.status).toBe(200);
  expect(await response.text()).toContain('SYNTHETIC_EXCEPTION');
  const watch = await command('watch', []);
  expect(await watch.text()).toContain('watch requires headed mode');
  const stopped = await command('watch', ['stop']);
  expect(await stopped.text()).toContain('Not currently watching');

});
