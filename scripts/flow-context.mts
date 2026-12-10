import { execFileSync } from 'node:child_process'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { basename, posix, resolve, sep } from 'node:path'

import { hasVitestTest } from './test-policy.mts'

const RISKY_FILE_RE =
  /^(packages\/|\.agents\/|docs\/handbook\/|apps\/server\/drizzle\/|scripts\/|\.githooks\/|\.github\/|apps\/[^/]+\/tsconfig[^/]*\.json$|(?:pnpm-lock.yaml|pnpm-workspace.yaml|knip.jsonc|tsconfig\.(?:base|scripts)\.json|\.oxlintrc.json|vitest.config.mts)$)|(?:^|\/)package\.json$/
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
export const MILESTONE_BRANCH_RE = /^milestone\/(m\d+(?:\.\d+)?)$/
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
  return file === 'PROGRESS.md' || file === 'ROADMAP.md' || file === 'docs/roadmap-state.json' || (file.startsWith('docs/plans/') && !planScript.test(file))
}

function findForbiddenSliceFiles(files: string[]) {
  const hasRoadmapSource = files.includes('docs/roadmap.json')
  const hasPlanSchemaChange =
    files.includes('docs/dev-plan/README.md') ||
    files.some(f => f.startsWith('docs/plans/_templates/'))
  return files.filter(
f =>
      f === 'PROGRESS.md' ||
      (f === 'docs/plans/README.md' && !hasPlanSchemaChange) ||
      (f === 'ROADMAP.md' && !hasRoadmapSource),
  )
}

function resolveTrack(role: string, requiresSlicePr: boolean) {
  if (role === 'protected') return 'BLOCKED_PROTECTED'
  if (role === 'slice') return 'PR_WKT_SLICE'
  return requiresSlicePr ? 'PR_REQUIRED' : 'DIRECT_FIX'
}

function isMilestoneCloseout(role: string, files: string[]) {
  return role === 'milestone' && files.length > 0 && files.every(isCloseoutFile)
}

function buildTrackDecision(role: string, track: string, closeoutOnly: boolean, detailFiles: string[]) {
  const commitAllowed = track !== 'BLOCKED_PROTECTED' && track !== 'PR_REQUIRED'
  return {
    role,
    track,
    commitAllowed,
    closeoutOnly,
    reasons: commitAllowed ? [] : [track, ...detailFiles.slice(0, 10)],
    actionCmd: commitAllowed ? null : startCmd,
  }
}

export function evaluateCommitGuard(
  branch: string | null,
  files: string[],
  directPackages: readonly unknown[],
  { isWorktree = true, allowRootSlice = false } = {},
) {
  const { role, valid } = classifyBranch(branch)
  const reason =
    role === 'slice' && !isWorktree && !allowRootSlice
      ? 'ROOT_SLICE_FORBIDDEN'
      : !valid
        ? role === 'slice'
          ? 'INVALID_SLICE_BRANCH'
          : 'DETACHED_HEAD'
        : null
  if (reason)
    return {
      role,
      track: reason,
      commitAllowed: false,
      closeoutOnly: false,
      reasons: [reason],
      actionCmd: startCmd,
    }
  const closeoutOnly = isMilestoneCloseout(role, files)
  const risky = files.filter((f) => RISKY_FILE_RE.test(f) || planScript.test(f))
  const track = resolveTrack(role, risky.length > 0 || directPackages.length > 1)
  const forbidden = role === 'slice' ? findForbiddenSliceFiles(files) : []
  if (forbidden.length > 0) {
    return {
      role,
      track,
      commitAllowed: false,
      closeoutOnly,
      reasons: ['切片禁止暂存', ...forbidden],
      actionCmd: 'git restore --staged ' + forbidden.join(' '),
    }
  }
  return buildTrackDecision(role, track, closeoutOnly, risky.length > 0 ? risky : files)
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
      const pkg = JSON.parse(readFileSync(resolve(root, file), 'utf8'))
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
  return cascade.filter(({dir}) => hasVitestTest(JSON.parse(readFileSync(resolve(root, dir, 'package.json'), 'utf8'))))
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
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
      cwd,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    })
  const [root, dir, common] = git(
    'rev-parse',
    '--path-format=absolute',
    '--show-toplevel',
    '--git-dir',
    '--git-common-dir',
  )
    .trimEnd()
    .split('\n') as [string, string, string]
  cwd = root
  const branch = git('branch', '--show-current').trimEnd() || null
  let target = base
  if (!stagedOnly && !target && classifyBranch(branch).role === 'slice') {
    target = git('worktree', 'list', '--porcelain').split('\n\n')[0]?.match(/^branch refs\/heads\/(milestone\/[^\n]+)$/m)?.[1]
    if (!target) throw Error('无法确定切片目标里程碑，请指定 --base')
  }
  const baseline = !stagedOnly && target ? git('merge-base', '--', target, 'HEAD').trim() : null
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
    issue: classifyBranch(branch).issue ?? null,
    branchValid: classifyBranch(branch).valid,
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
    'scope: ' + (ctx.directPackages.map(p => p.name).join(',') || 'none'),
    'flags: ' + (ctx.flags.join(',') || 'none'),
    'verify: ' + ctx.verifyCmd,
    'commit: ' + (ctx.commitAllowed ? 'allowed' : 'blocked'),
  ]
  if (ctx.actionCmd) lines.push('action: ' + ctx.actionCmd)
  return lines.join('\n')
}

function runCli(mode?: string, arg?: string) {
  if (mode === '--guard-push') {
    const { pushAllowed, blocked } = evaluatePushGuard(readFileSync(0, 'utf8'), {
      ...collectFlowContext({ stagedOnly: true }),
      allowRootSlice: process.env.WORKLOOM_ALLOW_ROOT_SLICE === '1',
    })
    if (!pushAllowed) {
      console.error(
        '禁止推送：' +
          blocked.join('、') +
          '，请走 PR 合入。\npnpm guidance retrieve branch-and-fast-verify',
      )
      process.exitCode = 1
    }
    return
  }
  if (mode === '--guard-msg') {
    const { issue } = collectFlowContext({ stagedOnly: true })
    if (!validateCommitMessage(readFileSync(arg!, 'utf8'), issue)) {
      console.error(
        `示例：fix(server): 修正启动失败 (#${issue ?? 64})\npnpm guidance retrieve branch-and-fast-verify`,
      )
      process.exitCode = 1
    }
    return
  }
  const ctx = collectFlowContext({ stagedOnly: mode === '--guard-commit' })
  if (mode === '--guard-commit') {
    if (!ctx.commitAllowed) {
      const mergeHint = ctx.reasons.includes('切片禁止暂存')
        ? '\n提示：若正在同步最新里程碑基线，请优先使用 git rebase origin/milestone/<id> && git push --force-with-lease，避免 merge 带入 PROGRESS.md。'
        : ''
      console.error(
        ...ctx.reasons,
        '\n' + ctx.actionCmd + mergeHint + '\npnpm guidance retrieve branch-and-fast-verify',
      )
      process.exitCode = 1
    }
    return
  }
  console.log(mode === '--json' ? JSON.stringify(ctx) : formatFlowSummary(ctx))
}

if (import.meta.filename === resolve(process.argv[1] ?? '')) {
  try {
    runCli(process.argv[2], process.argv[3])
  } catch (error) {
    console.error((error as Error).message)
    process.exitCode = 2
  }
}
