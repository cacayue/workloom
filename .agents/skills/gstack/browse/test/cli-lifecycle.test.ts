import { expect, test } from 'bun:test';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

test('stop is idempotent and restart replaces the daemon without replaying shutdown', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gstack-lifecycle-'));
  const stateFile = join(dir, '.gstack', 'browse.json');
  const cli = resolve(import.meta.dir, '../src/cli.ts');
  const env = { ...process.env, BROWSE_STATE_FILE: stateFile, BROWSE_PARENT_PID: '0' };
  const readState = () => JSON.parse(readFileSync(stateFile, 'utf8'));
  const run = (command: string) => new Promise<{ code: number | null; output: string }>((done, reject) => {
    const child = spawn('bun', ['run', cli, command], { env, cwd: dir, timeout: 20000 });
    let output = '';
    child.stdout.on('data', chunk => output += chunk);
    child.stderr.on('data', chunk => output += chunk);
    child.on('error', reject);
    child.on('close', code => done({ code, output }));
  });
  try {
    expect((await run('status')).code).toBe(0);
    const first = readState();
    const restart = await run('restart');
    expect(restart.output).not.toContain('crashed');
    expect(restart.code).toBe(0);
    const second = readState();
    expect(second.pid).not.toBe(first.pid);
    expect((await run('status')).output).toContain('healthy');
    const concurrentRestart = run('restart');
    const deadline = Date.now() + 10000;
    while (existsSync(stateFile) && readState().pid === second.pid && Date.now() < deadline) {
      await Bun.sleep(10);
    }
    const [restarted, concurrentStatus] = await Promise.all([concurrentRestart, run('status')]);
    expect(restarted.code).toBe(0);
    expect(concurrentStatus.code).toBe(0);
    const current = readState();
    expect(restarted.output).toContain(`PID: ${current.pid}`);
    expect(concurrentStatus.output).toContain(`PID: ${current.pid}`);
    const stop = await run('stop');
    expect(stop.code).toBe(0);
    expect(existsSync(stateFile)).toBe(false);
    const again = await run('stop');
    expect(again.code).toBe(0);
    expect(again.output).not.toContain('Starting server');
    expect(existsSync(stateFile)).toBe(false);
  } finally {
    if (existsSync(stateFile)) {
      const state = readState();
      try { process.kill(state.pid, 'SIGINT'); } catch (error: any) {
        if (error.code !== 'ESRCH') throw error;
      }
      for (let i = 0; i < 50 && existsSync(stateFile); i++) await Bun.sleep(100);
      if (existsSync(stateFile)) throw new Error(`Cleanup failed; retained daemon state at ${stateFile}`);
    }
    rmSync(dir, { recursive: true, force: true });
  }
}, 60000);
