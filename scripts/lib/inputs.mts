// The cache records what each rule actually observed, including missing link targets,
// ignored files seen by directory walks, Git pathspec results and glob membership.
import { hash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, globSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { relative } from 'node:path'

export const digest = (data: string | Buffer) => hash('sha256',data,'base64url')
export type Inputs = Record<string, string>
export function volatileInputs() { if (observations) observations['volatile\0'] = '' }
type Fingerprint = {stamp:string; hash:string}
export class FileHashes {
  readonly saved: Record<string,Fingerprint>
  dirty = false
  constructor(saved: Record<string,Fingerprint> = {}) { this.saved = Object.assign(Object.create(null),saved) }

  stamp(path:string) {
    const stat = statSync(path,{bigint:true})
    // ctime and identity also catch a restored mtime or an atomic replacement.
    // A coarse clock can assign the same stamp twice: never promote a fresh read.
    const lastChange = Math.max(Number(stat.mtimeMs),Number(stat.ctimeMs))
    const stable = Date.now() - lastChange >= 1000
    return stable ? [stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':') : ''
  }

  signature(path:string) {
    const stamp = this.stamp(path)
    const key = fileKey(path)
    const previous = this.saved[key]
    if (stamp && previous?.stamp === stamp) return previous.hash
    return this.remember(key,stamp,readFileSync(path))
  }

  remember(path:string,stamp:string,bytes:Buffer) {
    const previous = this.saved[path]
    const hash = digest(bytes)
    if (previous?.stamp !== stamp || previous.hash !== hash) {
      this.saved[path] = {stamp,hash}
      this.dirty = true
    }
    return hash
  }
}
let observations: Inputs | undefined
let recordingHashes: FileHashes | undefined
export function recordInputs(inputs?:Inputs, hashes?:FileHashes) {
  observations = inputs
  recordingHashes = hashes
}
const fileKey = (path:string) => relative(process.cwd(),path) || '.'
const validators = new Map<string,(key:string)=>string>()

// Register the reader and its signature once. Revalidation uses the recorded key
// directly; it neither records a second observation nor repeats path normalization.
function dependency<T>(kind:string, load:(key:string)=>T, sign:(value:T)=>string, keyOf=fileKey) {
  validators.set(kind, key => sign(load(key)))
  return (path:string) => {
    const value = load(path)
    if (observations) observations[kind+'\0'+keyOf(path)] = sign(value)
    return value
  }
}

export function read(path: string) {
  if (!observations) return readFileSync(path,'utf8')
  const key = fileKey(path), stamp = recordingHashes?.stamp(path)
  const bytes = readFileSync(path)
  observations['text\0'+key] = recordingHashes ? recordingHashes.remember(key,stamp!,bytes) : digest(bytes)
  return bytes.toString('utf8')
}
export const readJson = (path:string) => JSON.parse(read(path))
export const exists = dependency('exists', (path:string) => existsSync(path), String)
export const isFile = dependency('file', path => !!statSync(path,{throwIfNoEntry:false})?.isFile(), String)
export const entries = dependency('dir', path => readdirSync(path,{withFileTypes:true}),
  items => digest(JSON.stringify(items.map(e => [e.name,e.isFile(),e.isDirectory(),e.isSymbolicLink()]))))
export const glob = dependency('glob', pattern => globSync(pattern), paths => digest(JSON.stringify(paths)), key => key)
const gitListing = dependency('git', specs => execFileSync('git',[
  'ls-files','-co','--exclude-standard','-z','--',...JSON.parse(specs),
], {encoding:'utf8',maxBuffer:32*1024*1024}), digest, key => key)
export const gitFiles = (...specs:string[]) => gitListing(JSON.stringify(specs))

export function unchanged(inputs:Inputs, current:Inputs, hashes:FileHashes) {
  try {
    for (const [key,expected] of Object.entries(inputs)) {
      if (current[key] === undefined) {
        const separator = key.indexOf('\0')
        const kind = key.slice(0,separator), path = key.slice(separator+1)
        const signature = kind === 'text' ? hashes.signature(path) : validators.get(kind)?.(path)
        if (signature === undefined) return false
        current[key] = signature
      }
      if (current[key] !== expected) return false
    }
    return true
  } catch { return false }
}
