import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'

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

export function runCli(action: () => void) {
  try { action() } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
