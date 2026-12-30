import { readStdin } from './lib/inputs.mts'
import { createSignalAbortController } from './lib/process.mts'
import { parseArgs } from 'node:util'
import { cliOptions, gitAt, readJson } from './lib/repo.mts'
import { MILESTONE_BRANCH_RE, resolveDeliveryTarget } from './lib/delivery-target.mts'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { basename, posix, resolve, sep } from 'node:path'

import { hasVitestTest } from './test-policy.mts'

const RISKY_FILE_RE =
  /^(packages\/|\.agents\/skills\/|docs\/handbook\/|apps\/server\/drizzle\/|scripts\/|\.githooks\/|\.github\/|apps\/[^/]+\/tsconfig[^/]*\.json$|(?:pnpm-lock.yaml|pnpm-workspace.yaml|knip.jsonc|tsconfig\.(?:base|scripts)\.json|\.oxlintrc.json|vitest.config.mts)$)|(?:^|\/)package\.json$/
const TOPOLOGY_FILE_RE =
  /(?:^|\/)package\.json$|\/src\/index\.ts$|^(?:knip\.jsonc|pnpm-workspace\.yaml|scripts\/[^/]+\.mts)$/
const FULL_TYPECHECK_FILES = new Set([
  'tsconfig.base.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  '.oxlintrc.json',
])

export const SLICE_TYPES = ['feat', 'fix', 'docs', 'refactor', 'chore', 'test']
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export { MILESTONE_BRANCH_RE } from './lib/delivery-target.mts'
export const SLICE_BRANCH_RE = new RegExp(
  '^(' + SLICE_TYPES.join('|') + ')/issue-([1-9][0-9]*)-(' + SLUG_RE.source.slice(1, -1) + ')$',
)
const startCmd = 'pnpm delivery start --issue <N> --slug <slug>'
export function classifyBranch(branch: string | null) {
  if (!branch) return { role: 'detached', valid: false }
  if (['main', 'dev'].includes(branch)) return { role: 'protected', valid: true }
  const milestone = branch.match(MILESTONE_BRANCH_RE)
  if (milestone) return { role: 'milestone', milestoneCode: milestone[1], valid: true }
  const m = branch.match(SLICE_BRANCH_RE)
  if (m && m[3]!.length >= 2 && m[3]!.length <= 48)
    return { role: 'slice', valid: true, type: m[1], issue: Number(m[2]), slug: m[3] }
  return { role: 'slice', valid: false, reason: 'INVALID_SLICE_BRANCH' }
}

const planScript = /^docs\/plans\/.*\.(?:mts|ts|m?js)$/

function isCloseoutFile(file: string) {
  return file === 'ROADMAP.md' || file.startsWith('docs/milestones/') || file.startsWith('docs/work/') ||
    (file.startsWith('docs/plans/') && !planScript.test(file))
}

function findForbiddenSliceFiles(files: string[]) {
  const hasRoadmapSource = files.some(f => f.startsWith('docs/milestones/') || f.startsWith('scripts/pm/'))
  return files.filter(f => f === 'ROADMAP.md' && !hasRoadmapSource)
}

export function evaluateCommitGuard(
  branch: string | null,
  files: string[],
  directPackages: readonly unknown[],
  { isWorktree = true, allowRootSlice = false } = {},
) {
  const { role, valid } = classifyBranch(branch)
  const risk = files.filter(file => RISKY_FILE_RE.test(file) || planScript.test(file))
  const closeoutOnly = role === 'milestone' && files.length > 0 && files.every(isCloseoutFile)
  let track: string = role === 'protected' ? 'BLOCKED_PROTECTED' :
    role === 'slice' ? 'PR_WKT_SLICE' : risk.length || directPackages.length > 1 ? 'PR_REQUIRED' : 'DIRECT_FIX'
  let reasons: string[] = []
  let actionCmd: string | null = startCmd
  if (role === 'slice' && !isWorktree && !allowRootSlice) track = 'ROOT_SLICE_FORBIDDEN'
  else if (!valid) track = role === 'slice' ? 'INVALID_SLICE_BRANCH' : 'DETACHED_HEAD'
  if (!valid || track === 'ROOT_SLICE_FORBIDDEN') reasons = [track]
  else if (track === 'BLOCKED_PROTECTED' || track === 'PR_REQUIRED') {
    reasons = [track, ...(risk.length ? risk : files).slice(0,10)]
  } else {
    const forbidden = role === 'slice' ? findForbiddenSliceFiles(files) : []
    if (forbidden.length) reasons = ['切片禁止暂存', ...forbidden]
    actionCmd = forbidden.length ? 'git restore --staged ' + forbidden.join(' ') : null
  }
  return {role, track, commitAllowed: !reasons.length, closeoutOnly, reasons, actionCmd}
}

