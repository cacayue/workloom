/**
 * Per-tab, windowed evidence capture for one browser session.
 *
 * This sits beside the existing console/network buffers: it does not replace
 * those CLI commands and it does not read response bodies, headers, cookies or
 * credentials. Listeners are installed once per Playwright page when the tab is
 * created, so navigation and reload are covered by the same window.
 */
import type { Page, Request, Response } from 'playwright';
import { writeSecureFile } from './file-permissions';
import { stripLoneSurrogates } from './sanitize';

export type EvidenceKind =
  | 'console'
  | 'exception'
  | 'request'
  | 'response'
  | 'requestfinished'
  | 'requestfailed'
  | 'navigation'
  | 'domcontentloaded'
  | 'load'
  | 'tab_closed'
  | 'page_crash';

export interface EvidenceEvent {
  seq: number;
  tabId: number;
  kind: EvidenceKind;
  at: number;
  url?: string;
  requestId?: number;
  method?: string;
  resourceType?: string;
  status?: number;
  durationMs?: number;
  size?: number;
  level?: string;
  text?: string;
  name?: string;
  message?: string;
  stack?: string;
  failure?: string;
}

export interface EvidenceWindow {
  tabId: number;
  active: boolean;
  startedAt: number | null;
  stoppedAt: number | null;
  tabClosed: boolean;
  missingWindow: boolean;
  overflowed: boolean;
  dropped: number;
  total: number;
  cursor: number;
  pendingRequests: number;
}

const DEFAULT_CAPACITY = 20_000;

function currentUrl(page: Page): string {
  try { return page.url(); } catch { return ''; }
}
const DEFAULT_DRAIN_LIMIT = 200;
const MAX_DRAIN_LIMIT = 2_000;

const SENSITIVE_ASSIGNMENT = /\b(password|passwd|pwd|access[_-]?token|refresh[_-]?token|id[_-]?token|token|secret|api[_-]?key|authorization)\b\s*[:=]\s*("(?:[^"\\]|\\.)*"|'[^']*'|[^\s,;]+)/gi;
const BEARER_TOKEN = /\bBearer\s+[A-Za-z0-9._~+\/=-]+/gi;
const JWT = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
// JSON.stringify output / quoted object keys: the closing quote sits between
// the key and the separator, so the unquoted assignment pattern cannot see it.
const QUOTED_SENSITIVE_ASSIGNMENT = /(["'])(password|passwd|pwd|access[_-]?token|refresh[_-]?token|id[_-]?token|token|secret|api[_-]?key|authorization)\1\s*:\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/gi;

const SENSITIVE_KEY = /^(password|passwd|pwd|access[_-]?token|refresh[_-]?token|id[_-]?token|token|secret|api[_-]?key|authorization)$/i;

function hasSensitiveJsonKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasSensitiveJsonKey);
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY.test(key) || hasSensitiveJsonKey(child)) return true;
    }
  }
  return false;
}

function redactJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactJsonValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, child]) => [
      key,
      SENSITIVE_KEY.test(key) ? '[redacted]' : redactJsonValue(child),
    ]));
  }
  return value;
}

function findJsonEnd(text: string, start: number): number {
  const stack: string[] = [];
  let inString = false;
  let escape = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === '{' || ch === '[') stack.push(ch);
    else if (ch === '}' || ch === ']') {
      const open = stack.pop();
      if (!open || (open === '{' && ch !== '}') || (open === '[' && ch !== ']')) return -1;
      if (stack.length === 0) return i;
    }
  }
  return -1;
}

/** Redact named sensitive fields in valid JSON fragments, preserving other keys. */
function redactJsonFragments(text: string): string {
  try {
    const parsed = JSON.parse(text);
    if ((parsed && typeof parsed === 'object') && hasSensitiveJsonKey(parsed)) {
      return JSON.stringify(redactJsonValue(parsed));
    }
  } catch {
    // Not a complete JSON document; scan embedded fragments below.
  }
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch !== '{' && ch !== '[') { out += ch; i++; continue; }
    const end = findJsonEnd(text, i);
    if (end < 0) { out += ch; i++; continue; }
    const fragment = text.slice(i, end + 1);
    try {
      const parsed = JSON.parse(fragment);
      if (parsed && typeof parsed === 'object' && hasSensitiveJsonKey(parsed)) {
        out += JSON.stringify(redactJsonValue(parsed));
        i = end + 1;
        continue;
      }
    } catch {
      // Not JSON; keep the brace/bracket as ordinary diagnostic text.
    }
    out += ch;
    i++;
  }
  return out;
}

