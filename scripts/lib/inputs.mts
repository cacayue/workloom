// The cache records what each rule actually observed, including missing link targets,
// ignored files seen by directory walks, Git pathspec results and glob membership.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, globSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { relative, resolve } from 'node:path'

export const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('base64url')
type Observation = [kind: string, key: string]
export type Inputs = Record<string, string>
export function volatileInputs() { if (observations) observations['["volatile",""]'] = '' }
let observations: Inputs | undefined
export function recordInputs(inputs?: Inputs) { observations = inputs }
const fileKey = (path: string) => relative(process.cwd(), resolve(path)) || '.'
function observe<T>(kind: string, key: string, value: T, signature: () => string) {
  if (observations) observations[JSON.stringify([kind, key])] = signature()
  return value
}
export function read(path: string) {
  const value = readFileSync(path, 'utf8')
  return observe('text', fileKey(path), value, () => digest(value))
}
export const readJson = (path: string) => JSON.parse(read(path))
export function exists(path: string) {
  const value = existsSync(path)
  return observe('exists', fileKey(path), value, () => String(value))
}
export function isFile(path: string) {
  const value = !!statSync(path, {throwIfNoEntry:false})?.isFile()
  return observe('file', fileKey(path), value, () => String(value))
}
export function entries(path: string) {
  const value = readdirSync(path, {withFileTypes:true})
  return observe('dir', fileKey(path), value, () => digest(JSON.stringify(value.map(e => [e.name,e.isFile(),e.isDirectory(),e.isSymbolicLink()]))))
}
export function glob(pattern: string) {
  const value = globSync(pattern)
  return observe('glob', pattern, value, () => digest(JSON.stringify(value)))
}
export function gitFiles(...specs: string[]) {
  const value = execFileSync('git', ['ls-files','-co','--exclude-standard','-z','--',...specs], {encoding:'utf8',maxBuffer:32*1024*1024})
  return observe('git', JSON.stringify(specs), value, () => digest(value))
}
export function unchanged(inputs: Inputs) {
  const current: Inputs = {}
  recordInputs(current)
  try {
    for (const [key, expected] of Object.entries(inputs)) {
      const [kind, path]: Observation = JSON.parse(key)
      switch (kind) {
        case 'text': read(path); break
        case 'exists': exists(path); break
        case 'file': isFile(path); break
        case 'dir': entries(path); break
        case 'glob': glob(path); break
        case 'git': gitFiles(...JSON.parse(path)); break
        default: return false
      }
      if (current[key] !== expected) return false
    }
    return true
  } catch { return false }
  finally { recordInputs() }
}
