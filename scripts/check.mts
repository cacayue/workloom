import { existsSync } from 'node:fs'
import { createSignalAbortController, runProcess } from './lib/process.mts'
import { pnpmCommand } from './lib/repo.mts'

interface CheckStep {
  readonly name: string
  readonly command: string
  readonly args: readonly string[]
}

const steps: CheckStep[] = [
  { name: 'gov:all', command: process.execPath, args: ['scripts/gov.mts', 'all', '--no-cache'] },
  ...(['lint', 'check:knip', 'typecheck', 'build'] as const).map((name) => {
    const [command, args] = pnpmCommand(['run', name])
    return { name, command, args }
  }),
  (() => {
    const [command, args] = pnpmCommand(['storybook:build'])
    return { name: 'storybook:build', command, args }
  })(),
]

const controller = createSignalAbortController()
const startedAt = performance.now()
const totalElapsed = () => ((performance.now() - startedAt) / 1000).toFixed(1) + 's'
const passed: string[] = []

try {
  if (!existsSync('node_modules')) {
    console.error('FAIL check [env] 当前工作树未安装依赖，请先执行 pnpm install')
    process.exitCode = 1
  } else {
    for (const step of steps) {
      if (controller.signal.aborted) {
        process.exitCode = controller.exitCode(1)
        break
      }
      console.error(`[check] 开始: ${step.name}`)
      const result = await runProcess(step.command, step.args, {
        stdin: 'ignore',
        stdout: 'inherit',
        stderr: 'inherit',
        signal: controller.signal,
      })
      const stepTime = (result.durationMs / 1000).toFixed(1) + 's'
      if (result.outcome !== 'succeeded') {
        const skipped = steps.slice(passed.length + 1).map((s) => s.name)
        const reason = result.signal
          ? `signal ${result.signal}`
          : result.outcome === 'cancelled'
            ? 'cancelled'
            : result.outcome === 'timed_out'
              ? 'timeout'
              : `exit ${result.exitCode}`
        console.error(`[check] 失败: ${step.name} (${reason}, ${stepTime})`)
        if (result.error && result.outcome !== 'cancelled') console.error(result.error.message)
        console.error(`[check] 汇总: 已通过=${passed.join(', ') || '无'}; 失败=${step.name}; 未运行=${skipped.join(', ') || '无'} (${totalElapsed()})`)
        process.exitCode = controller.receivedSignal() ? controller.exitCode(result.exitCode) : result.exitCode || 1
        break
      }
      passed.push(step.name)
      console.error(`[check] 通过: ${step.name} (${stepTime})`)
    }
    if (passed.length === steps.length) {
      console.error(`[check] OK · 全部 ${steps.length} 项通过 (${totalElapsed()}): ${passed.join(', ')}`)
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = controller.receivedSignal() ? controller.exitCode(1) : 1
} finally {
  if (controller.receivedSignal() && !process.exitCode) {
    process.exitCode = controller.exitCode(1)
  }
  controller.dispose()
}
