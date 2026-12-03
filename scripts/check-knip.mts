import { pnpmCommand } from './pnpm-command.mts'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

// Knip scopes ignoreIssues to a file, not an individual export.
const config = readFileSync('knip.jsonc', 'utf8')
for (const [, comments] of config.matchAll(/((?:^[ \t]*\/\/[^\n]*\n)*)^[ \t]*"ignoreIssues"\s*:/gm)) {
  if (!/\/\/ Issue #\d+ \/ Slice [^:]+:/.test(comments!)) {
    console.error('knip.jsonc: ignoreIssues 必须注明 // Issue #N / Slice X: 原因与销账条件')
    process.exitCode = 1
  }
}
const allowed = new Set([...config.matchAll(/^\/\/ allow-export (\S+ \S+)$/gm)].map(m => m[1]))
const run = spawnSync(...pnpmCommand(['exec', 'knip', '--reporter', 'json']), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
if (run.error) throw run.error
if (run.status !== 0 && run.status !== 1) process.exit(run.status ?? 1)
const { issues } = JSON.parse(run.stdout)
for (const { file, ...kinds } of issues)
  for (const [kind, items] of Object.entries(kinds as Record<string, { name?: string }[]>))
    for (const item of items) {
      const name = item.name ?? JSON.stringify(item)
      if (kind === 'exports' && allowed.has(file + ' ' + name)) continue
      console.error(file, kind, name, ['dependencies','devDependencies','optionalPeerDependencies','unlisted','binaries','unresolved','catalog','catalogReferences'].includes(kind)
        ? '— 修正直接依赖或 catalog 声明；pnpm guidance retrieve workspace-catalog-deps'
        : '— 优先竖切接线；分段豁免须以 // Issue #N / Slice X: 立账；pnpm guidance retrieve staged-slice-and-knip')
      process.exitCode = 1
    }
