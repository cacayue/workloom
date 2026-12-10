// The cache records what each rule actually observed, including missing link targets,
// ignored files seen by directory walks, Git pathspec results and glob membership.
import { hash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, globSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

export const digest = (data: string | Buffer) => hash('sha256',data,'base64url')
type Observation = [kind: string, key: string]
export type Inputs = Record<string, string>
export function volatileInputs() { if (observations) observations['["volatile",""]'] = '' }
type Fingerprint = {stamp:string; hash:string}
export class FileHashes {
  readonly saved: Record<string,Fingerprint>
  dirty = false
  constructor(saved: Record<string,Fingerprint> = {}) { this.saved = saved }

  signature(path:string) {
    const stat = statSync(path,{bigint:true})
    // ctime and identity also catch a restored mtime or an atomic replacement.
    // A coarse clock can assign the same stamp twice: never promote a fresh read.
    const stable = Date.now() - Number(stat.mtimeMs) >= 1000 && Date.now() - Number(stat.ctimeMs) >= 1000
    const stamp = stable ? [stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':') : ''
    const previous = this.saved[path]
    if (stamp && previous?.stamp === stamp) return previous.hash
    const hash = digest(readFileSync(path))
    if (previous?.stamp !== stamp || previous.hash !== hash) {
      this.saved[path] = {stamp,hash}
      this.dirty = true
    }
    return hash
  }
}
let observations: Inputs | undefined
export function recordInputs(inputs?: Inputs) { observations = inputs }
const fileKey = (path: string) => resolve(path)
function observe<T>(kind: string, key: string, value: T, signature: () => string) {
  if (observations) observations[JSON.stringify([kind, key])] = signature()
  return value
}
export function read(path: string) {
  const bytes = readFileSync(path)
  return observe('text', fileKey(path), bytes.toString('utf8'), () => digest(bytes))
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
export function unchanged(inputs: Inputs, current: Inputs, hashes: FileHashes) {
  recordInputs(current)
  try {
    for (const [key, expected] of Object.entries(inputs)) {
      if (current[key] === expected) continue
      const [kind, path]: Observation = JSON.parse(key)
      switch (kind) {
        case 'text': current[key] = hashes.signature(path); break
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
