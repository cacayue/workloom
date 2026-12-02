import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const TOOLS: Record<string, string> = { crap: 'crapper', dry: 'dryer', mutate: 'mutator' }
const INSTALL_CMD =
  'python3 -m venv .local/ub-tools/.venv && .local/ub-tools/.venv/bin/pip install git+https://github.com/unclebob/crapper.git git+https://github.com/unclebob/dryer.git git+https://github.com/unclebob/mutator.git'

function findTool(toolName: string, cwd: string) {
  const roots = [cwd]
  try {
    const commonDir = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd, encoding: 'utf8' }).trim()
    const mainRoot = resolve(cwd, commonDir, '..')
    if (mainRoot !== cwd) roots.push(mainRoot)
  } catch {
    // 非 Git 仓库时仅检查当前目录
  }
  for (const root of roots) {
    const candidate = join(root, '.local', 'ub-tools', '.venv', 'bin', toolName)
    if (existsSync(candidate)) return candidate
  }
  return null
}

function hasFlag(args: string[], ...flags: string[]) {
  return args.some((arg) => flags.some(flag => arg === flag || arg.startsWith(`${flag}=`)))
}

function hasExistingLcov(cwd: string) {
  return existsSync(join(cwd, 'coverage', 'lcov.info')) || existsSync(join(cwd, 'target', 'coverage', 'lcov.info'))
}

function createSymlinkWorkspace(cwd: string) {
  const tempRoot = mkdtempSync(join(tmpdir(), 'workloom-metrics-'))
  for (const name of readdirSync(cwd)) {
    if (name === '.metrics' || name === 'target') continue
    symlinkSync(resolve(cwd, name), join(tempRoot, name))
  }
  return tempRoot
}

function copyWorkspaceArea(srcRoot: string, destRoot: string) {
  mkdirSync(destRoot, { recursive: true })
  for (const entry of readdirSync(srcRoot, { withFileTypes: true })) {
    const srcPath = join(srcRoot, entry.name)
    const destPath = join(destRoot, entry.name)
    if (entry.name === 'node_modules' || entry.name === 'dist') {
      symlinkSync(srcPath, destPath)
    } else if (entry.isDirectory()) {
      copyWorkspaceArea(srcPath, destPath)
    } else {
      cpSync(srcPath, destPath)
    }
  }
}

function createMutateWorkspace(cwd: string) {
  const tempRoot = mkdtempSync(join(tmpdir(), 'workloom-mutate-'))
  const skip = new Set(['.metrics', 'target', '.worktrees', '.local', 'Reference', 'SourceProject', 'artifacts'])
  for (const entry of readdirSync(cwd, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue
    const srcPath = resolve(cwd, entry.name)
    const destPath = join(tempRoot, entry.name)
    if (entry.name === 'apps' || entry.name === 'packages') {
      copyWorkspaceArea(srcPath, destPath)
    } else if (entry.isDirectory()) {
      symlinkSync(srcPath, destPath)
    } else {
      cpSync(srcPath, destPath)
    }
  }
  return tempRoot
}

function buildToolArgs(mode: string, rawArgs: string[], tempRoot: string, cwd: string) {
  const args = [...rawArgs]
  if (args[0] === '--') args.shift()

  if (mode === 'crap') {
    const finalArgs = ['--root', tempRoot]
    if (!hasFlag(args, '--threshold')) finalArgs.push('--threshold', '10')
    if (!hasFlag(args, '--no-coverage', '--use-existing-coverage', '--coverage-command')) {
      finalArgs.push(hasExistingLcov(cwd) ? '--use-existing-coverage' : '--no-coverage')
    }
    return [...finalArgs, ...args]
  }

  if (mode === 'dry') {
    const finalArgs = ['--root', tempRoot]
    if (!hasFlag(args, '--threshold')) finalArgs.push('--threshold', '0.8')
    return [...finalArgs, ...args]
  }

  const sepIdx = args.indexOf('--')
  const mutatorArgs = sepIdx === -1 ? args : args.slice(0, sepIdx)
  const testCmd = sepIdx === -1 ? '' : args.slice(sepIdx + 1).join(' ').trim()
  const finalArgs = ['--root', tempRoot]
  if (!hasFlag(mutatorArgs, '--no-coverage', '--use-existing-coverage', '--reuse-coverage', '--coverage-command')) {
    finalArgs.push(hasExistingLcov(cwd) ? '--use-existing-coverage' : '--no-coverage')
  }
  if (testCmd && !hasFlag(mutatorArgs, '--test-command')) {
    finalArgs.push('--test-command', testCmd)
  }
  return [...finalArgs, ...mutatorArgs]
}

const [mode = '', ...restArgs] = process.argv.slice(2)
const toolName = TOOLS[mode]
if (!toolName) {
  console.error('用法: node scripts/check-refactor-metrics.mts <crap|dry|mutate> [参数...]')
  process.exit(2)
}

const cwd = process.cwd()
const toolBin = findTool(toolName, cwd)
if (!toolBin) {
  console.error(`BLOCKED: 未找到 ${toolName}（已检查 .local/ub-tools/.venv/bin）。安装命令：`)
  console.error(INSTALL_CMD)
  process.exit(1)
}

const tempRoot = mode === 'mutate' ? createMutateWorkspace(cwd) : createSymlinkWorkspace(cwd)
const cleanup = () => rmSync(tempRoot, { recursive: true, force: true })
process.on('SIGINT', () => {
  cleanup()
  process.exit(130)
})
process.on('SIGTERM', () => {
  cleanup()
  process.exit(143)
})

try {
  const finalArgs = buildToolArgs(mode, restArgs, tempRoot, cwd)
  const result = spawnSync(toolBin, finalArgs, {
    cwd: mode === 'mutate' ? tempRoot : cwd,
    stdio: 'inherit',
  })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
} finally {
  cleanup()
}
