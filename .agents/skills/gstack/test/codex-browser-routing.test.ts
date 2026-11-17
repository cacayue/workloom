import { describe, test, expect } from 'bun:test';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vm from 'vm';
import { runGeneration } from '../scripts/gen-skill-docs';
import { discoverTemplates } from '../scripts/discover-skills';
import { generateCodexBrowserRouting } from '../scripts/resolvers/aside';
import { RESOLVERS } from '../scripts/resolvers';
import { HOST_PATHS } from '../scripts/resolvers/types';

const root = path.resolve(import.meta.dir, '..');

describe('Codex browser routing', () => {
  for (const host of ['claude', 'codex'] as const) {
    test(`registered routing survives real ${host} generation before legacy setup`, async () => {
      const out = fs.mkdtempSync(path.join(os.tmpdir(), 'gstack-codex-route-'));
      try {
        const result = await runGeneration({ host, outputRoot: out, log: () => {} });
        expect(result.exitCode).toBe(0);
        expect(RESOLVERS.CODEX_BROWSER).toBe(generateCodexBrowserRouting);
        for (const { tmpl } of discoverTemplates(root)) {
          const source = fs.readFileSync(path.join(root, tmpl), 'utf8');
          const liveBrowser = /\{\{(?:ASIDE_SETUP|ASIDE_RESEARCH|ASIDE_COOKBOOK|BROWSE_FALLBACK|THIRD_PARTY_ACTIONS|QA_METHODOLOGY)\b/.test(source)
            || ['SKILL.md.tmpl', 'qa/SKILL.md.tmpl', 'design-shotgun/SKILL.md.tmpl'].includes(tmpl);
          if (!liveBrowser) continue;
          expect(source).toContain('{{CODEX_BROWSER}}');
          const route = generateCodexBrowserRouting({ skillName: 'browse', tmplPath: '', host, paths: HOST_PATHS[host] });
          const installed = fs.readFileSync(path.join(root, tmpl.replace(/\.tmpl$/, '')), 'utf8');
          expect(installed.split(route)).toHaveLength(2);
        }
        const artifacts = result.artifacts.filter(a => a.kind === 'skill');
        let routed = 0;
        for (const artifact of artifacts) {
          const content = fs.readFileSync(path.join(out, artifact.relativePath), 'utf8');
          if (!content.includes('## Codex browser entry')) continue;
          const route = generateCodexBrowserRouting({ skillName: 'browse', tmplPath: '', host, paths: HOST_PATHS[host] });
          expect(content.split(route)).toHaveLength(2);
          const preamble = content.indexOf('## Preamble');
          if (preamble !== -1) expect(content.indexOf(route)).toBeLessThan(preamble);
          routed++;
        }
        expect(routed).toBe(21);
      } finally {
        fs.rmSync(out, { recursive: true, force: true });
      }
    });
  }

  test('HTML fixture exposes the independent expected signals', () => {
    const html = fs.readFileSync(path.join(root, 'browse/assets/codex-browser-probe.html'), 'utf8');
    const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
    const elements: Record<string, any> = {};
    const errors: string[] = [];
    const rejected: string[] = [];
    const requests: string[] = [];
    const sandbox = {
      document: { querySelector: (id: string) => elements[id] ??= {} },
      location: { href: 'https://fixture.test/probe.html' }, URL,
      console: { error: (value: string) => errors.push(value) },
      Promise: { reject: (error: Error) => rejected.push(error.message) },
      setTimeout: (callback: () => void) => callback(),
      fetch: (url: string) => { requests.push(url); return Promise.resolve(); },
    };
    vm.runInNewContext(script, sandbox);
    elements['#normal'].onclick();
    expect(elements['#state'].textContent).toBe('NORMAL_OK');
    expect(errors).toEqual([]);
    expect(() => elements['#sync'].onclick()).toThrow('PROBE_SYNC');
    elements['#promise'].onclick();
    expect(rejected).toEqual(['PROBE_PROMISE']);
    expect(() => elements['#delay'].onclick()).toThrow('PROBE_DELAY');
    elements['#console'].onclick();
    expect(errors).toEqual(['PROBE_CONSOLE']);
    errors.length = 0;
    elements['#burst'].onclick();
    expect(errors).toEqual(Array.from({ length: 24 }, (_, i) => `PROBE_BURST_${i + 1}`));
    elements['#network'].onclick();
    expect(requests).toEqual(['./codex-cdp-probe-blocked.json']);
    sandbox.location.href += '?loadError=1';
    expect(() => vm.runInNewContext(script, sandbox)).toThrow('PROBE_LOAD');
  });
});
