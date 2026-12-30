import { setTimeout as sleep } from 'node:timers/promises'
import { existsSync } from 'node:fs'
import { delimiter, dirname, join, relative, matchesGlob } from 'node:path'

/** Expand option names while preserving the types inferred by node:util.parseArgs. */
export function cliOptions<const S extends readonly string[], const B extends readonly string[]>(strings:S, flags:B) {
  return Object.fromEntries([
    ...strings.map(name => [name,{type:'string'}]),
    ...flags.map(name => [name,{type:'boolean'}]),
  ]) as Record<S[number],{type:'string'}> & Record<B[number],{type:'boolean'}>
}

export function pnpmCommand(args: string[]): [string, string[]] {
  if (process.platform !== 'win32') return ['pnpm', args]
  const cli = process.env.npm_execpath
  if (cli && /\.[cm]?js$/i.test(cli)) return [process.execPath, [cli, ...args]]
  if (cli && /\.exe$/i.test(cli)) return [cli, args]
  // Invoke the program behind npm/Corepack's .cmd shim without shell-parsing Git paths.
  const dirs = cli ? [dirname(cli)] : (process.env.PATH ?? '').split(delimiter)
  for (const dir of dirs) {
    const exe = join(dir, 'pnpm.exe')
    if (existsSync(exe)) return [exe, args]
    if (!existsSync(join(dir, 'pnpm.cmd'))) continue
    for (const entry of ['pnpm/bin/pnpm.cjs', 'corepack/dist/pnpm.js']) {
      const file = join(dir, 'node_modules', entry)
      if (existsSync(file)) return [process.execPath, [file, ...args]]
    }
  }
  return ['pnpm.exe', args]
}

import { execFileSync, spawnSync } from 'node:child_process'
import { read, volatileInputs } from './inputs.mts'
export { readJson } from './inputs.mts'
export function fail(message: string, code = 1): never {
  throw Object.assign(new Error(message), { exitCode: code })
}
export const gitAt = (cwd:string, ...args:string[]) =>
  execFileSync('git', ['-C',cwd,...args], {encoding:'utf8',maxBuffer:32*1024*1024})
export const git = (...args: string[]) => gitAt(process.cwd(),...args).trimEnd()
export async function writeLocalGitConfig(cwd: string, key: string, value: string) {
  for (const delay of [20, 50, 100, 200, 0]) {
    const result = spawnSync('git', ['-C', cwd, 'config', '--local', key, value], {
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: 'C' },
    })
    if (result.error) throw result.error
    if (result.status === 0) return
    const detail = result.stderr.trim()
    if (!delay || !/^error: could not lock config file .*: File exists$/m.test(detail))
      fail(detail || 'git config 失败：' + key)
    await sleep(delay)
  }
}

export interface WorktreeRecord {
  readonly worktree: string
  readonly head?: string
  readonly branchRef?: string
  readonly branch?: string
  readonly bare: boolean
  readonly detached: boolean
  readonly locked: boolean
  readonly lockedReason?: string
  readonly prunable: boolean
  readonly prunableReason?: string
}

export function parseWorktreeRecords(raw: string): WorktreeRecord[] {
  const records: WorktreeRecord[] = []
  for (const stanza of raw.split('\0\0').filter(Boolean)) {
    const fields = new Map<string, string>()
    for (const line of stanza.split('\0').filter(Boolean)) {
      const space = line.indexOf(' ')
      if (space < 0) fields.set(line, '')
      else fields.set(line.slice(0, space), line.slice(space + 1))
    }
    const worktree = fields.get('worktree')
    if (!worktree) continue
    const head = fields.get('HEAD'), branchRef = fields.get('branch')
    records.push({
      worktree, ...(head && !/^0+$/.test(head) && { head }),
      ...(branchRef && { branchRef }),
      ...(branchRef?.startsWith('refs/heads/') && { branch: branchRef.slice('refs/heads/'.length) }),
      bare: fields.has('bare'), detached: fields.has('detached'),
      locked: fields.has('locked'), ...(fields.get('locked') && { lockedReason: fields.get('locked')! }),
      prunable: fields.has('prunable'), ...(fields.get('prunable') && { prunableReason: fields.get('prunable')! }),
    })
  }
  return records
}

export function worktrees(cwd = process.cwd()): WorktreeRecord[] {
  return parseWorktreeRecords(gitAt(cwd, 'worktree', 'list', '--porcelain', '-z'))
}

// The repository uses scalar catalog entries and directory globs. Other YAML
// syntax is delegated to pnpm, which remains authoritative for its configuration.
export function workspaceConfig(dirs: string[]) {
  const lines = read('pnpm-workspace.yaml').split(/\r?\n/).filter(l => l.trim() && !l.trimStart().startsWith('#'))
  const block = (key: string) => {
    const first = lines.indexOf(key + ':')
    if (first < 0 || lines.lastIndexOf(key + ':') !== first) return
    const end = lines.findIndex((l,i) => i > first && /^\S/.test(l))
    return lines.slice(first + 1, end < 0 ? lines.length : end)
  }
  const patterns = block('packages')?.map(l => /^  - ['"]?([\w*/.-]+)['"]?$/.exec(l)?.[1])
  const names = block('catalog')?.map(l => /^  ['"]?([@\w/.-]+)['"]?: [\w.^~+-]+$/.exec(l)?.[1])
  if (patterns?.every(p => p !== undefined) && names?.every(n => n !== undefined)) {
    return {members:new Set(dirs.filter(dir => patterns.some(p => matchesGlob(dir,p)))), catalog:new Set(names)}
  }
  volatileInputs()
  const config = (args:string[]) => JSON.parse(execFileSync(...pnpmCommand(args),{encoding:'utf8'}))
  return {members:new Set<string>(config(['list','-r','--depth','-1','--json']).map((p:{path:string}) => relative(process.cwd(),p.path))),
    catalog:new Set(Object.keys(config(['config','get','catalog','--json'])))}
}
