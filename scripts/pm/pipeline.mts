import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { writeFileAtomic } from '../lib/inputs.mts'
import { createSignalAbortController, runPipeline, type PipelineStage } from '../lib/process.mts'
import { fail } from '../lib/repo.mts'

const pmScript = (name: string) => resolve(import.meta.dirname, name + '.mts')

export async function runPmPipeline(
  mode: 'status' | 'roadmap',
  options: { readonly root?: string; readonly repo?: string; readonly write?: string; readonly signal?: AbortSignal } = {},
): Promise<number> {
  const rootArgs = options.root ? ['--root', options.root] : []
  const stages: PipelineStage[] = mode === 'status'
    ? [
        { name: 'pm:scan', command: process.execPath, args: [pmScript('scan'), '--branches', ...rootArgs] },
        {
          name: 'pm:gh enrich',
          command: process.execPath,
          args: [pmScript('gh'), 'enrich', ...rootArgs, ...(options.repo ? ['--repo', options.repo] : [])],
        },
        { name: 'pm:view', command: process.execPath, args: [pmScript('view'), '--format', 'status'] },
      ]
    : [
        { name: 'pm:scan', command: process.execPath, args: [pmScript('scan'), ...rootArgs] },
        { name: 'pm:view', command: process.execPath, args: [pmScript('view'), '--format', 'roadmap'] },
      ]

  const result = await runPipeline(stages, options.signal ? { signal: options.signal } : {})
  if (result.outcome !== 'succeeded') {
    if (result.failedStage && result.outcome !== 'cancelled') {
      console.error(`[pm:${mode}] 上游或管道阶段失败：${result.failedStage} (${result.outcome}, exit=${result.exitCode})`)
    }
    return result.exitCode || 1
  }

  if (mode === 'status') {
    process.stdout.write(result.stdout)
    return 0
  }

  const target = options.write
    ? resolve(options.write)
    : resolve(options.root ?? process.cwd(), 'ROADMAP.md')
  if (!existsSync(target) || readFileSync(target, 'utf8') !== result.stdout) {
    writeFileAtomic(target, result.stdout)
  }
  return 0
}

if (import.meta.main) {
  const controller = createSignalAbortController()
  try {
    const [mode, ...rest] = process.argv.slice(2)
    if (mode === '-h' || mode === '--help') {
      console.error('用法：pnpm pm:status [--root <dir>] [--repo <owner/name>] | pnpm pm:roadmap [--root <dir>] [--write <file>]')
      process.exitCode = 0
    } else if (mode !== 'status' && mode !== 'roadmap') {
      fail('用法：node scripts/pm/pipeline.mts <status|roadmap> [options]', 2)
    } else {
      const { values } = parseArgs({
        args: rest,
        options: {
          root: { type: 'string' },
          repo: { type: 'string' },
          write: { type: 'string' },
          help: { type: 'boolean', short: 'h', default: false },
        },
      })
      if (values.help) {
        console.error('用法：pnpm pm:status [--root <dir>] [--repo <owner/name>] | pnpm pm:roadmap [--root <dir>] [--write <file>]')
      } else {
        if (values.root === '' || values.write === '' || values.repo === '') fail('参数不能为空', 2)
        process.exitCode = await runPmPipeline(mode, {
          ...(values.root !== undefined ? { root: values.root } : {}),
          ...(values.repo !== undefined ? { repo: values.repo } : {}),
          ...(values.write !== undefined ? { write: values.write } : {}),
          signal: controller.signal,
        })
      }
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    const code = (error as { exitCode?: number } | undefined)?.exitCode
    process.exitCode = controller.receivedSignal()
      ? controller.exitCode(1)
      : typeof code === 'number' && code !== 0
        ? code
        : 1
  } finally {
    if (controller.receivedSignal() && (!process.exitCode || process.exitCode === 0)) {
      process.exitCode = controller.exitCode(1)
    }
    controller.dispose()
  }
}
