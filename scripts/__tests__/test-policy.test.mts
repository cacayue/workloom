import { checkIsolationRules } from "../conventions/shared.mts"
import { sourceFile } from "../lib/ast.mts"
import { collectMessages, type Message } from "../lib/report.mts"
import { expect, it } from 'vitest'
import { checkDesktopFile, checkTestManifest } from '../test-policy.mts'

const desktop = 'apps/desktop'
const file = (path: string, source?: string) => checkDesktopFile(desktop + '/' + path, source)
const manifest = (pkg: Parameters<typeof checkTestManifest>[1]) => checkTestManifest(desktop, pkg, false)

it('keeps Story play interactions, documentation and core tests', () => {
  expect(file('src/page.stories.tsx', `import { within as scope } from 'storybook/test'
    export const Page = { play: async ({canvasElement}) => {
      scope(canvasElement).getByRole('button')
    } }`)).toEqual([])
  expect(file('README.md', "import 'vitest/config'")).toEqual([])
  expect(file('src/ui.ts', '// import "vitest"\nconst title = "use @playwright/test"')).toEqual([])
  expect(checkDesktopFile('apps/server/src/__tests__/run.test.ts', "import 'vitest'")).toEqual([])
  expect(file('src/input.ts', `import * as tools from 'storybook/test'
    function render(tools) { return tools.expect() }
    tools.within(document.body)`)).toEqual([])
})

it.each(['src/foo.test.ts', '.storybook/render.spec.jsx', '__tests__/stream-replay.browser.jsx',
  'src/stream.testkit.mjs', 'scripts/testkit/transport.js'])('rejects the path without needing an import: %s', path => {
  expect(file(path, '')).toEqual([{ rule: 'C10', message: expect.stringContaining('testkit') }])
})

it.each(['vitest','@vitest/runner','@effect/vitest','@playwright/test','playwright-core','@testing-library/dom',
    'jest','@jest/core','mocha','chai','cypress','node:test','@storybook/addon-vitest','@storybook/test-runner'])('checks five code and text references to %s', id => {
  for (const code of ["import '"+id+"'","export * from '"+id+"'","require('"+id+"')","await import('"+id+"')","type A = import('"+id+"').X"]) {
    expect(file('src/probe.ts',code).map(v => v.rule)).toEqual(['C10'])
    expect(file('src/probe.ts','// '+code+'\nconst hint = '+JSON.stringify(code))).toEqual([])
  }
})

it.each([
  ['src/run.ts', "import type { UserConfig } from 'vitest/config'"],
  ['scripts/check.cjs', "module.exports = require('@playwright/test/reporters')"],
  ['.storybook/load.mts', "await import('@vitest/runner')"],
  ['src/page.stories.tsx', "export { test } from '@effect/vitest'"],
  ['vite.config.ts', "type Config = import('vitest/config').UserConfig"],
  ['src/loader.ts', "const tests = await import('@playwright/test')"],
  ['src/view.ts', "import '@testing-library/react'"],
])('rejects runner module references in %s: %s', (path, source) => {
  expect(file(path, source).map(v => v.rule)).toEqual(['C10'])
})

it.each([
  ['expect', "import { expect as check } from 'storybook/test'"],
  ['fn', "export { fn as fake } from 'storybook/test'"],
  ['spyOn', "const { spyOn: spy } = await import('storybook/test')"],
  ['mocked', "const kit = require('storybook/test'); const { mocked: fake } = kit"],
  ['expect', "import * as test from 'storybook/test'; const alias = test; alias.expect(value)"],
  ['fn', "(await import('storybook/test'))['fn']()"],
])('rejects the Storybook member %s through %s', (name, source) => {
  expect(file('src/view.stories.tsx', source)).toEqual([{ rule: 'C10', message: expect.stringMatching(new RegExp('\\b'+name+'\\b')) }])
  expect(file('src/view.stories.tsx', source.replace(name,'within'))).toEqual([])
})

it('checks all four dependency fields, runner scripts and manifest config', () => {
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    expect(manifest({ [field]: { '@storybook/addon-vitest': 'catalog:' } })).toEqual([expect.stringContaining(field)])
  }
  for (const entry of [
    {scripts:{test:'true'}}, {scripts:{verify:'pnpm build && pnpm exec vitest run'}},
    {scripts:{e2e:'npx playwright test'}}, {vitest:{}}, {storybook:{addons:['@storybook/test-runner']}},
  ] satisfies Parameters<typeof manifest>[0][]) expect(manifest(entry)).toHaveLength(1)
  expect(manifest({ scripts: { notes: 'echo "use vitest"', build: 'storybook build' }, description: 'vitest' })).toEqual([])
  const core = { scripts: { test: 'vitest run' }, devDependencies: { vitest: 'catalog:' } }
  expect(checkTestManifest('apps/server', core, true)).toEqual([])
  expect(checkTestManifest('packages/provider-core', core, false)).toHaveLength(1)
})

it('rejects runner config files, Vite test config and Storybook addon declarations', () => {
  expect(file('vitest.config.mts', '')[0]!.rule).toBe('C10')
  expect(file('vite.config.ts', 'export default defineConfig({ test: {} })')[0]!.rule).toBe('C9')
  expect(file('vite.config.ts', 'export default { server: { proxy: { test: "http://localhost" } } }')).toEqual([])
  const path = '.storybook/main.ts'
  expect(file(path, "const addons = ['@storybook/test-runner']; export default { addons }")[0]!.rule).toBe('C9')
  expect(file(path, `const list = ['@storybook/addon-vitest', {name: '@storybook/test-runner'}]
    export default { addons: list }`).map(v => v.rule)).toEqual(['C9', 'C9'])
  expect(file(path, `export default { addons: [{name: 'valid', options: {title: '@storybook/test-runner'}}] }`)).toEqual([])
})

function isolation(path:string, source:string) {
  const messages: Message[] = []
  collectMessages(messages)
  try { checkIsolationRules(sourceFile(path, source)) } finally { collectMessages() }
  return messages.map(({text}) => text.match(/\bC(?:26|28)\b/)?.[0])
}

it.each([
  ['apps/server/src/runtime/session.ts', "export * from '../providers/codex/codex-adapter.ts'", ['C26']],
  ['apps/server/src/runtime/session.ts', "import { registry } from '../providers/driver-registry.ts'; const label = 'codex'", []],
] as const)('checks provider isolation in %s: %s', (path,source,expected) => {
  expect(isolation(path,source)).toEqual(expected)
})

it.each([
  "import { setTimeout as delay } from 'node:timers/promises'; while (!ready) await delay(1)",
  'setImmediate(done)', 'setInterval(check)', 'setTimeout(done)', "Effect.sleep('1 millis')",
])('rejects real waits: %s', source => {
  expect(isolation('scripts/io.test.mts',source)).toEqual(['C28'])
})

it.each([
  ['scripts/io.test.mts', "await once(child, 'exit')", []],
  ['scripts/io.test.mts', "it('timer', () => { vi.useFakeTimers(); setTimeout(done); vi.runAllTimers() }); it.effect('sleep', () => Effect.sleep('1 millis'))", []],
  ['scripts/io.test.mts', "new Promise((_, reject) => setTimeout(() => reject(Error('I/O timeout')), 1000)); const start = performance.now(); await once(child, 'exit'); expect(performance.now() - start).toBeGreaterThanOrEqual(grace)", []],
] as const)('allows event or controlled clock in %s: %s', (path,source,expected) => {
  expect(isolation(path,source)).toEqual(expected)
})
