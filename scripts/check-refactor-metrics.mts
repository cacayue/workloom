import { createSignalAbortController, runProcess } from './lib/process.mts'
import { gitAt } from './lib/repo.mts'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, statSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve, isAbsolute, sep } from 'node:path'

const TOOLS: Record<string, string> = { crap: 'crapper', dry: 'dryer', mutate: 'mutator' }
const INSTALL_CMD =
  'python3 -m venv .local/ub-tools/.venv && .local/ub-tools/.venv/bin/pip install git+https://github.com/unclebob/crapper.git git+https://github.com/unclebob/dryer.git git+https://github.com/unclebob/mutator.git'

function findTool(toolName: string, cwd: string) {
  const roots = [cwd]
  try {
    const commonDir = gitAt(cwd,'rev-parse','--git-common-dir').trim()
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

const coverageFiles = ['coverage/lcov.info','target/coverage/lcov.info']

function populateSymlinkWorkspace(cwd: string, tempRoot: string) {
  for (const name of readdirSync(cwd)) {
    if (name === '.metrics' || name === 'target' || name === 'coverage') continue
    symlinkSync(resolve(cwd, name), join(tempRoot, name))
  }
}

function populateMutateWorkspace(cwd:string, tempRoot:string) {
  const areas = new Set(['apps','packages','scripts','docs'])
  const excluded = new Set(['.git','.metrics','target','.worktrees','.local','Reference','SourceProject','artifacts'])
  function copyDirectory(from:string, to:string, top:boolean) {
    mkdirSync(to,{recursive:true})
    for (const entry of readdirSync(from,{withFileTypes:true})) {
      const name = entry.name, source = join(from,name), target = join(to,name)
      if (top ? excluded.has(name) : ['dist','storybook-static'].includes(name)) continue
      if (top && areas.has(name)) copyDirectory(source,target,false)
      else if (name === 'node_modules' && (top || !entry.isSymbolicLink())) symlinkSync(source,target)
      else if (entry.isSymbolicLink()) continue
      else if (!entry.isDirectory()) cpSync(source,target)
      else if (!top) copyDirectory(source,target,false)
    }
  }
  copyDirectory(cwd,tempRoot,true)
  // Governance fixtures read the design contract, not generated Storybook assets.
  const design = 'ui-design/DESIGN.md', source = join(cwd,design)
  if (statSync(source,{throwIfNoEntry:false})?.isFile() && realpathSync(source) === join(realpathSync(cwd),design)) {
    mkdirSync(join(tempRoot,'ui-design'),{recursive:true})
    cpSync(source,join(tempRoot,design))
  }
}

function relativeTarget(root:string,path:string,original:string) {
  const rel = relative(root,path)
  if (rel === '..' || rel.startsWith('..'+sep) || isAbsolute(rel)) throw Error('指标目标必须位于当前仓库：'+original)
  return rel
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
    const rel = relativeTarget(cwd,path,arg)
    relativeTarget(realpathSync(cwd),realpathSync(path),arg)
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
  const options = ['--root',tempRoot]
  if (mode !== 'mutate' && !hasFlag(args,'--threshold')) options.push('--threshold',mode === 'dry' ? '0.8' : '10')
  if (mode !== 'dry') {
    const existing = coverageFiles.some(file => existsSync(resolve(cwd,file)))
    if (!existing && !hasFlag(args,'--coverage-command')) {
      if (hasFlag(args,'--use-existing-coverage','--reuse-coverage')) throw Error('请求复用的 LCOV 不存在')
      console.warn('未发现 LCOV；指标不含覆盖率证据')
    }
    const flags = ['--no-coverage','--use-existing-coverage','--coverage-command']
    if (mode === 'mutate') flags.push('--reuse-coverage')
    if (!hasFlag(args,...flags)) options.push(existing ? '--use-existing-coverage' : '--no-coverage')
  }
  const command = tail.slice(1).join(' ').trim()
  if (mode === 'mutate' && command && !hasFlag(args,'--test-command')) options.push('--test-command',command)
  return [...options,...args]
}

if (import.meta.main) {
  const controller = createSignalAbortController()
  const [mode = '', ...restArgs] = process.argv.slice(2)
  const toolName = TOOLS[mode]
  if (!toolName) {
    console.error('用法: node scripts/check-refactor-metrics.mts <crap|dry|mutate> [参数...]')
    controller.dispose()
    process.exit(2)
  }

  const cwd = process.cwd()
  const argv = restArgs[0] === '--' ? restArgs.slice(1) : restArgs
  const separator = argv.indexOf('--')
  const toolArgs = separator === -1 ? argv : argv.slice(0, separator)
  if (forbiddenRoot(toolArgs)) { console.error('--root 固定为临时隔离目录'); controller.dispose(); process.exit(2) }
  if (mode === 'mutate' && !toolArgs.length) {
    console.error('零变异目标；指定要检查的源文件')
    controller.dispose()
    process.exit(2)
  }

  const toolBin = findTool(toolName, cwd)
  if (!toolBin) {
    console.error(`BLOCKED: 未找到 ${toolName}（已检查 .local/ub-tools/.venv/bin）。安装命令：`)
    console.error(INSTALL_CMD)
    controller.dispose()
    process.exit(1)
  }

  const tempRoot = mkdtempSync(join(tmpdir(), mode === 'mutate' ? 'workloom-mutate-' : 'workloom-metrics-'))
  try {
    if (mode === 'mutate') populateMutateWorkspace(cwd, tempRoot)
    else populateSymlinkWorkspace(cwd, tempRoot)
    for (const file of coverageFiles) {
      if (existsSync(resolve(cwd, file))) cpSync(resolve(cwd, file), resolve(tempRoot, file))
    }
    const finalArgs = buildToolArgs(mode, restArgs, tempRoot, cwd)
    const result = await runProcess(toolBin, finalArgs, {
      cwd: tempRoot,
      stdin: 'ignore',
      stdout: 'inherit',
      stderr: 'inherit',
      signal: controller.signal,
    })
    if (result.outcome === 'cancelled') {
      process.exitCode = controller.exitCode(result.exitCode)
    } else if (result.error) {
      throw result.error
    } else {
      process.exitCode = result.exitCode
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = controller.receivedSignal() ? controller.exitCode(1) : 1
  } finally {
    rmSync(tempRoot, { recursive: true, force: true })
    if (controller.receivedSignal() && (!process.exitCode || process.exitCode === 0)) {
      process.exitCode = controller.exitCode(1)
    }
    controller.dispose()
  }
}
