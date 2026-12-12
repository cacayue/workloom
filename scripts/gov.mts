import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import { FileHashes, digest, glob, recordInputs, unchanged, type Inputs } from './lib/inputs.mts'
import { collectMessages, useFileCache, type FileCache, type Message } from './lib/report.mts'

const checks = {
  conventions: async () => (await import('./check-repo-conventions.mts')).checkConventions(),
  skills: async () => (await import('./sync-skills.mts')).checkSkills(),
  guidance: async () => (await import('./workloom-guidance.mts')).validateGuidance(),
  tokens: async () => { (await import('./design-tokens.mts')).checkTokens() },
  storyboards: async () => (await import('./storyboard-build.mts')).buildStoryboards(true),
}
export type Check = keyof typeof checks
type Entry = {version:string; inputs:Inputs; messages:Message[]; files:FileCache}
const cachePath = '.local/cache/gov-v1.json'

export async function govern(names: Check[], noCache = false) {
  let cache: Partial<Record<Check, Entry>> & {hashes?: FileHashes['saved']} = {}
  if (!noCache) {
    try { cache = JSON.parse(readFileSync(cachePath,'utf8')) ?? {} }
    catch (error) { if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
  }
  const hashes = new FileHashes(cache.hashes)
  const rules = glob('scripts/**/*.mts').filter(p => !p.startsWith(['scripts','__tests__',''].join(sep))).sort()
  const ruleHashes = [...rules,'pnpm-lock.yaml'].map(path => [path,hashes.signature(path)])
  const version = digest(JSON.stringify([process.version,process.platform,resolve('.'),ruleHashes]))
  const current: Inputs = {}
  const diagnostics: Message[] = []
  let changed = false
  for (const name of names) {
    let entry = cache[name]
    if (!entry || entry.version !== version || !unchanged(entry.inputs,current,hashes)) {
      entry = {version,inputs:{},messages:[],files:entry?.version === version ? entry.files : {}}
      useFileCache(noCache ? undefined : entry.files)
      recordInputs(noCache ? undefined : entry.inputs, hashes)
      collectMessages(entry.messages)
      try { await checks[name]() }
      catch (e) { entry.messages.push({level:'error',text:e instanceof Error ? e.message : String(e)}) }
      finally { recordInputs(); collectMessages(); useFileCache() }
      // Exceptions may precede a read observation (e.g. ENOENT). Retry failed checks.
      if (entry.messages.some(m => m.level === 'error')) delete cache[name]
      else cache[name] = entry
      changed = true
    }
    diagnostics.push(...entry.messages)
  }
  if (!noCache && (changed || hashes.dirty)) {
    cache.hashes = hashes.saved
    mkdirSync(dirname(cachePath), {recursive:true})
    const temp = cachePath+'.'+process.pid+'.tmp'
    writeFileSync(temp, JSON.stringify(cache))
    renameSync(temp,cachePath)
  }
  return diagnostics
}

if (import.meta.main) {
  const args = process.argv.slice(2).filter(a => a !== '--no-cache')
  const check = args[0] ?? 'all'
  if (args.length > 1 || check !== 'all' && !Object.hasOwn(checks,check)) {
    console.error('gov [all|conventions|skills|guidance|tokens|storyboards] [--no-cache]')
    process.exitCode = 2
  } else {
    const messages = await govern(check === 'all' ? Object.keys(checks) as Check[] : [check as Check],process.argv.includes('--no-cache'))
    for (const {level,text} of messages) console[level](text)
    if (messages.some(m => m.level === 'error')) process.exitCode = 1
  }
}
