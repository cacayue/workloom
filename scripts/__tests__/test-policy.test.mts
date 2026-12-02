import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { checkDesktopFile, checkTestManifest } from '../test-policy.mts'

const desktop = 'apps/desktop'
const file = (path: string, source?: string) => checkDesktopFile(desktop + '/' + path, source)
const manifest = (pkg: Parameters<typeof checkTestManifest>[1]) => checkTestManifest(desktop, pkg, false)

it('keeps real Story play interactions, documentation and core tests', () => {
  for (const story of ['workbench', 'conversation']) {
    const path = desktop + '/src/components/workbench/' + story + '.stories.tsx'
    expect(checkDesktopFile(path, readFileSync(path, 'utf8'))).toEqual([])
  }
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

it.each([
  ['src/run.ts', "import type { UserConfig } from 'vitest/config'"],
  ['scripts/check.cjs', "module.exports = require('@playwright/test/reporters')"],
  ['.storybook/load.mts', "await import('@vitest/runner')"],
  ['src/page.stories.tsx', "export { test } from '@effect/vitest'"],
  ['vite.config.ts', "type Config = import('vitest/config').UserConfig"],
  ['src/loader.ts', "const tests = await import('@playwright/test')"],
  ['src/view.ts', "import '@testing-library/react'"],
])('rejects runner module references in %s: %s', (path, source) => {
  expect(file(path, source)).toEqual([{ rule: 'C10', message: expect.stringContaining('禁止导入') }])
})

it.each([
  ['expect', "import { expect as check } from 'storybook/test'"],
  ['fn', "export { fn as fake } from 'storybook/test'"],
  ['spyOn', "const { spyOn: spy } = await import('storybook/test')"],
  ['mocked', "const kit = require('storybook/test'); const { mocked: fake } = kit"],
  ['expect', "import * as test from 'storybook/test'; const alias = test; alias.expect(value)"],
  ['fn', "(await import('storybook/test'))['fn']()"],
])('rejects the Storybook member %s through its original binding', (name, source) => {
  expect(file('src/view.stories.tsx', source)).toEqual([{ rule: 'C10', message: expect.stringContaining('的 ' + name + '；') }])
})

it('checks all four dependency fields, runner scripts and manifest config', () => {
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    expect(manifest({ [field]: { '@storybook/addon-vitest': 'catalog:' } })).toEqual([expect.stringContaining(field)])
  }
  expect(manifest({ scripts: { test: 'true', verify: 'pnpm build && pnpm exec vitest run', e2e: 'npx playwright test' },
    vitest: {}, storybook: { addons: ['@storybook/test-runner'] } })).toHaveLength(5)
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
