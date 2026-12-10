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

import { execFileSync } from 'node:child_process'
import { read, volatileInputs } from './inputs.mts'
export { readJson } from './inputs.mts'
export function fail(message: string, code = 1): never {
  throw Object.assign(new Error(message), { exitCode: code })
}
export const gitAt = (cwd:string, ...args:string[]) =>
  execFileSync('git', ['-C',cwd,...args], {encoding:'utf8',maxBuffer:32*1024*1024})
export const git = (...args: string[]) => gitAt(process.cwd(),...args).trimEnd()
export const gh = (...args: string[]) => execFileSync('gh', args, { encoding: 'utf8' }).trimEnd()
export const ghJson = (...args: string[]) => JSON.parse(gh(...args))
export function worktrees(cwd = process.cwd()) {
  return gitAt(cwd,'worktree', 'list', '--porcelain', '-z')
    .split('\0\0')
    .filter(Boolean)
    .map(record =>
      Object.fromEntries(
        record.split('\0').map(line => {
          const i = line.indexOf(' ')
          return i < 0 ? [line, ''] : [line.slice(0, i), line.slice(i + 1).replace(/^refs\/heads\//, '')]
        }),
      ),
    )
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
