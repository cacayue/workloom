import { govern, type Check } from './gov.mts'
import { pnpmCommand } from './lib/repo.mts'
import { spawn } from 'node:child_process'
import { parseArgs } from 'node:util'
import { existsSync } from 'node:fs'
import { collectFlowContext } from './flow-context.mts'

const start = performance.now(), steps = new Set<string>()
const elapsed = () => ((performance.now() - start) / 1000).toFixed(1) + 's'
function envFailure(): never {
  console.error('FAIL check:fast [env] 当前工作树未安装依赖，请先执行 pnpm install')
  process.exit(1)
}
if (!existsSync('node_modules')) envFailure()

type Task = { step: string; args: string[]; card?: string }
function runTask({ step, args, card }: Task) {
  console.log('运行:', 'pnpm', ...args)
  return new Promise<{ step: string; card?: string; status: number | null; output: string; error?: Error }>((resolve) => {
    const [cmd, cmdArgs] = pnpmCommand(args)
    const child = spawn(cmd, cmdArgs, { stdio: ['ignore', 'pipe', 'pipe'] })
    const chunks: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => chunks.push(chunk))
    child.on('error', (error) => resolve({ step, ...(card ? { card } : {}), status: 1, output: Buffer.concat(chunks).toString('utf8'), error }))
    child.on('close', (status) => resolve({ step, ...(card ? { card } : {}), status, output: Buffer.concat(chunks).toString('utf8') }))
  })
}

