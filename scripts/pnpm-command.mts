import { existsSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'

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