function parseGitRecords(records: string[], nameStatus: boolean) {
  const paths = new Set<string>()
  const removed = new Set<string>()
  let topologyChanged = false
  for (let i = 0; i < records.length - 1; i++) {
    const status = nameStatus ? records[i]! : records[i]!.slice(0, 2)
    const changed = [nameStatus ? records[++i]! : records[i]!.slice(3)]
    if (/[RC]/.test(status)) changed.push(records[++i]!)
    if (status.includes('D')) removed.add(changed[0]!)
    if (status.includes('R')) removed.add(changed[nameStatus ? 0 : 1]!)
    for (const path of changed) {
      paths.add(path)
      if (/[ADRC?]/.test(status) && /^(apps|packages|scripts)\//.test(path)) topologyChanged = true
    }
  }
  const files = [...paths].sort()
  return { files, removed:[...removed], topologyChanged: topologyChanged || files.some(f => TOPOLOGY_FILE_RE.test(f)) }
}

function loadWorkspacePackages(root: string) {
  return globSync('{apps,packages}/*/package.json', { cwd: root })
    .sort()
    .map(file => {
      const pkg = readJson(resolve(root,file))
      const allDeps: Record<string, string> = {
        ...pkg.dependencies,
        ...pkg.devDependencies,
        ...pkg.peerDependencies,
        ...pkg.optionalDependencies,
      }
      const deps = Object.entries(allDeps)
        .filter(([, ver]) => ver.startsWith('workspace:'))
        .map(([name]) => name)
      return { dir: posix.dirname(file.split(sep).join('/')), name: pkg.name as string, deps }
    })
}

type Packages = ReturnType<typeof loadWorkspacePackages>

export function resolveCascadePackages(packages: Packages, directPackages: Packages, fullTypecheck: boolean) {
  const cascadePackages: Packages = []
  const pending = new Set(packages)
  while (pending.size > 0) {
    const next = [...pending].find(p => ![...pending].some(q => p.deps.includes(q.name)))
    if (!next) throw new Error('Workspace dependency cycle')
    pending.delete(next)
    const affected =
      fullTypecheck ||
      directPackages.includes(next) ||
      cascadePackages.some(q => next.deps.includes(q.name))
    if (affected) cascadePackages.push(next)
  }
  return cascadePackages
}

function collectTestTargets(root: string, cascade: Packages, changed: string[], existing: string[], removed: Set<string>) {
  return cascade.filter(({dir}) => hasVitestTest(readJson(resolve(root,dir,'package.json'))))
    .flatMap(({dir, name, deps}) => {
      const local = changed.filter(f => f.startsWith(dir + '/'))
      const whole = deps.some(dep => cascade.some(p => p.name === dep))
        || local.some(f => removed.has(f) || !existing.includes(f) || f.startsWith('apps/server/drizzle/') || /\/vitest\.config\.|\/package\.json$/.test(f))
      const files = local.filter(f => existing.includes(f) && f.startsWith(dir + '/src/') && /\.[cm]?tsx?$/.test(f))
        .map(f => f.slice(dir.length + 1))
      return whole || files.length ? [{dir, name, files, whole}] : []
    })
}

function buildFlowFlags(fullTypecheck: boolean, topologyChanged: boolean) {
  const flags = []
  if (fullTypecheck) flags.push('full-typecheck')
  if (topologyChanged) flags.push('topology')
  return flags
}

export function collectFlowContext({ cwd = process.cwd(), stagedOnly = false, base }: { cwd?: string; stagedOnly?: boolean; base?: string | undefined } = {}) {
  const git = (...args:string[]) => gitAt(cwd,'-c','core.quotePath=false',...args)
  const [root, dir, common] = git('rev-parse','--path-format=absolute','--show-toplevel','--git-dir','--git-common-dir')
    .trimEnd().split('\n') as [string, string, string]
  cwd = root
  const branch = git('branch', '--show-current').trimEnd() || null
  const branchInfo = classifyBranch(branch)
  const delivery = !stagedOnly && branchInfo.role === 'slice'
    ? resolveDeliveryTarget(cwd, branch, base)
    : undefined
  const target = delivery?.target ?? base
  const ref = delivery?.ref ?? target
  const baseline = !stagedOnly && ref ? git('merge-base', '--', ref, 'HEAD').trim() : null
  const local = stagedOnly
    ? parseGitRecords(git('diff', '--cached', '--name-status', '-z').split('\0'), true)
    : parseGitRecords(git('status', '--porcelain=v1', '-z', '-uall').split('\0'), false)
  const committed = baseline
    ? parseGitRecords(git('diff', '--name-status', '-z', baseline, 'HEAD', '--').split('\0'), true)
    : { files: [], removed: [], topologyChanged: false }
  const files = [...new Set([...local.files, ...committed.files])].sort()
  const topologyChanged = local.topologyChanged || committed.topologyChanged
  const packages = loadWorkspacePackages(root)
  const directPackages = packages.filter(p => files.some(f => f.startsWith(p.dir + '/')))
  const fullTypecheck = files.some(f => FULL_TYPECHECK_FILES.has(f))
  const cascadePackages = resolveCascadePackages(packages, directPackages, fullTypecheck)
  const removed = new Set([...local.removed,...committed.removed])
  const existingFiles = files.filter(f => existsSync(resolve(root, f)))
  return {
    schemaVersion: 1, baseline, target,
    branch,
    isWorktree: dir !== common,
    worktreeName: basename(root),
    issue: branchInfo.issue ?? null,
    branchValid: branchInfo.valid,
    ...evaluateCommitGuard(branch, files, directPackages, {
      isWorktree: dir !== common,
      allowRootSlice: process.env.WORKLOOM_ALLOW_ROOT_SLICE === '1',
    }),
    verifyCmd: 'pnpm run check:fast',
    prePrCmd: 'pnpm run check && pnpm test',
    directPackages,
    cascadePackages,
    fullTypecheck,
    topologyChanged,
    flags: buildFlowFlags(fullTypecheck, topologyChanged),
    files,
    existingFiles,
    deletedFiles: files.filter(f => removed.has(f) || !existingFiles.includes(f)),
    lintFiles: existingFiles.filter(f => /^(?:(?:apps|packages|scripts)\/.*|vitest\.config)\.[cm]?[jt]sx?$/.test(f) || planScript.test(f)),
    testTargets: collectTestTargets(root, cascadePackages, files, existingFiles, removed),
  }
}

export function validateCommitMessage(text: string, issue?: number | null) {
  const subject =
    text
      .split(/^# -+ >8 -+.*$/m)[0]!
      .split(/\r?\n/)
      .find((line) => line.trim() && !line.startsWith('#')) ?? ''
  if (/^(Merge |Revert "|fixup! |squash! |amend! )/.test(subject)) return true
  if (/\(#[\d, #]+\)\s+\(#\d+\)$/.test(subject)) return false
  if (issue && !subject.endsWith(` (#${issue})`)) return false
  return /^(feat|fix|chore|docs|refactor|test|ci|build|perf|style)(\([a-z0-9._,/ -]+\))?!?: .+ \((#\d+(, #\d+)*|M\d+(?:\.\d+)?|#\d+ \| M\d+(?:\.\d+)?)\)(?: \(#\d+\))?$/.test(
    subject,
  )
}

export function evaluatePushGuard(stdinText: string, context: { branch?: string | null; isWorktree?: boolean; allowRootSlice?: boolean } = {}) {
  const rows = stdinText
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => line.trim().split(/\s+/))
  const blocked = new Set<string>()
  let hasNonDelete = false
  for (const [, localSha, remoteRef] of rows) {
    if (remoteRef === 'refs/heads/dev' || remoteRef === 'refs/heads/main') blocked.add(remoteRef)
    if (/^0+$/.test(localSha ?? '') && remoteRef?.startsWith('refs/heads/milestone/')) blocked.add(remoteRef)
    if (localSha && !/^0+$/.test(localSha)) {
      hasNonDelete = true
      if (remoteRef?.startsWith('refs/heads/')) {
        const targetInfo = classifyBranch(remoteRef.slice('refs/heads/'.length))
        if (!targetInfo.valid) blocked.add(targetInfo.reason ?? 'INVALID_SLICE_BRANCH')
      }
    }
  }
  if (context.branch !== undefined && hasNonDelete) {
    const guard = evaluateCommitGuard(context.branch, [], [], context)
    if (!guard.commitAllowed && guard.role !== 'protected') {
      for (const reason of guard.reasons) blocked.add(reason)
    }
  }
  return { pushAllowed: blocked.size === 0, blocked: [...blocked] }
}

function formatFlowSummary(ctx: ReturnType<typeof collectFlowContext>) {
  const lines = [
    'branch: ' + (ctx.branch ?? 'detached HEAD'),
    'worktree: ' + (ctx.isWorktree ? 'yes' : 'no'),
    'branch_valid: ' + (ctx.branchValid ? 'ok' : 'invalid'),
    'issue: ' + (ctx.issue ? '#' + ctx.issue : 'none'),
    'track: ' + ctx.track,
    'target: ' + (ctx.target ?? 'none'),
    'scope: ' + (ctx.directPackages.map(p => p.name).join(',') || 'none'),
    'flags: ' + (ctx.flags.join(',') || 'none'),
    'verify: ' + ctx.verifyCmd,
    'commit: ' + (ctx.commitAllowed ? 'allowed' : 'blocked'),
  ]
  if (ctx.actionCmd) lines.push('action: ' + ctx.actionCmd)
  return lines.join('\n')
}

async function runCli(args: string[], signal: AbortSignal) {
  if (!args.some(arg => arg.startsWith('--guard-')) && args.some(arg => arg === '--base' || arg.startsWith('--base='))) {
    const { values } = parseArgs({ args, options: cliOptions(['base'], ['json']) })
    const ctx = collectFlowContext({ base: values.base })
    console.log(values.json ? JSON.stringify(ctx) : formatFlowSummary(ctx))
    return
  }
  const [mode, arg, ...rest] = args
  if (mode === '-h' || mode === '--help') {
    console.error('用法：pnpm flow [--json] [--base <ref>]')
    return
  }
  const known = mode === undefined || ['--json', '--guard-push', '--guard-msg', '--guard-commit'].includes(mode)
  if (!known || rest.length || (mode !== '--guard-msg' && arg !== undefined) || (mode === '--guard-msg' && !arg)) {
    console.error('用法：pnpm flow [--json] [--base <ref>]')
    process.exitCode = 2
    return
  }
  const stagedOnly = ['--guard-push', '--guard-msg', '--guard-commit'].includes(mode ?? '')
  const ctx = collectFlowContext({ stagedOnly })
  function reject(...details: string[]) {
    console.error(...details.slice(0, -1), details.at(-1) + '\npnpm guidance retrieve branch-and-fast-verify')
    process.exitCode = 1
  }
  if (mode === '--guard-push') {
    if (process.stdin.isTTY) {
      console.error('用法：git pre-push 通过 stdin 传入引用更新列表')
      process.exitCode = 2
      return
    }
    const stdinText = await readStdin(signal)
    const result = evaluatePushGuard(stdinText, { ...ctx, allowRootSlice: process.env.WORKLOOM_ALLOW_ROOT_SLICE === '1' })
    if (!result.pushAllowed) reject('禁止推送：' + result.blocked.join('、') + '，请走 PR 合入。')
  } else if (mode === '--guard-msg') {
    if (!validateCommitMessage(readFileSync(arg!, 'utf8'), ctx.issue)) reject(`示例：fix(server): 修正启动失败 (#${ctx.issue ?? 64})`)
  } else if (mode === '--guard-commit') {
    if (ctx.commitAllowed) return
    const hint = ctx.reasons.includes('切片禁止暂存')
      ? '\n提示：若正在同步最新里程碑基线，请优先使用 git rebase origin/milestone/<id> && git push --force-with-lease，避免 merge 带入 ROADMAP.md。' : ''
    reject(...ctx.reasons, '\n' + ctx.actionCmd + hint)
  } else console.log(mode === '--json' ? JSON.stringify(ctx) : formatFlowSummary(ctx))
}

if (import.meta.filename === resolve(process.argv[1] ?? '')) {
  const controller = createSignalAbortController()
  try {
    await runCli(process.argv.slice(2), controller.signal)
  } catch (error) {
    console.error((error as Error).message)
    process.exitCode = controller.receivedSignal() ? controller.exitCode(2) : 2
  } finally {
    if (controller.receivedSignal() && !process.exitCode) {
      process.exitCode = controller.exitCode(2)
    }
    controller.dispose()
  }
}
