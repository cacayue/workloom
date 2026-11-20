import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

// Knip scopes ignoreIssues to a file, not an individual export.
const allowed = new Set([...readFileSync('knip.jsonc', 'utf8').matchAll(/^\/\/ allow-export (\S+ \S+)$/gm)].map(m => m[1]))
const run = spawnSync('pnpm', ['exec', 'knip', '--reporter', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
if (run.error) throw run.error
if (![0, 1].includes(run.status)) process.exit(run.status ?? 1)
const { issues } = JSON.parse(run.stdout)
for (const { file, ...kinds } of issues)
  for (const [kind, items] of Object.entries(kinds))
    for (const { name } of items) {
      if (kind === 'exports' && allowed.has(file + ' ' + name)) continue
      console.error(file, kind, name, '— 修正入口或直接依赖；pnpm guidance retrieve workspace-catalog-deps')
      process.exitCode = 1
    }
