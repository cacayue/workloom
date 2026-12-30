import { existsSync, lstatSync } from 'node:fs'
import { resolve } from 'node:path'
import { classifyBranch, SLUG_RE, SLICE_TYPES } from '../flow-context.mts'
import { branches, dirty } from './delivery-git.mts'
import { bindDeliveryTarget, deliveryBinding, isAncestor, MILESTONE_BRANCH_RE, originTargetRef, refCommit, resolveDeliveryTarget } from './delivery-target.mts'
import { runProcess } from './process.mts'
import { fail, git, pnpmCommand, worktrees } from './repo.mts'

export function inferSliceTypeFromIssue(labels: (string | { name: string })[]) {
  const types: Record<string, string> = { feature: 'feat', bug: 'fix', docs: 'docs', refactor: 'refactor', chore: 'chore' }
  const found = labels
    .map(l => /^(?:type:)(.+)$/.exec(typeof l === 'string' ? l : l.name)?.[1])
    .map(t => t && types[t])
    .filter(Boolean)
  if (found.length !== 1) fail('请显式指定 --type', 2)
  return found[0]!
}

export function resolveBranchPlan({ issue, slug, type, branches }: { issue?: string | number; slug?: string; type?: string | undefined; branches: string[] }) {
  if (
    !/^[1-9]\d*$/.test(String(issue)) ||
    !slug ||
    !SLUG_RE.test(slug) ||
    slug.length < 2 ||
    slug.length > 48 ||
    (type && !SLICE_TYPES.includes(type))
  )
    fail('检查 --issue、--slug、--type', 2)
  const matches = branches.filter(b => classifyBranch(b).issue === Number(issue))
  if (matches.length > 1) fail('CONFLICT_MULTIPLE_BRANCHES: ' + matches.join(', '))
  if (matches.length) return { action: 'reuse', branch: matches[0]! }
  if (!type) fail('请显式指定 --type', 2)
  return { action: 'create', branch: type + '/issue-' + issue + '-' + slug }
}

type StartOptions = { issue?: string; slug?: string; type?: string; base?: string; exec?: boolean; 'dry-run'?: boolean }

type StartQueries = {
  remote: (args: string[]) => Promise<string>
  labels: (issue: string) => Promise<{ name: string }[]>
}

export async function startSlice(v: StartOptions, trees: ReturnType<typeof worktrees>, completed: string[], signal: AbortSignal, queries: StartQueries) {
  const cwd = process.cwd()
  const root = trees[0]!.worktree
  if (dirty(root)) fail('DIRTY_MAIN: git status')
  const local = branches()
  let type = v.type
  if (!type && !local.some(b => classifyBranch(b).issue === Number(v.issue))) {
    if (!v.issue || !/^[1-9]\d*$/.test(v.issue)) fail('需要 --issue', 2)
    try {
      type = inferSliceTypeFromIssue(await queries.labels(v.issue))
    } catch (err) {
      if (signal.aborted) throw err
      fail('无法推导类型，请指定 --type', 2)
    }
  }
  const plan = resolveBranchPlan({ ...v, type, branches: local })
  const { branch } = plan
  let remoteBranches: string[] | undefined
  if (!v['dry-run'] && v.base === undefined && !deliveryBinding(cwd, branch) &&
      !MILESTONE_BRANCH_RE.test(trees[0]?.branch ?? '')) {
    const refs = await queries.remote(['ls-remote', '--heads', 'origin', 'refs/heads/milestone/*'])
    remoteBranches = refs.split('\n').map(line => line.split('\t')[1]?.slice('refs/heads/'.length) ?? '')
  }
  const { target: base, start: boundStart } = resolveDeliveryTarget(cwd, branch, v.base, remoteBranches)
  if (!MILESTONE_BRANCH_RE.test(base)) fail('INVALID_TARGET: --base milestone/<id>')
  const remoteRef = originTargetRef(base)
  const existing = trees.find(t => t.branch === branch)
  let path = existing?.worktree ?? null
  const exec = v.exec && !v['dry-run']
  if (!v['dry-run'] && existing && (existing.prunable || !existsSync(existing.worktree) || dirty(existing.worktree)))
    fail('WORKTREE_NOT_READY: 核对已绑定工作树 ' + existing.worktree)
  const newPath = resolve(root, '.worktrees', classifyBranch(branch).slug!)
  if (exec && !existing) {
    const parent = resolve(root, '.worktrees')
    if ((existsSync(parent) && !lstatSync(parent).isDirectory()) ||
        trees.some(t => t.worktree === newPath) || existsSync(newPath))
      fail('WORKTREE_PATH_IN_USE: ' + newPath)
  }

  if (!v['dry-run'] && plan.action === 'create') {
    const matches = await queries.remote(['ls-remote', '--heads', 'origin', 'refs/heads/*/issue-' + v.issue + '-*'])
    if (matches) fail('REMOTE_SLICE_EXISTS: 核对已有切片 ' + matches)
  }
  let start = boundStart
  if (!start) {
    if (!v['dry-run']) {
      await queries.remote(['fetch', '--no-tags', '--no-write-fetch-head', 'origin', '+refs/heads/' + base + ':' + remoteRef])
      completed.push('fetch ' + base)
    }
    const tip = refCommit(cwd, remoteRef) ??
      (v['dry-run'] && trees[0]?.branch === base ? refCommit(cwd, 'refs/heads/' + base) : undefined)
    if (!tip) fail('TARGET_MISSING: ' + remoteRef)
    const localBase = refCommit(cwd, 'refs/heads/' + base)
    if (plan.action === 'create' && localBase && !isAncestor(cwd, localBase, tip))
      fail('LOCAL_BASE_AHEAD: ' + base + ' 有远端未包含的提交；请先决定如何保留或纳入这些提交')
    if (plan.action === 'reuse' && !isAncestor(cwd, tip, 'refs/heads/' + branch))
      fail('UNBOUND_SLICE_BASE: 核对既有切片目标并同步 ' + base + ' 后再绑定')
    start = tip
    if (!v['dry-run']) {
      await bindDeliveryTarget(cwd, branch, base, start)
      completed.push('bind ' + branch + ' -> ' + base)
    }
  }
  if (exec && !existing) {
    const args = plan.action === 'create' ? ['-b', branch, newPath, start] : [newPath, branch]
    try { git('worktree', 'add', ...args) }
    catch (error) {
      if (branches().includes(branch)) completed.push('ref exists ' + branch)
      if (worktrees().some(t => t.worktree === newPath)) completed.push('worktree registered ' + newPath)
      throw error
    }
    path = newPath
    completed.push('worktree add ' + branch + ' ' + path)
    const [cmd, cmdArgs] = pnpmCommand(['run', 'worktree:setup'])
    const setupRes = await runProcess(cmd, cmdArgs, { cwd: path, stdin: 'ignore', stdout: 'stderr', stderr: 'inherit', signal })
    if (setupRes.outcome !== 'succeeded')
      fail('WORKTREE_SETUP_FAILED: 在 ' + path + ' 运行 pnpm run worktree:setup 后继续', setupRes.exitCode || 1)
    completed.push('worktree:setup')
  }
  return {
    ...plan, completed, base, start,
    head: plan.action === 'reuse' ? git('rev-parse', '--verify', 'refs/heads/' + branch) : start,
    existingWorktree: path,
  }
}
