import { readFileSync } from 'node:fs'
import { createSignalAbortController, runProcess } from './lib/process.mts'
import { pnpmCommand } from './lib/repo.mts'

const controller = createSignalAbortController()

try {
  // Knip scopes ignoreIssues to a file, not an individual export.
  const config = readFileSync('knip.jsonc', 'utf8')
  for (const [, comments] of config.matchAll(/((?:^[ \t]*\/\/[^\n]*\n)*)^[ \t]*"ignoreIssues"\s*:/gm)) {
    if (!/\/\/ Issue #\d+ \/ Slice [^:]+:/.test(comments!)) {
      console.error('knip.jsonc: ignoreIssues 必须注明 // Issue #N / Slice X: 原因与销账条件')
      process.exitCode = 1
    }
  }
  const allowed = new Set([...config.matchAll(/^\/\/ allow-export (\S+ \S+)$/gm)].map(m => m[1]))

  const [cmd, cmdArgs] = pnpmCommand(['exec', 'knip', '--reporter', 'json'])
  const run = await runProcess(cmd, cmdArgs, {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'inherit',
    signal: controller.signal,
  })

  if (run.outcome === 'cancelled') {
    process.exitCode = controller.exitCode(run.exitCode)
  } else if (run.outcome === 'timed_out') {
    console.error(run.error?.message ?? 'knip 执行超时')
    process.exitCode = run.exitCode
  } else if (run.error) {
    console.error(`knip 启动失败或异常终止：${run.error.message}`)
    process.exitCode = run.exitCode || 1
  } else if (run.code !== 0 && run.code !== 1) {
    console.error(`knip 返回非预期退出码：${String(run.code)}`)
    process.exitCode = run.exitCode || 1
  } else {
    let parsed: { issues?: { file: string; [key: string]: unknown }[] }
    try {
      parsed = JSON.parse(run.stdout) as { issues?: { file: string; [key: string]: unknown }[] }
    } catch {
      throw new Error(`knip 未输出有效 JSON（exit=${run.code}）：${run.stdout.slice(0, 200)}`)
    }
    if (!Array.isArray(parsed.issues)) throw new Error('knip 输出缺少有效的 issues 数组')
    const issues = parsed.issues
    for (const { file, ...kinds } of issues) {
      for (const [kind, items] of Object.entries(kinds as Record<string, { name?: string }[]>)) {
        for (const item of items) {
          const name = item.name ?? JSON.stringify(item)
          if (kind === 'exports' && allowed.has(file + ' ' + name)) continue
          console.error(file, kind, name, ['dependencies', 'devDependencies', 'optionalPeerDependencies', 'unlisted', 'binaries', 'unresolved', 'catalog', 'catalogReferences'].includes(kind)
            ? '— 修正直接依赖或 catalog 声明；pnpm guidance retrieve workspace-catalog-deps'
            : '— 优先竖切接线；分段豁免须以 // Issue #N / Slice X: 立账；pnpm guidance retrieve staged-slice-and-knip')
          process.exitCode = 1
        }
      }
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