/** Redact explicit credential shapes while retaining the rest of the text. */
export function redactEvidenceText(value: string): string {
  let text = stripLoneSurrogates(value)
    .replace(/(https?:\/\/)[^\s/"'<>]*@/gi, '$1')
    .replace(/(https?:\/\/[^\s"'<>]+?)[?#][^\s"'<>]*/g, '$1')
    .replace(BEARER_TOKEN, 'Bearer [redacted]')
    .replace(JWT, '[redacted-jwt]');
  text = redactJsonFragments(text)
    .replace(BEARER_TOKEN, 'Bearer [redacted]')
    .replace(JWT, '[redacted-jwt]')
    .replace(QUOTED_SENSITIVE_ASSIGNMENT, '$1$2$1: [redacted]')
    .replace(SENSITIVE_ASSIGNMENT, '$1=[redacted]');
  return text;
}

function cleanText(value: string): string {
  return redactEvidenceText(value);
}

/** Remove URL credentials, query and fragment before retaining diagnostics. */
export function evidenceUrl(raw: string): string {
  try {
    const url = new URL(raw);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return cleanText(raw).replace(/[?#].*$/, '');
  }
}

export class EvidenceCapture {
  private readonly page: Page;
  private readonly tabId: number;
  private readonly capacity: number;
  private events: EvidenceEvent[] = [];
  private nextSeq = 1;
  private total = 0;
  private dropped = 0;
  private active = false;
  private startedAt: number | null = null;
  private stoppedAt: number | null = null;
  private tabClosed = false;
  private missingWindow = false;
  private requests = new Map<Request, { id: number; startedAt: number }>();
  private nextRequestId = 1;

  constructor(page: Page, tabId: number, capacity = DEFAULT_CAPACITY) {
    this.page = page;
    this.tabId = tabId;
    this.capacity = capacity;
    this.attach();
  }

  private attach(): void {
    this.page.on('console', (msg: any) => {
      if (!this.active) return;
      this.add({ kind: 'console', level: String(msg.type()), text: cleanText(String(msg.text())) });
    });
    this.page.on('pageerror', (error: any) => {
      if (!this.active) return;
      this.add({
        kind: 'exception',
        name: cleanText(String(error?.name ?? 'Error')),
        message: cleanText(String(error?.message ?? error)),
        stack: error?.stack ? cleanText(String(error.stack)) : undefined,
      });
    });
    this.page.on('request', (request: Request) => {
      if (!this.active) return;
      const id = this.nextRequestId++;
      this.requests.set(request, { id, startedAt: Date.now() });
      this.add({
        kind: 'request',
        requestId: id,
        method: request.method(),
        resourceType: request.resourceType(),
        url: evidenceUrl(request.url()),
      });
    });
    this.page.on('response', (response: Response) => {
      if (!this.active) return;
      const request = response.request();
      const tracked = this.requests.get(request);
      this.add({
        kind: 'response',
        requestId: tracked?.id,
        status: response.status(),
        durationMs: tracked ? Date.now() - tracked.startedAt : undefined,
        url: evidenceUrl(response.url()),
      });
    });
    this.page.on('requestfinished', (request: Request) => {
      if (!this.active) return;
      const tracked = this.requests.get(request);
      if (!tracked) return;
      // Record the terminal fact synchronously. Sizes are not required by the
      // evidence contract and awaiting them here would let stop/restart race
      // a still-pending completion into the wrong window.
      this.requests.delete(request);
      this.add({
        kind: 'requestfinished',
        requestId: tracked.id,
        method: request.method(),
        resourceType: request.resourceType(),
        url: evidenceUrl(request.url()),
        durationMs: Date.now() - tracked.startedAt,
      });
    });
    this.page.on('requestfailed', (request: Request) => {
      if (!this.active) return;
      const tracked = this.requests.get(request);
      if (tracked) this.requests.delete(request);
      this.add({
        kind: 'requestfailed',
        requestId: tracked?.id,
        method: request.method(),
        resourceType: request.resourceType(),
        url: evidenceUrl(request.url()),
        durationMs: tracked ? Date.now() - tracked.startedAt : undefined,
        failure: cleanText(String(request.failure()?.errorText ?? 'request failed')),
      });
    });
    this.page.on('framenavigated', (frame: any) => {
      if (!this.active) return;
      if (frame === this.page.mainFrame()) {
        this.add({ kind: 'navigation', url: evidenceUrl(frame.url()) });
      }
    });
    this.page.on('domcontentloaded', () => { if (this.active) this.add({ kind: 'domcontentloaded', url: evidenceUrl(currentUrl(this.page)) }); });
    this.page.on('load', () => { if (this.active) this.add({ kind: 'load', url: evidenceUrl(currentUrl(this.page)) }); });
    this.page.on('crash', () => {
      this.tabClosed = true;
      this.active = false;
      this.add({ kind: 'page_crash', url: evidenceUrl(currentUrl(this.page)) });
    });
    this.page.on('close', () => {
      this.tabClosed = true;
      this.active = false;
      this.add({ kind: 'tab_closed', url: evidenceUrl(currentUrl(this.page)) });
    });
  }

  private add(event: Omit<EvidenceEvent, 'seq' | 'tabId' | 'at'>): void {
    if (!this.active && event.kind !== 'tab_closed' && event.kind !== 'page_crash') return;
    // A stopped window is immutable. Physical close/crash may update the
    // separate tabClosed marker, but must not append to or extend the window.
    if (this.stoppedAt !== null && (event.kind === 'tab_closed' || event.kind === 'page_crash')) return;
    const entry: EvidenceEvent = { ...event, seq: this.nextSeq++, tabId: this.tabId, at: Date.now() };
    this.total++;
    this.events.push(entry);
    if (this.events.length > this.capacity) {
      this.events.shift();
      this.dropped++;
    }
  }

  start(): EvidenceWindow {
    if (this.tabClosed) throw new Error('Evidence capture cannot start after tab close.');
    if (this.active) throw new Error('Evidence capture is already active for this tab.');
    this.events = [];
    this.nextSeq = 1;
    this.total = 0;
    this.dropped = 0;
    this.requests.clear();
    this.tabClosed = false;
    this.startedAt = Date.now();
    this.stoppedAt = null;
    // Starting after the tab already has a document means the initial load is
    // outside the window; expose that instead of pretending the window is full.
    this.missingWindow = this.page.url() !== 'about:blank';
    this.active = true;
    return this.window();
  }

  stop(): EvidenceWindow {
    if (!this.active && this.stoppedAt === null && !this.tabClosed) {
      throw new Error('Evidence capture is not active for this tab.');
    }
    this.stoppedAt ??= Date.now();
    this.active = false;
    return this.window();
  }

  window(): EvidenceWindow {
    return {
      tabId: this.tabId,
      active: this.active,
      startedAt: this.startedAt,
      stoppedAt: this.stoppedAt,
      tabClosed: this.tabClosed,
      missingWindow: this.missingWindow,
      overflowed: this.dropped > 0,
      dropped: this.dropped,
      total: this.total,
      cursor: this.nextSeq - 1,
      pendingRequests: this.requests.size,
    };
  }

  drain(cursor = 0, limit = DEFAULT_DRAIN_LIMIT): {
    window: EvidenceWindow;
    events: EvidenceEvent[];
    nextCursor: number;
    hasMore: boolean;
  } {
    const bounded = Math.max(1, Math.min(MAX_DRAIN_LIMIT, limit));
    const events = this.events.filter((event) => event.seq > cursor).slice(0, bounded);
    const nextCursor = events.length > 0 ? events[events.length - 1].seq : cursor;
    return {
      window: this.window(),
      events,
      nextCursor,
      hasMore: this.events.some((event) => event.seq > nextCursor),
    };
  }

  sourceUrl(): string {
    return evidenceUrl(currentUrl(this.page));
  }

  export(filePath: string): number {
    const data = { window: this.window(), events: this.events };
    writeSecureFile(filePath, JSON.stringify(data, null, 2) + '\n');
    return this.events.length;
  }
}