async function runBatch(tasks: Task[]) {
  if (!tasks.length) return
  const results = await Promise.all(tasks.map(runTask))
  for (const r of results) {
    if ((r.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') envFailure()
    if (r.status !== 0) {
      console.error('FAIL check:fast [' + r.step + '] ' + elapsed())
      process.stderr.write(r.output)
      if (r.error) console.error(r.error.message)
      if (!r.output.includes('pnpm guidance retrieve')) {
        const card = r.step === 'lint'
          ? (/react\(/.test(r.output) ? 'react-19-state-ownership' : /typescript\(/.test(r.output) ? 'typescript-erasable-esm' : 'node-24-modern-apis')
          : r.card
        if (card) console.error('pnpm guidance retrieve ' + card)
      }
      process.exit(1)
    }
    if (['test', 'scripts'].includes(r.step)) process.stdout.write(r.output)
    steps.add(r.step)
  }
}

const govCards: Record<Check, string> = {
  conventions: 'workspace-catalog-deps',
  skills: 'branch-and-fast-verify',
  guidance: 'branch-and-fast-verify',
  tokens: 'desktop-design-tokens-and-stories',
  storyboards: 'branch-and-fast-verify',
}

async function runGovernance(selected: Check[]) {
  console.log('运行: gov', selected.join(','))
  const messages = await govern(selected)
  if (messages.some(m => m.level === 'error')) {
    const label = selected.map(s => (s === 'skills' ? 'skills:check' : s)).join(',')
    console.error('FAIL check:fast [' + label + '] ' + elapsed())
    for (const { level, text } of messages) console[level](text)
    if (!messages.some(m => m.text.includes('pnpm guidance retrieve'))) {
      console.error('pnpm guidance retrieve ' + govCards[selected[0]!])
    }
    process.exit(1)
  }
  for (const s of selected) steps.add(s === 'skills' ? 'skills:check' : s)
}

const { values: { base } } = parseArgs({ options: { base: { type: 'string' } } })
if (base === '') throw new Error('--base 需要 Git 基线')
const c = collectFlowContext({ base })
console.log('比较基线:', c.target ?? 'HEAD', c.baseline ?? '', '命中:', c.files.join(', ') || '无差量')
if (c.closeoutOnly) {
  const closeoutGov: Check[] = ['conventions']
  if (c.files.some(f => f === 'ROADMAP.md' || f.startsWith('docs/milestones/') || f.startsWith('docs/work/'))) closeoutGov.push('storyboards')
  await runGovernance(closeoutGov)
  const skippedCloseout = ['conventions', 'skills:check', 'guidance', 'tokens', 'storyboards', 'lint', 'typecheck', 'knip', 'typecheck:scripts', 'scripts', 'test'].filter(s => !steps.has(s))
  console.log('OK check:fast · 实际运行: ' + [...steps].join(', ') + '；未选中: ' + skippedCloseout.join(', ') + '（仅收口文档） ' + elapsed())
  process.exit(0)
}

const govSteps: Check[] = ['conventions']
if (c.files.some(f => f.startsWith('.agents/skills/') || f.startsWith('.agents/references/') || f === '.agents/servers/decision-router/routing-graph.json' || f === '.agents/servers/decision-router/bench-cases.json' || f === 'scripts/sync-skills.mts' || f === 'scripts/skill-invocation.mts')) govSteps.push('skills')
if (c.files.some(f => f.startsWith('.agents/skills/workloom/guidance/') || f === 'scripts/workloom-guidance.mts')) govSteps.push('guidance')
if (c.files.some(f => f === 'ui-design/DESIGN.md' || f === 'scripts/design-tokens.mts' || f === 'apps/desktop/src/styles/tokens.css')) govSteps.push('tokens')
if (c.files.some(f => f.startsWith('ui-design/storyboards/') || f === 'scripts/storyboard-build.mts' || f === 'scripts/storyboard-governance.mts' || f === 'ROADMAP.md' || f.startsWith('docs/milestones/') || f.startsWith('docs/work/') || f.startsWith('scripts/pm/'))) govSteps.push('storyboards')
await runGovernance(govSteps)

const staticTasks: Task[] = []
if (c.files.includes('.oxlintrc.json')) staticTasks.push({ step: 'lint', args: ['run', 'lint'] })
else if (c.lintFiles.length) staticTasks.push({ step: 'lint', args: ['exec', 'oxlint', ...c.lintFiles] })
if (c.fullTypecheck) staticTasks.push({ step: 'typecheck', args: ['run', 'typecheck'], card: 'typescript-erasable-esm' })
else for (const p of c.cascadePackages) staticTasks.push({ step: 'typecheck', args: ['--filter', p.name, 'run', 'typecheck'], card: 'typescript-erasable-esm' })
if (c.topologyChanged) staticTasks.push({ step: 'knip', args: ['run', 'check:knip'], card: 'staged-slice-and-knip' })
const scriptsChanged = c.files.some(f => f === 'tsconfig.scripts.json' || (f.startsWith('scripts/') && f.endsWith('.mts')))
const vitestConfigs = c.files.filter(f => /(?:^|\/)vitest\.config\.[cm]?ts$/.test(f))
const toolingChanged = c.files.some(f => f.startsWith('apps/server/scripts/')) || scriptsChanged || vitestConfigs.length > 0 || c.files.includes('apps/server/drizzle.config.ts')
if (toolingChanged && !c.fullTypecheck) staticTasks.push({ step: 'typecheck:scripts', args: ['run', 'typecheck:scripts'], card: 'typescript-erasable-esm' })
await runBatch(staticTasks)

const testTasks: Task[] = []
if (vitestConfigs.some(f => !f.includes('/'))) {
  testTasks.push({ step: 'test', args: ['test'], card: 'deterministic-tests' })
} else {
  if (scriptsChanged) testTasks.push({ step: 'scripts', args: ['exec', 'vitest', 'run', '--project', 'scripts'], card: 'deterministic-tests' })
  for (const p of c.testTargets) {
    const args = p.whole ? ['run', 'test'] : ['exec', 'vitest', 'related', ...p.files, '--run', '--passWithNoTests']
    testTasks.push({ step: 'test', args: ['--filter', p.name, ...args], card: 'deterministic-tests' })
  }
}
await runBatch(testTasks)

const skipped = ['conventions', 'skills:check', 'guidance', 'tokens', 'storyboards', 'lint', 'typecheck', 'knip', 'typecheck:scripts', 'scripts', 'test'].filter(s => !steps.has(s) && !(c.fullTypecheck && s === 'typecheck:scripts'))
console.log('OK check:fast · 实际运行:', [...steps].join(', '), '；未选中:', skipped.join(', ') || '无', elapsed())
