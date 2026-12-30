import { existsSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { warnEvidenceLinks } from './lib/evidence-links.mts'
import { collectFlowContext } from './flow-context.mts'
import { govern, type Check } from './gov.mts'
import { createSignalAbortController, runProcess, type ProcessResult } from './lib/process.mts'
import { pnpmCommand } from './lib/repo.mts'

const start = performance.now()
const steps = new Set<string>()
const elapsed = () => ((performance.now() - start) / 1000).toFixed(1) + 's'
const maxCaptureBytes = 256 * 1024
const heartbeatIntervalMs = 5_000

function envFailure(): never {
  console.error('FAIL check:fast [env] 当前工作树未安装依赖，请先执行 pnpm install')
  process.exit(1)
}

type Task = { step: string; label: string; args: string[]; card?: string }

function failCard(step: string, output: string, fallback?: string): string | undefined {
  if (output.includes('pnpm guidance retrieve')) return undefined
  if (step === 'lint') {
    return /react\(/.test(output)
      ? 'react-19-state-ownership'
      : /typescript\(/.test(output)
        ? 'typescript-erasable-esm'
        : 'node-24-modern-apis'
  }
  return fallback
}

async function runBatch(tasks: Task[], parentSignal: AbortSignal): Promise<number | null> {
  if (!tasks.length) return null
  if (parentSignal.aborted) return 1

  const batchController = new AbortController()
  const onParentAbort = () => batchController.abort(parentSignal.reason)
  parentSignal.addEventListener('abort', onParentAbort, { once: true })
  const combinedSignal = batchController.signal

  const pending = new Map<Task, number>()
  const heartbeat = setInterval(() => {
    if (!pending.size) return
    const items = [...pending.entries()]
      .map(([t, at]) => `${t.label} (${((performance.now() - at) / 1000).toFixed(1)}s)`)
      .join(', ')
    console.error(`[check:fast] 运行中 (${elapsed()}): ${items}`)
  }, heartbeatIntervalMs)
  heartbeat.unref?.()

  try {
    const inFlight = new Set<Promise<{ task: Task; result: ProcessResult; startedAt: number }>>()
    for (const task of tasks) {
      console.error('运行:', 'pnpm', ...task.args)
      const startedAt = performance.now()
      pending.set(task, startedAt)
      const [cmd, cmdArgs] = pnpmCommand(task.args)
      const promise = runProcess(cmd, cmdArgs, {
        stdin: 'ignore',
        stdout: 'pipe',
        stderr: 'pipe',
        signal: combinedSignal,
        maxCaptureBytes,
      }).then((result) => ({ task, result, startedAt }))
      inFlight.add(promise)
    }

    while (inFlight.size > 0) {
      const done = await Promise.race(
        [...inFlight].map((p) => p.then((value) => ({ p, value }))),
      )
      inFlight.delete(done.p)
      const { task, result, startedAt } = done.value
      pending.delete(task)
      const taskDuration = ((performance.now() - startedAt) / 1000).toFixed(1) + 's'

      if (result.outcome !== 'succeeded') {
        if ((result.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') {
          batchController.abort(result.error)
          await Promise.allSettled(inFlight)
          envFailure()
        }
        if (!batchController.signal.aborted) {
          batchController.abort(result.error ?? new Error(`${task.label} failed`))
        }
        if (parentSignal.aborted) {
          console.error(`CANCELLED check:fast [${task.label}] ${taskDuration} (${elapsed()})`)
        } else {
          const detail = result.signal
            ? `signal ${result.signal}`
            : result.outcome === 'timed_out'
              ? 'timeout'
              : `exit ${result.exitCode}`
          console.error(`FAIL check:fast [${task.label}] ${taskDuration} (${detail}, 总计 ${elapsed()})`)
          if (result.stdout) process.stderr.write(result.stdout)
          if (result.stderr) process.stderr.write(result.stderr)
          if (result.error) console.error(result.error.message)
          const card = failCard(task.step, result.stdout + result.stderr, task.card)
          if (card) console.error('pnpm guidance retrieve ' + card)
        }
        await Promise.allSettled(inFlight)
        return result.exitCode || 1
      }

      console.error(`PASS check:fast [${task.label}] ${taskDuration}`)
      if (['test', 'scripts'].includes(task.step)) {
        if (result.stdout) process.stdout.write(result.stdout)
        if (result.stderr) process.stderr.write(result.stderr)
      }
      steps.add(task.step)
    }
    return null
  } finally {
    clearInterval(heartbeat)
    parentSignal.removeEventListener('abort', onParentAbort)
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
  console.error('运行: gov', selected.join(','))
  const messages = await govern(selected)
  if (messages.some(m => m.level === 'error')) {
    const label = selected.map(s => (s === 'skills' ? 'skills:check' : s)).join(',')
    console.error('FAIL check:fast [' + label + '] ' + elapsed())
    for (const { level, text } of messages) {
      if (level === 'log') console.error(text)
      else console[level](text)
    }
    if (!messages.some(m => m.text.includes('pnpm guidance retrieve'))) {
      console.error('pnpm guidance retrieve ' + govCards[selected[0]!])
    }
    return 1
  }
  for (const s of selected) steps.add(s === 'skills' ? 'skills:check' : s)
  return 0
}

async function main() {
  const controller = createSignalAbortController()
  try {
    const { values } = parseArgs({
      options: {
        base: { type: 'string' },
        help: { type: 'boolean', short: 'h', default: false },
      },
    })
    if (values.help) {
      console.error('用法：pnpm run check:fast [--base <ref>]')
      return
    }
    if (!existsSync('node_modules')) envFailure()
    if (values.base === '') throw new Error('--base 需要 Git 基线')
    const c = collectFlowContext({ base: values.base })
    console.error('比较基线:', c.target ?? 'HEAD', c.baseline ?? '', '命中:', c.files.join(', ') || '无差量')

    warnEvidenceLinks(c.files)

    if (c.closeoutOnly) {
      const closeoutGov: Check[] = ['conventions']
      if (c.files.some(f => f === 'ROADMAP.md' || f.startsWith('docs/milestones/') || f.startsWith('docs/work/'))) closeoutGov.push('storyboards')
      const govCode = await runGovernance(closeoutGov)
      if (govCode !== 0) { process.exitCode = govCode; return }
      const skippedCloseout = ['conventions', 'skills:check', 'guidance', 'tokens', 'storyboards', 'lint', 'typecheck', 'knip', 'typecheck:scripts', 'scripts', 'test'].filter(s => !steps.has(s))
      console.error('OK check:fast · 实际运行: ' + [...steps].join(', ') + '；未选中: ' + skippedCloseout.join(', ') + '（仅收口文档） ' + elapsed())
      return
    }

    const govSteps: Check[] = ['conventions']
    if (c.files.some(f => f.startsWith('.agents/skills/') || f.startsWith('.agents/references/') || f === '.agents/servers/decision-router/routing-graph.json' || f === '.agents/servers/decision-router/bench-cases.json' || f === 'scripts/sync-skills.mts' || f === 'scripts/skill-invocation.mts')) govSteps.push('skills')
    if (c.files.some(f => f.startsWith('.agents/skills/workloom/guidance/') || f === 'scripts/workloom-guidance.mts')) govSteps.push('guidance')
    if (c.files.some(f => f === 'ui-design/DESIGN.md' || f === 'scripts/design-tokens.mts' || f === 'apps/desktop/src/styles/tokens.css')) govSteps.push('tokens')
    if (c.files.some(f => f.startsWith('ui-design/storyboards/') || f === 'scripts/storyboard-build.mts' || f === 'scripts/storyboard-governance.mts' || f === 'ROADMAP.md' || f.startsWith('docs/milestones/') || f.startsWith('docs/work/') || f.startsWith('scripts/pm/'))) govSteps.push('storyboards')

    if (controller.signal.aborted) { process.exitCode = controller.exitCode(1); return }
    const govCode = await runGovernance(govSteps)
    if (govCode !== 0) { process.exitCode = govCode; return }
    if (controller.signal.aborted) { process.exitCode = controller.exitCode(1); return }

    const staticTasks: Task[] = []
    if (c.files.includes('.oxlintrc.json')) staticTasks.push({ step: 'lint', label: 'lint', args: ['run', 'lint'] })
    else if (c.lintFiles.length) staticTasks.push({ step: 'lint', label: 'lint', args: ['exec', 'oxlint', ...c.lintFiles] })
    if (c.fullTypecheck) staticTasks.push({ step: 'typecheck', label: 'typecheck', args: ['run', 'typecheck'], card: 'typescript-erasable-esm' })
    else for (const p of c.cascadePackages) staticTasks.push({ step: 'typecheck', label: `typecheck:${p.name}`, args: ['--filter', p.name, 'run', 'typecheck'], card: 'typescript-erasable-esm' })
    if (c.topologyChanged) staticTasks.push({ step: 'knip', label: 'knip', args: ['run', 'check:knip'], card: 'staged-slice-and-knip' })
    const scriptsChanged = c.files.some(f => f === 'tsconfig.scripts.json' || (f.startsWith('scripts/') && f.endsWith('.mts')))
    const vitestConfigs = c.files.filter(f => /(?:^|\/)vitest\.config\.[cm]?ts$/.test(f))
    const toolingChanged = c.files.some(f => f.startsWith('apps/server/scripts/')) || scriptsChanged || vitestConfigs.length > 0 || c.files.includes('apps/server/drizzle.config.ts')
    if (toolingChanged && !c.fullTypecheck) staticTasks.push({ step: 'typecheck:scripts', label: 'typecheck:scripts', args: ['run', 'typecheck:scripts'], card: 'typescript-erasable-esm' })

    const staticFail = await runBatch(staticTasks, controller.signal)
    if (staticFail !== null) { process.exitCode = controller.receivedSignal() ? controller.exitCode(staticFail) : staticFail; return }

    const testTasks: Task[] = []
    if (vitestConfigs.some(f => !f.includes('/'))) {
      testTasks.push({ step: 'test', label: 'test', args: ['test'], card: 'deterministic-tests' })
    } else {
      if (scriptsChanged) testTasks.push({ step: 'scripts', label: 'test:scripts', args: ['exec', 'vitest', 'run', '--project', 'scripts'], card: 'deterministic-tests' })
      for (const p of c.testTargets) {
        const args = p.whole ? ['run', 'test'] : ['exec', 'vitest', 'related', ...p.files, '--run', '--passWithNoTests']
        testTasks.push({ step: 'test', label: `test:${p.name}`, args: ['--filter', p.name, ...args], card: 'deterministic-tests' })
      }
    }

    const testFail = await runBatch(testTasks, controller.signal)
    if (testFail !== null) { process.exitCode = controller.receivedSignal() ? controller.exitCode(testFail) : testFail; return }

    const skipped = ['conventions', 'skills:check', 'guidance', 'tokens', 'storyboards', 'lint', 'typecheck', 'knip', 'typecheck:scripts', 'scripts', 'test'].filter(s => !steps.has(s) && !(c.fullTypecheck && s === 'typecheck:scripts'))
    console.error('OK check:fast · 实际运行:', [...steps].join(', '), '；未选中:', skipped.join(', ') || '无', elapsed())
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = controller.receivedSignal() ? controller.exitCode(1) : 1
  } finally {
    if (controller.receivedSignal() && !process.exitCode) {
      process.exitCode = controller.exitCode(1)
    }
    controller.dispose()
  }
}

await main()
