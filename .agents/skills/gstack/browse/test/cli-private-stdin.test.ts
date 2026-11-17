import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const cli = path.resolve(import.meta.dir, '../src/cli.ts');

describe('fill-private stdin transport', () => {
  let root: string;
  let daemon: ReturnType<typeof Bun.serve>;
  let received: any[];
  let oldDaemon: boolean;
  let disconnect: boolean;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'browse-private-stdin-'));
    received = [];
    oldDaemon = false;
    disconnect = false;
    daemon = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: async req => {
      if (new URL(req.url).pathname === '/private-input' && req.method === 'GET') {
        if (oldDaemon) return new Response('not found', { status: 404 });
        return Response.json({ version: 1, instanceId: 'fixture-instance' },
          disconnect ? { headers: { Connection: 'close' } } : undefined);
      }
      if (new URL(req.url).pathname === '/private-input' && req.method === 'POST') {
        received.push(await req.json());
        return Response.json({ status: 'filled' });
      }
      return new Response('not found', { status: 404 });
    }});
    fs.writeFileSync(path.join(root, 'browse.json'), JSON.stringify({ pid: process.pid, port: daemon.port, token: 'fixture-private-token', mode: 'launched' }));
  });

  afterEach(() => { daemon.stop(true); fs.rmSync(root, { recursive: true, force: true }); });

  async function run(args: string[], value: string) {
    const env: Record<string, string> = {};
    for (const [key, item] of Object.entries(process.env)) {
      if (item !== undefined && !/^(BROWSE_|GSTACK_|PLAYWRIGHT_)/.test(key)) env[key] = item;
    }
    Object.assign(env, { HOME: root, GSTACK_HOME: path.join(root, '.gstack'), BROWSE_STATE_FILE: path.join(root, 'browse.json'), BROWSE_PROXY_URL: 'direct' });
    const child = Bun.spawn([process.execPath, cli, 'fill-private', ...args], {
      cwd: root, env, stdin: new TextEncoder().encode(value), stdout: 'pipe', stderr: 'pipe',
    });
    const [exit, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
    return { exit, output: stdout + stderr };
  }

  test('passes an exact stdin value without putting it in argv or output', async () => {
    const result = await run(['@e1', '--url', 'http://127.0.0.1:7010/device', '--tab-id', '7'], '--tab-id');
    expect(result.exit, result.output).toBe(0);
    expect(result.output).not.toContain('--tab-id');
    expect(received).toEqual([{ selector: '@e1', url: 'http://127.0.0.1:7010/device', value: '--tab-id', tabId: 7, instanceId: 'fixture-instance' }]);
  });

  test('rejects command-line values and empty input before contacting daemon', async () => {
    expect((await run(['@e1', '--url', 'http://127.0.0.1/', 'not-allowed-in-argv'], 'fixture')).exit).toBe(1);
    expect((await run(['@e1', '--url', 'http://127.0.0.1/'], '')).exit).toBe(1);
    expect(received).toEqual([]);
  });

  test('never submits a value to an old daemon', async () => {
    oldDaemon = true;
    expect((await run(['@e1', '--url', 'http://127.0.0.1/', '--tab-id', '7'], 'fixture-secret')).exit).toBe(1);
    expect(received).toEqual([]);
  });

  test('does not send input on a new connection after handshake disconnect', async () => {
    disconnect = true;
    expect((await run(['@e1', '--url', 'http://127.0.0.1/', '--tab-id', '7'], 'fixture-secret')).exit).toBe(1);
    expect(received).toEqual([]);
  });
});
