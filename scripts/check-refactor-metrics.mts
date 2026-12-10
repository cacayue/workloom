import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, statSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve, isAbsolute, sep } from 'node:path'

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

function populateSymlinkWorkspace(cwd: string, tempRoot: string) {
  for (const name of readdirSync(cwd)) {
    if (name === '.metrics' || name === 'target' || name === 'coverage') continue
    symlinkSync(resolve(cwd, name), join(tempRoot, name))
  }
}

function copyWorkspaceArea(srcRoot: string, destRoot: string) {
  mkdirSync(destRoot, { recursive: true })
  for (const entry of readdirSync(srcRoot, { withFileTypes: true })) {
    const srcPath = join(srcRoot, entry.name)
    const destPath = join(destRoot, entry.name)
    if (['dist','storybook-static'].includes(entry.name) || entry.isSymbolicLink()) continue
    if (entry.name === 'node_modules') {
      symlinkSync(srcPath, destPath)
    } else if (entry.isDirectory()) {
      copyWorkspaceArea(srcPath, destPath)
    } else {
      cpSync(srcPath, destPath)
    }
  }
}

function populateMutateWorkspace(cwd: string, tempRoot: string) {
  const skip = new Set(['.metrics', 'target', '.worktrees', '.local', 'Reference', 'SourceProject', 'artifacts'])
  for (const entry of readdirSync(cwd, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue
    const srcPath = resolve(cwd, entry.name)
    const destPath = join(tempRoot, entry.name)
    if (entry.name === 'apps' || entry.name === 'packages' || entry.name === 'scripts' || entry.name === 'docs') {
      copyWorkspaceArea(srcPath, destPath)
    } else if (entry.name === 'node_modules') {
      symlinkSync(srcPath, destPath)
    } else if (entry.isDirectory() || entry.isSymbolicLink() || entry.name === '.git') {
      continue
    } else {
      cpSync(srcPath, destPath)
    }
  }
}

function targetArgs(mode: string, raw: string[], cwd: string, tempRoot: string) {
  const args = [...raw]
  let targets = 0
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (['--threshold', '--test-command', '--coverage-command'].includes(arg)) { i++; continue }
    if (arg.startsWith('-')) continue
    const path = resolve(cwd, arg)
    if (!existsSync(path)) throw Error('指标目标不存在：'+arg)
    const rel = relative(cwd, path)
    if (rel === '..' || rel.startsWith('..'+sep) || isAbsolute(rel)) throw Error('指标目标必须位于当前仓库：'+arg)
    const physical = relative(realpathSync(cwd), realpathSync(path))
    if (physical === '..' || physical.startsWith('..'+sep) || isAbsolute(physical)) throw Error('指标目标必须位于当前仓库：'+arg)
    const target = resolve(tempRoot, rel)
    if (mode === 'mutate' && (!statSync(target, {throwIfNoEntry:false})?.isFile() ||
        realpathSync(target) !== target)) throw Error('变异目标必须是隔离副本中的普通文件：'+arg)
    args[i] = rel || '.'
    targets++
  }
  if (!targets && mode === 'mutate') throw Error('零变异目标；指定要检查的源文件')
  if (!targets) console.warn('未指定指标目标；使用工具的默认扫描范围')
  return args
}

const forbiddenRoot = (args:string[]) => args.some(arg => /^--r(?:o(?:o(?:t)?)?)?(?:=|$)/.test(arg))

export function buildToolArgs(mode: string, rawArgs: string[], tempRoot: string, cwd: string) {
  let args = [...rawArgs]
  if (args[0] === '--') args.shift()

  const separator = args.indexOf('--')
  const tail = separator < 0 ? [] : args.splice(separator)
  if (forbiddenRoot(args)) throw Error('--root 固定为临时隔离目录')
  args = targetArgs(mode, args, cwd, tempRoot)
  if (mode !== 'dry' && !hasExistingLcov(cwd) && !hasFlag(args, '--coverage-command')) {
    if (hasFlag(args, '--use-existing-coverage', '--reuse-coverage')) throw Error('请求复用的 LCOV 不存在')
    console.warn('未发现 LCOV；指标不含覆盖率证据')
  }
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

  const mutatorArgs = args
  const testCmd = tail.slice(1).join(' ').trim()
  const finalArgs = ['--root', tempRoot]
  if (!hasFlag(mutatorArgs, '--no-coverage', '--use-existing-coverage', '--reuse-coverage', '--coverage-command')) {
    finalArgs.push(hasExistingLcov(cwd) ? '--use-existing-coverage' : '--no-coverage')
  }
  if (testCmd && !hasFlag(mutatorArgs, '--test-command')) {
    finalArgs.push('--test-command', testCmd)
  }
  return [...finalArgs, ...mutatorArgs]
}

if (import.meta.main) {
  const [mode = '', ...restArgs] = process.argv.slice(2)
  const toolName = TOOLS[mode]
  if (!toolName) {
    console.error('用法: node scripts/check-refactor-metrics.mts <crap|dry|mutate> [参数...]')
    process.exit(2)
  }

  const cwd = process.cwd()
  const argv = restArgs[0] === '--' ? restArgs.slice(1) : restArgs
  const separator = argv.indexOf('--')
  const toolArgs = separator === -1 ? argv : argv.slice(0,separator)
  if (forbiddenRoot(toolArgs)) { console.error('--root 固定为临时隔离目录'); process.exit(2) }
  if (mode === 'mutate' && !toolArgs.length) {
    console.error('零变异目标；指定要检查的源文件')
    process.exit(2)
  }

  const toolBin = findTool(toolName, cwd)
  if (!toolBin) {
    console.error(`BLOCKED: 未找到 ${toolName}（已检查 .local/ub-tools/.venv/bin）。安装命令：`)
    console.error(INSTALL_CMD)
    process.exit(1)
  }

  const tempRoot = mkdtempSync(join(tmpdir(), mode === 'mutate' ? 'workloom-mutate-' : 'workloom-metrics-'))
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
    if (mode === 'mutate') populateMutateWorkspace(cwd, tempRoot)
    else populateSymlinkWorkspace(cwd, tempRoot)
    for (const file of ['coverage/lcov.info', 'target/coverage/lcov.info']) {
      if (existsSync(resolve(cwd,file))) cpSync(resolve(cwd,file),resolve(tempRoot,file))
    }
    const finalArgs = buildToolArgs(mode, restArgs, tempRoot, cwd)
    const result = spawnSync(toolBin, finalArgs, {
      cwd: tempRoot,
      stdio: 'inherit',
    })
    if (result.error) throw result.error
    process.exitCode = result.status ?? 1
  } finally {
    cleanup()
  }
}
