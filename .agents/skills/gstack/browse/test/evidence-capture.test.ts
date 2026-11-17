import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'bun:test';
import { EvidenceCapture, evidenceUrl, redactEvidenceText } from '../src/evidence-capture';
import { handleReadCommand } from '../src/read-commands';
import { checkScope } from '../src/token-registry';

class FakePage extends EventEmitter {
  current = 'about:blank';
  readonly frame = { url: () => this.current };
  url() { return this.current; }
  mainFrame() { return this.frame; }
}

function fakeRequest(url: string, method = 'GET', resourceType = 'fetch') {
  return {
    url: () => url,
    method: () => method,
    resourceType: () => resourceType,
    sizes: async () => ({ responseBodySize: 42 }),
    failure: () => ({ errorText: 'net::ERR_FAILED' }),
  } as any;
}

function fakeResponse(request: any, url: string, status = 200) {
  return { request: () => request, url: () => url, status: () => status } as any;
}

describe('EvidenceCapture', () => {
  it('keeps retained evidence root-only, including closed tabs and global lists', () => {
    expect(checkScope({ clientId: 'root' } as any, 'evidence')).toBe(true);
    for (const tabPolicy of ['own-only', 'shared']) {
      expect(checkScope({ clientId: 'agent', tabPolicy,
        scopes: ['read', 'write', 'admin', 'meta', 'control'] } as any, 'evidence')).toBe(false);
    }
  });

  it('removes URL userinfo from source URLs and diagnostic text', () => {
    const url = 'https://SYNTHETIC_USER:SYNTHETIC_PASSWORD@example.test/callback?code=SYNTHETIC_CODE#fragment';
    expect(evidenceUrl(url)).toBe('https://example.test/callback');
    expect(redactEvidenceText(`Failed at ${url}`)).toBe('Failed at https://example.test/callback');
  });

  it('captures a navigation window with console, sync/Promise exceptions, network completion and failure', async () => {
    const page = new FakePage();
    const capture = new EvidenceCapture(page as any, 7);
    expect(capture.start().missingWindow).toBe(false);

    page.current = 'https://example.test/start';
    page.emit('framenavigated', page.frame);
    page.emit('console', { type: () => 'error', text: () => 'PROBE_CONSOLE' });
    page.emit('pageerror', new Error('sync failure'));
    page.emit('pageerror', Object.assign(new Error('promise failure'), { name: 'UnhandledRejection' }));

    const ok = fakeRequest('https://example.test/api/ok?code=secret#frag');
    page.emit('request', ok);
    page.emit('response', fakeResponse(ok, 'https://example.test/api/ok?code=secret', 200));
    page.emit('requestfinished', ok);
    const failed = fakeRequest('https://example.test/api/fail');
    page.emit('request', failed);
    page.emit('requestfailed', failed);
    page.emit('domcontentloaded');
    page.emit('load');
    await new Promise((resolve) => setTimeout(resolve, 0));

    const all = capture.drain(0, 100);
    const first = capture.drain(0, 3);
    expect(all.window.tabId).toBe(7);
    expect(all.window.active).toBe(true);
    expect(all.window.pendingRequests).toBe(0);
    expect(first.hasMore).toBe(true);
    expect(all.events.map((event) => event.kind)).toContain('console');
    expect(all.events.filter((event) => event.kind === 'exception')).toHaveLength(2);
    expect(all.events.find((event) => event.kind === 'request')?.url)
      .toBe('https://example.test/api/ok');
    expect(all.events.find((event) => event.kind === 'response')?.status).toBe(200);
    expect(all.events.find((event) => event.kind === 'requestfinished')?.requestId)
      .toBe(all.events.find((event) => event.kind === 'request')?.requestId);
    expect(all.events.find((event) => event.kind === 'requestfailed')?.failure)
      .toContain('ERR_FAILED');
    expect(all.events.some((event) => event.kind === 'load')).toBe(true);

    const second = capture.drain(first.nextCursor, 1);
    expect(second.events).toHaveLength(1);
    expect(second.hasMore).toBe(true);
    expect(capture.stop().active).toBe(false);
  });

  it('records requestfinished synchronously and never carries a stop/restart into the next window', () => {
    const page = new FakePage();
    const capture = new EvidenceCapture(page as any, 4);
    capture.start();
    const request: any = fakeRequest('https://example.test/finish');
    request.sizes = () => new Promise(() => {});
    page.emit('request', request);
    page.emit('requestfinished', request);
    expect(capture.drain().events.map((event) => event.kind)).toEqual([
      'request',
      'requestfinished',
    ]);
    const stopped = capture.stop();
    expect(stopped.pendingRequests).toBe(0);
    capture.start();
    expect(capture.drain().events).toEqual([]);
  });

  it('freezes a stopped window when the page later closes, while an active close is visible', () => {
    const page = new FakePage();
    const capture = new EvidenceCapture(page as any, 5);
    capture.start();
    capture.stop();
    page.emit('close');
    const stopped = capture.drain();
    expect(stopped.window.tabClosed).toBe(true);
    expect(stopped.window.total).toBe(0);
    expect(stopped.events).toEqual([]);

    const activePage = new FakePage();
    const active = new EvidenceCapture(activePage as any, 6);
    active.start();
    activePage.emit('close');
    expect(active.drain().events.map((event) => event.kind)).toEqual(['tab_closed']);
    expect(active.window().tabClosed).toBe(true);
  });

  it('redacts explicit credential shapes and sanitizes collector source URLs', () => {
    const text = redactEvidenceText(
      'password=SYNTHETIC_PASSWORD Authorization: Bearer SYNTHETIC_BEARER access_token=SYNTHETIC_TOKEN',
    );
    expect(text).not.toContain('SYNTHETIC_PASSWORD');
    expect(text).not.toContain('SYNTHETIC_BEARER');
    expect(text).not.toContain('SYNTHETIC_TOKEN');
    expect(text).toContain('[redacted]');

    const json = JSON.stringify({
      password: 'SYNTHETIC_JSON_STRING',
      access_token: 98765432109876,
      authorization: [{ secret: 'SYNTHETIC_NESTED_TOKEN' }],
      note: 'keep diagnostic text',
    });
    const jsonRedacted = redactEvidenceText(json);
    expect(jsonRedacted).not.toContain('SYNTHETIC_JSON_STRING');
    expect(jsonRedacted).not.toContain('98765432109876');
    expect(jsonRedacted).not.toContain('SYNTHETIC_NESTED_TOKEN');
    expect(jsonRedacted).toContain('keep diagnostic text');
    const escaped = redactEvidenceText('{"password":"SYNTHETIC_\\\"QUOTED\\\"","note":"keep"}');
    expect(escaped).not.toContain('SYNTHETIC_');
    expect(escaped).toContain('keep');

    const page = new FakePage();
    page.current = 'https://fixture.invalid/callback?code=SYNTHETIC_CODE&state=SYNTHETIC_STATE#SYNTHETIC_FRAGMENT';
    const capture = new EvidenceCapture(page as any, 7);
    expect(capture.sourceUrl()).toBe('https://fixture.invalid/callback');

    capture.start();
    const structured = JSON.stringify({
      password: 'SYNTHETIC_JSON_STRING',
      access_token: 98765432109876,
      nested: { secret: 'SYNTHETIC_NESTED_TOKEN' },
      note: 'keep diagnostic text',
    });
    page.emit('console', { type: () => 'error', text: () => structured });
    const error: any = new Error(`Error: ${structured}`);
    error.stack = `Error: ${structured}\n    at fixture`;
    page.emit('pageerror', error);
    const events = capture.drain().events;
    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain('SYNTHETIC_JSON_STRING');
    expect(serialized).not.toContain('98765432109876');
    expect(serialized).not.toContain('SYNTHETIC_NESTED_TOKEN');
    expect(serialized).toContain('keep diagnostic text');
  });

  it('rejects a missing --evidence-tab value through the actual command dispatch', async () => {
    const calls: Array<number | undefined> = [];
    const bm = {
      startEvidence: (id?: number) => { calls.push(id); return {}; },
      stopEvidence: () => ({}), statusEvidence: () => ({}), listEvidence: () => [],
      drainEvidence: () => ({}), exportEvidence: () => 0,
    } as any;
    const session = { getPage: () => ({}), getActiveFrameOrPage: () => ({}) } as any;
    await expect(handleReadCommand('evidence', ['start', '--evidence-tab'], session, bm))
      .rejects.toThrow('Usage: evidence');
    expect(calls).toEqual([]);
    await handleReadCommand('evidence', ['start'], session, bm);
    expect(calls).toEqual([undefined]);
  });

  it('keeps tabs isolated and exposes tab close as a visible window end', () => {
    const one = new FakePage();
    const two = new FakePage();
    const a = new EvidenceCapture(one as any, 1);
    const b = new EvidenceCapture(two as any, 2);
    a.start();
    b.start();
    one.emit('console', { type: () => 'log', text: () => 'tab-one' });
    two.emit('console', { type: () => 'log', text: () => 'tab-two' });
    one.emit('close');

    expect(a.drain().events.map((event) => event.text)).toContain('tab-one');
    expect(a.drain().events.map((event) => event.text)).not.toContain('tab-two');
    expect(b.drain().events.map((event) => event.text)).toEqual(['tab-two']);
    expect(a.window().tabClosed).toBe(true);
    expect(a.window().active).toBe(false);
    expect(b.window().tabClosed).toBe(false);
  });

  it('writes evidence exports with owner-only permissions', async () => {
    const page = new FakePage();
    const capture = new EvidenceCapture(page as any, 8);
    capture.start();
    page.emit('console', { type: () => 'log', text: () => 'export' });
    const { mkdtempSync, readFileSync, statSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const path = await import('node:path');
    const dir = mkdtempSync(path.join(tmpdir(), 'gstack-evidence-'));
    try {
      const file = path.join(dir, 'evidence.json');
      capture.export(file);
      if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600);
      expect(JSON.parse(readFileSync(file, 'utf8')).events).toHaveLength(1);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('marks missing windows and bounded overflow instead of claiming completeness', () => {
    const page = new FakePage();
    page.current = 'https://example.test/already-loaded';
    const capture = new EvidenceCapture(page as any, 3, 2);
    expect(capture.start().missingWindow).toBe(true);
    page.emit('console', { type: () => 'log', text: () => 'one' });
    page.emit('console', { type: () => 'log', text: () => 'two' });
    page.emit('console', { type: () => 'log', text: () => 'three' });
    const result = capture.drain(0, 10);
    expect(result.window.overflowed).toBe(true);
    expect(result.window.dropped).toBe(1);
    expect(result.window.total).toBe(3);
    expect(result.events.map((event) => event.text)).toEqual(['two', 'three']);
  });
});

describe('headed viewport reset evidence retention', () => {
  it('rejects page replacement after a capture window has started', async () => {
    const { BrowserManager } = await import('../src/browser-manager');
    const bm = new BrowserManager();
    const page = new FakePage();
    const capture = new EvidenceCapture(page as any, 7);
    capture.start();
    page.emit('console', { type: () => 'log', text: () => 'retained-before-reset' });
    Object.assign(bm, { connectionMode: 'headed', activeTabId: 7,
      currentViewport: { width: 777, height: 555 },
      context: { newPage: async () => { throw new Error('page replacement must not run'); } } });
    (bm as any).evidenceCaptures.set(7, capture);
    (bm as any).pages.set(7, page);
    (bm as any).tabSessions.set(7, { page, getLoadedHtml: () => null });
    await expect(bm.resetViewport()).rejects.toThrow('Viewport reset would replace retained evidence');
    expect(bm.getCurrentViewport()).toEqual({ width: 777, height: 555 });
    expect(capture.window().active).toBe(true);
    expect(capture.drain(0, 20).events.some(event => event.text === 'retained-before-reset')).toBe(true);
  });
});
