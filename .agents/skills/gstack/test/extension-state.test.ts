import { test, expect } from 'bun:test';
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const script = path.resolve(import.meta.dir, '../bin/gstack-extension');

test.each([false, true])('extension reads project state with explicit override=%s', (override) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gstack-extension-test-'));
  try {
    const repo = path.join(root, 'repo');
    const bin = path.join(root, 'bin');
    fs.mkdirSync(repo);
    fs.mkdirSync(bin);
    for (const command of ['pbcopy', 'osascript', 'open']) {
      fs.writeFileSync(path.join(bin, command), '#!/bin/sh\ncat >/dev/null\n', { mode: 0o755 });
    }
    expect(spawnSync('git', ['init', '-q'], { cwd: repo }).status).toBe(0);
    const state = path.join(repo, '.gos', 'work', 'gstack', 'browse.json');
    fs.mkdirSync(path.dirname(state), { recursive: true });
    fs.writeFileSync(state, JSON.stringify({ port: 12345 }, null, 2));
    const custom = path.join(root, 'custom.json');
    fs.writeFileSync(custom, JSON.stringify({ port: 23456 }, null, 2));
    const result = spawnSync('bash', [script], {
      cwd: repo, encoding: 'utf8', timeout: 10_000,
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, BROWSE_STATE_FILE: override ? custom : '' },
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`Browse server port: ${override ? 23456 : 12345}`);
    expect(fs.existsSync(path.join(repo, '.gstack'))).toBe(false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
