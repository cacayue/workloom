import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { getActivityHistory } from '../src/activity';
import { resolveConfig } from '../src/config';
import { buildFetchHandler, __testInternals__ } from '../src/server';
import { __resetRegistry } from '../src/token-registry';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'browse-secret-test-'));
const config = resolveConfig({ BROWSE_STATE_FILE: path.join(root, 'state', 'browse.json') });
const marker = '#fixture-password-DO-NOT-LOG';
const token = 'fixture-root-token-for-secret-test';
let fail = false;
let mismatch = false;
let inFrame = false;
let documentChanged = false;
let activeOtherTab = false;
let observed = '';
let handle: ReturnType<typeof buildFetchHandler>;

beforeAll(() => {
  __resetRegistry();
  const bm = __testInternals__.browserManager;
  const locator = {
    fill: async (value: string) => { observed = value; if (fail) throw new Error(`fill rejected ${value}`); },
    inputValue: async () => mismatch ? 'different-value' : observed,
    dispatchEvent: async () => {},
  };
  const element = { ...locator, evaluate: async (_fn: unknown, input: { value: string }) => {
    if (documentChanged) return false;
    observed = input.value;
    if (fail) throw new Error(`private input rejected ${input.value}`);
    return !mismatch;
  }, dispose: async () => {} };
  Object.assign(locator, { elementHandle: async () => element });
  const page = {
    url: () => 'http://127.0.0.1', waitForLoadState: async () => {},
    keyboard: { type: async (value: string) => { observed = value; if (fail) throw new Error(`type rejected ${value}`); } },
  };
  const session = {
    getPage: () => page, getActiveFrameOrPage: () => page, getFrame: () => inFrame ? {} : null,
    resolveRef: async () => ({ locator }),
  };
  const other = { ...session, resolveRef: async () => ({ locator: { fill: async () => { observed = 'wrong-tab'; } } }) };
  Object.assign(bm, {
    isWatching: () => false, getCurrentUrl: () => page.url(), getTabCount: () => 1,
    getConnectionMode: () => 'launched', hasCookieImports: () => false,
    ensureCommandTab: async () => '', getActiveSession: () => activeOtherTab ? other : session,
    getSession: (id: number) => { if (id !== 1) throw new Error('unknown tab'); return session; },
    getPage: () => page, failIfNavigationBlocked: async (_page: unknown, action: Promise<unknown>) => action,
    resetFailures: () => {}, incrementFailures: () => {}, getFailureHint: () => '',
  });
  handle = buildFetchHandler({ authToken: token, browsePort: 34567, config, browserManager: bm, ownsTerminalAgent: false, startTime: Date.now() });
});

afterAll(() => { handle.stopListeners(); fs.rmSync(root, { recursive: true, force: true }); });

async function command(command: string, args: string[]): Promise<string> {
  if (command === 'fill-private') {
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const handshake = await handle.fetchLocal(new Request('http://127.0.0.1:34567/private-input', { headers }), null);
    const { instanceId } = await handshake.json();
    const response = await handle.fetchLocal(new Request('http://127.0.0.1:34567/private-input', {
      method: 'POST', headers,
      body: JSON.stringify({ instanceId, tabId: 1, selector: args[0], url: args[2], value: args[3] }),
    }), null);
    return response.text();
  }
  const response = await handle.fetchLocal(new Request('http://127.0.0.1:34567/command', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ command, args }),
  }), null);
  return response.text();
}

async function privatePost(body: Record<string, unknown>, auth = token): Promise<Response> {
  const headers = { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' };
  const handshake = await handle.fetchLocal(new Request('http://127.0.0.1:34567/private-input', { headers }), null);
  const { instanceId } = await handshake.json();
  return handle.fetchLocal(new Request('http://127.0.0.1:34567/private-input', {
    method: 'POST', headers,
    body: JSON.stringify({ instanceId, tabId: 1, selector: '@e1', url: 'http://127.0.0.1/', value: marker, ...body }),
  }), null);
}

describe('private input command', () => {
  for (const input of ['fill', 'type']) {
  for (const chained of [false, true]) {
    for (const failure of [false, true]) {
      test(`${input} ${chained ? 'inside chain' : 'direct'} ${failure ? 'failure' : 'success'} does not disclose value`, async () => {
        fail = failure;
        const args = input === 'fill-private' ? ['@e1', '--url', 'http://127.0.0.1/', marker]
          : input === 'fill' ? ['@e1', marker] : [marker];
        const response = chained
          ? await command('chain', [JSON.stringify([[input, ...args]])])
          : await command(input, args);
        expect(observed, response).toBe(marker);
        expect(response).not.toContain(marker);
        expect(JSON.stringify(getActivityHistory(100))).not.toContain(marker);
        expect(fs.readFileSync(config.auditLog, 'utf8')).not.toContain(marker);
      });
    }
  }
  }
  test('private route sends a value without exposing it', async () => {
    fail = false;
    const response = await command('fill-private', ['@e1', '--url', 'http://127.0.0.1/', marker]);
    expect(observed).toBe(marker);
    expect(response).not.toContain(marker);
    expect(JSON.stringify(getActivityHistory(100))).not.toContain(marker);
    expect(fs.readFileSync(config.auditLog, 'utf8')).not.toContain(marker);
  });
  test('private input fails closed when the current page differs from the allowed target', async () => {
    observed = '';
    fail = false;
    const response = await command('fill-private', ['@e1', '--url', 'http://127.0.0.1/other', marker]);
    expect(observed).toBe('');
    expect(response).not.toContain(marker);
  });
  test('private input reports failure when the value did not stick', async () => {
    mismatch = true;
    const response = await command('fill-private', ['@e1', '--url', 'http://127.0.0.1/', marker]);
    mismatch = false;
    expect(response).toContain('failed');
    expect(response).not.toContain(marker);
  });
  test('private input failure does not disclose an exception containing the value', async () => {
    fail = true;
    const response = await command('fill-private', ['@e1', '--url', 'http://127.0.0.1/', marker]);
    fail = false;
    expect(response).not.toContain(marker);
    expect(JSON.stringify(getActivityHistory(100))).not.toContain(marker);
    expect(fs.readFileSync(config.auditLog, 'utf8')).not.toContain(marker);
  });
  test('private input refuses a selected iframe', async () => {
    inFrame = true;
    observed = '';
    const response = await command('fill-private', ['@e1', '--url', 'http://127.0.0.1/', marker]);
    inFrame = false;
    expect(observed).toBe('');
    expect(response).not.toContain(marker);
  });
  test('private input rejects a document change before filling', async () => {
    documentChanged = true;
    observed = '';
    const response = await command('fill-private', ['@e1', '--url', 'http://127.0.0.1/', marker]);
    documentChanged = false;
    expect(observed).toBe('');
    expect(response).not.toContain(marker);
  });
  test('private input uses its target session even when the active tab differs', async () => {
    activeOtherTab = true;
    observed = '';
    const response = await command('fill-private', ['@e1', '--url', 'http://127.0.0.1/', marker]);
    activeOtherTab = false;
    expect(observed).toBe(marker);
    expect(response).not.toContain(marker);
  });
  test('unknown tab and stale daemon identity fail without filling', async () => {
    observed = '';
    expect((await privatePost({ tabId: 99 })).status).toBe(400);
    expect((await privatePost({ instanceId: 'stale-instance' })).status).toBe(400);
    expect(observed).toBe('');
  });
  test('private route requires root authorization', async () => {
    const response = await handle.fetchLocal(new Request('http://127.0.0.1:34567/private-input'), null);
    expect(response.status).toBe(401);
  });
});
