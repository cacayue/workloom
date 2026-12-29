import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { createSignalAbortController } from '../lib/process.mts'

export function markdownFiles(root: string, dir: string) {
  const path = resolve(root, dir)
  if (!existsSync(path)) return []
  return readdirSync(path, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.md'))
    .map(entry => dir + '/' + entry.name).sort()
}

export function localMarkdown(root: string, file: string) {
  if (!file.endsWith('.md') || isAbsolute(file)) return
  const inside = (path: string) => {
    const rel = relative(realpathSync(root), path)
    return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel)
  }
  const path = resolve(realpathSync(root), file)
  if (inside(path) && existsSync(path) && inside(realpathSync(path)) && statSync(path).isFile()) return path
}

export async function runCli(action: (signal: AbortSignal) => void | Promise<void>) {
  const controller = createSignalAbortController()
  try {
    await action(controller.signal)
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    const code = (error as { exitCode?: number } | undefined)?.exitCode
    process.exitCode = controller.receivedSignal()
      ? controller.exitCode(1)
      : typeof code === 'number' && code !== 0
        ? code
        : 1
  } finally {
    if (controller.receivedSignal() && !process.exitCode) {
      process.exitCode = controller.exitCode(1)
    }
    controller.dispose()
  }
}
