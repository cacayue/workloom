import { pnpmCommand } from './pnpm-command.mts'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { existsSync, readdirSync, rmdirSync, lstatSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { setTimeout as sleep } from 'node:timers/promises'
import { classifyBranch, SLUG_RE, SLICE_TYPES, collectFlowContext } from './flow-context.mts'

function fail(message: string, code = 1): never {
  throw Object.assign(new Error(message), { exitCode: code })
}
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd()
const gh = (...args: string[]) => execFileSync('gh', args, { encoding: 'utf8' }).trimEnd()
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
function lockedBase(branch: string | null, milestone: string) {
  const info = classifyBranch(branch)
  if (info.role === 'milestone') return 'dev'
  if (info.valid && info.role === 'slice' && classifyBranch(milestone).role === 'milestone')
    return milestone
  fail('INVALID_BRANCH: pnpm flow')
}
export function buildPrPayload({
  branch,
  milestone,
  base,
  title,
  commits,
  closePolicy,
  draft = false,
}: { branch: string; milestone: string; base?: string; title?: string; commits?: string; closePolicy?: string; draft?: boolean | undefined }) {
  const target = lockedBase(branch, milestone)
  if (base && base !== target) fail('WRONG_BASE_BRANCH: --base ' + target)
  const { issue } = classifyBranch(branch)
  return {
    head: branch,
    base: target,
    title,
    body: [commits, issue && (closePolicy === 'auto-on-merge' ? 'Closes' : 'Refs') + ' #' + issue]
      .filter(Boolean)
      .join('\n\n'),
    draft,
  }
}
export function summarizeChecksStatus(checks: string[]) {
  if (!Array.isArray(checks)) return 'unknown'
  if (checks.length === 0) return 'none'
  if (checks.some(c => !['pass', 'pending', 'skipped', 'neutral'].includes(c))) return 'failed'
  if (checks.includes('pending')) return 'pending'
  if (checks.includes('pass')) return 'passed'
  return 'skipped-only'
}
export function evaluatePrMergeReadiness({
  branch,
  milestone,
  base,
  headSha,
  expectedHeadSha,
  checks,
  review,
  unresolved,
  mergeable,
  state = 'OPEN',
  draft = false,
}: { branch: string; milestone: string; base: string; headSha: string; expectedHeadSha: string; checks: string[]; review?: string; unresolved: boolean; mergeable: string; state?: string; draft?: boolean }) {
  const blockers = []
  if (base !== lockedBase(branch, milestone)) blockers.push('WRONG_BASE_BRANCH')
  if (!expectedHeadSha || headSha !== expectedHeadSha) blockers.push('HEAD_MOVED')
  const checksStatus = summarizeChecksStatus(checks)
  if (!Array.isArray(checks)) blockers.push('CHECKS_UNKNOWN')
  else {
    if (checks.includes('pending')) blockers.push('CHECKS_PENDING')
    if (checks.some(c => !['pass', 'pending', 'skipped', 'neutral'].includes(c)))
      blockers.push('CHECKS_FAILED')
  }
  if (review === 'CHANGES_REQUESTED' || review === 'REVIEW_REQUIRED') blockers.push(review)
  if (unresolved !== false) blockers.push('UNRESOLVED_THREADS')
  if (mergeable !== 'MERGEABLE') blockers.push(mergeable || 'UNKNOWN_MERGEABILITY')
  if (state !== 'OPEN' || draft) blockers.push('NOT_OPEN_FOR_MERGE')
  return { ready: !blockers.length, checksStatus, blockers, method: 'merge', expectedHeadSha }
}
export function normalizeCheckStatus(check: { conclusion?: string; state?: string; status?: string } | null) {
  const state = check?.conclusion || check?.state || check?.status || ''
  if (state === 'SUCCESS') return 'pass'
  if (state === 'SKIPPED') return 'skipped'
  if (state === 'NEUTRAL') return 'neutral'
  if (['PENDING', 'IN_PROGRESS', 'QUEUED', 'EXPECTED', 'WAITING', 'REQUESTED'].includes(state))
    return 'pending'
  return 'fail'
}
export function planSyncMainActions({ dirty, merged, occupied }: { dirty?: boolean; merged: string[]; occupied: string[] }) {
  if (dirty) fail('DIRTY_MAIN: git status')
  return merged.filter(
    b => classifyBranch(b).role === 'slice' && classifyBranch(b).valid && !occupied.includes(b),
  )
}
function worktrees() {
  return git('worktree', 'list', '--porcelain', '-z')
    .split('\0\0')
    .filter(Boolean)
    .map(record =>
      Object.fromEntries(
        record.split('\0').map(line => {
          const i = line.indexOf(' ')
          return [line.slice(0, i), line.slice(i + 1).replace(/^refs\/heads\//, '')]
        }),
      ),
    )
}
const dirty = (path: string) => Boolean(git('-C', path, 'status', '--porcelain'))
const branches = (...args: string[]) =>
  git('branch', ...args, '--format=%(refname:short)')
    .split('\n')
    .filter(Boolean)
function fastForward(root: string, remote: string) {
  if (dirty(root)) fail('DIRTY_MAIN: git status')
  try {
    git('-C', root, 'merge', '--ff-only', remote)
  } catch {
    fail('NON_FAST_FORWARD: git status')
  }
}
async function main() {
  const {
    values: v,
    positionals: [verb, sub, number, ...extra],
  } = parseArgs({
    allowPositionals: true,
    options: {
      'issue': { type: 'string' },
      'slug': { type: 'string' },
      'type': { type: 'string' },
      'base': { type: 'string' },
      'interval': { type: 'string' },
      'timeout': { type: 'string' },
      'exec': { type: 'boolean' },
      'skip-check': { type: 'boolean' },
      'allow-milestone': { type: 'boolean' },
      'draft': { type: 'boolean' },
      'cleanup': { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      'json': { type: 'boolean' },
    },
  })
  if (extra.length || (verb !== 'pr' && sub) || (number && !/^[1-9]\d*$/.test(number)))
    fail('无效参数', 2)
  const flags: Record<string, string[]> = {
    start: ['issue', 'slug', 'type', 'base', 'exec'],
    push: ['skip-check', 'allow-milestone'],
    sync: ['cleanup'],
    create: ['exec', 'draft', 'base'],
    status: ['base'],
    watch: ['base', 'interval', 'timeout'],
    merge: ['base', 'exec'],
  }
  const key = verb === 'pr' ? sub : verb
  if (
    !(verb === 'pr' ? ['create', 'status', 'watch', 'merge'] : ['start', 'push', 'sync']).includes(
      key ?? '',
    ) ||
    Object.keys(v).some(k => !['json', 'dry-run', ...flags[key!]!].includes(k)) ||
    (sub === 'create' && number)
  )
    fail('无效命令或选项', 2)
  const trees = worktrees(),
    root = trees[0]!.worktree!,
    milestone = trees[0]!.branch!
  const ctx = collectFlowContext(),
    branch = ctx.branch!,
    head = git('rev-parse', 'HEAD'),
    dry = v['dry-run']
  if (verb === 'start') {
    if (dirty(root)) fail('DIRTY_MAIN: git status')
    const base = v.base ?? milestone
    if (!v.base && classifyBranch(base).role !== 'milestone')
      fail('NO_ACTIVE_MILESTONE: 指定 --base')
    git('check-ref-format', '--branch', base)
    const local = branches()
    let type = v.type
    if (!type && !local.some(b => classifyBranch(b).issue === Number(v.issue))) {
      if (!v.issue || !/^[1-9]\d*$/.test(v.issue)) fail('需要 --issue', 2)
      try {
        type = inferSliceTypeFromIssue(
          JSON.parse(gh('issue', 'view', v.issue, '--json', 'labels')).labels,
        )
      } catch {
        fail('无法推导类型，请指定 --type', 2)
      }
    }
    const plan = resolveBranchPlan({ ...v, type, branches: local })
    let path = trees.find(t => t.branch === plan.branch)?.worktree ?? null
    if (plan.action === 'create' && !dry) {
      if (base !== milestone && trees.some(t => t.branch === base))
        fail('BASE_IN_USE: 核对基线工作树')
      if (base === milestone) {
        git('fetch', 'origin', base)
        fastForward(root, 'FETCH_HEAD')
      } else git('fetch', 'origin', base + ':refs/heads/' + base)
      if (v.exec) {
        path = resolve(root, '.worktrees', v.slug!)
        git('worktree', 'add', '-b', plan.branch, path, base)
        execFileSync(...pnpmCommand(['run', 'worktree:setup']), { cwd: path, stdio: ['ignore', 2, 2] })
      }
    }
    return {
      ...plan,
      base,
      head: git('rev-parse', '--verify', plan.action === 'reuse' ? plan.branch : base),
      existingWorktree: path,
    }
  }
  if (verb === 'sync') {
    if (dirty(root)) fail('DIRTY_MAIN: git status')
    if (!dry) {
      git('fetch', 'origin', '--prune')
      for (const b of ['dev', 'main']) {
        try {
          git('fetch', 'origin', b + ':' + b)
        } catch {
          console.error('未更新 ' + b)
        }
      }
      if (classifyBranch(milestone).role === 'milestone') fastForward(root, 'origin/' + milestone)
    }
    const merged = branches('--merged', milestone)
    const candidates = v.cleanup ? branches().filter(b => classifyBranch(b).issue && !merged.includes(b)).map(branch => {
      const tree = trees.find(t => t.branch === branch)
      if (tree) return { branch, state: tree.worktree?.includes('/.t3/worktrees/') ? 'host-owned-worktree' : 'occupied' }
      const sha = git('rev-parse', branch)
      try {
        const pr = JSON.parse(gh('pr','view',branch,'--json','state,isCrossRepository,headRefName,headRefOid,baseRefName,mergeCommit'))
        if (pr.state === 'MERGED' && !pr.isCrossRepository && pr.headRefName === branch && pr.baseRefName === milestone && pr.headRefOid === sha && pr.mergeCommit?.oid) {
          git('merge-base','--is-ancestor',pr.mergeCommit.oid,milestone)
          return { branch, sha, state: 'squashed-match' }
        }
        return { branch, sha, state: 'diverged' }
      } catch { return { branch, sha, state: 'unknown' } }
    }) : []
    const cleanup = v.cleanup
      ? planSyncMainActions({
          dirty: dirty(root),
          merged,
          occupied: trees.flatMap(t => t.branch ? [t.branch] : []),
        })
      : []
    // Only remove empty remnants of these slices; registered worktrees belong to their owners.
    const managed = resolve(root, '.worktrees')
    const directories =
      v.cleanup && existsSync(managed) && lstatSync(managed).isDirectory()
        ? cleanup
            .map(b => resolve(managed, classifyBranch(b).slug!))
            .filter(
              path =>
                !trees.some(t => t.worktree === path) &&
                existsSync(path) &&
                lstatSync(path).isDirectory() &&
                !readdirSync(path).length,
            )
        : []
    if (!dry && v.cleanup) {
      for (const path of new Set(directories)) rmdirSync(path)
      for (const b of cleanup) git('-C', root, 'branch', '-d', b)

    }
    return {
      base: milestone,
      dryRun: Boolean(dry),
      fetch: 'origin --prune',
      fastForward: [
        'dev',
        'main',
        ...(classifyBranch(milestone).role === 'milestone' ? [milestone] : []),
      ],
      cleanup,
      candidates,
      directories,
    }
  }
  const base = lockedBase(branch, milestone)
  if (verb === 'push') {
    if (!ctx.commitAllowed) fail(ctx.reasons.join(' ') + ': ' + ctx.actionCmd)
    if (ctx.role === 'milestone' && !v['allow-milestone']) fail('PUSH_BLOCKED: pnpm flow')
    if (git('status', '--porcelain', '-uall').length) fail('DIRTY_WORKTREE: git status')
    const remoteSha = git('ls-remote', '--heads', 'origin', 'refs/heads/' + branch).split(/\s/)[0]
    if (!remoteSha) {
      if (!Number(git('rev-list', '--count', base + '..HEAD')))
        fail('NO_UNPUSHED_COMMITS: git status')
    } else if (remoteSha === head) {
      fail('NO_UNPUSHED_COMMITS: git status')
    } else {
      try {
        git('merge-base', '--is-ancestor', remoteSha, 'HEAD')
      } catch {
        fail('REMOTE_DIVERGED: git fetch origin')
      }
    }
    const checkArgs = ['run', 'check:fast', '--base', base]
    if (!dry) {
      if (!v['skip-check']) execFileSync(...pnpmCommand(checkArgs), { stdio: ['ignore', 2, 2] })
      git('push', '-u', 'origin', 'HEAD')
    }
    return { branch, head, base, checkArgs: v['skip-check'] ? null : checkArgs }
  }
  if (verb !== 'pr') fail('需要 start、push、pr 或 sync', 2)
  if (v.base && v.base !== base) fail('WRONG_BASE_BRANCH: --base ' + base)
  if (sub === 'create') {
    const issue = classifyBranch(branch).issue
    const body = issue ? JSON.parse(gh('issue', 'view', String(issue), '--json', 'body')).body : ''
    const closePolicy = body.match(
      /^[-*]?\s*`?close_policy`?\s*:\s*`?(auto-on-merge|human-verify)\b/m,
    )?.[1]
    const payload: ReturnType<typeof buildPrPayload> & { url?: string } = buildPrPayload({
      branch,
      milestone,
      base,
      closePolicy,
      title: git('log', '-1', '--format=%s'),
      commits: git('log', '--format=- %s', base + '..HEAD'),
      draft: v.draft,
    })
    if (v.exec && !dry)
      payload.url = gh(
        'pr',
        'create',
        '--head',
        branch,
        '--base',
        base,
        '--title',
        payload.title!,
        '--body',
        payload.body,
        ...(v.draft ? ['--draft'] : []),
      )
    return payload
  }
  if (!['merge', 'watch', 'status'].includes(sub ?? '')) fail('未知 PR 动作', 2)
  const interval = Number(v.interval ?? 30),
    timeout = Number(v.timeout ?? 1800)
  if (!(Number.isFinite(interval) && interval > 0 && Number.isFinite(timeout) && timeout >= 0))
    fail('无效轮询间隔', 2)
  const deadline = Date.now() + timeout * 1000
  let previous,
    delay = interval
  for (;;) {
    const pr = JSON.parse(
      gh(
        'pr',
        'view',
        number ?? branch,
        '--json',
        'id,number,headRefOid,headRefName,isCrossRepository,baseRefName,reviewDecision,mergeable,isDraft,state,statusCheckRollup,mergeStateStatus',
      ),
    )
    if (pr.headRefName !== branch || pr.isCrossRepository) fail('WRONG_HEAD: 核对 PR')
    const query =
      'query($id:ID!,$endCursor:String){node(id:$id){... on PullRequest{reviewThreads(first:100,after:$endCursor){nodes{isResolved} pageInfo{hasNextPage endCursor}}}}}'
    const pages = JSON.parse(
      gh('api', 'graphql', '--paginate', '--slurp', '-f', 'query=' + query, '-f', 'id=' + pr.id),
    )
    const unresolved = pages.some((p: { data: { node: { reviewThreads: { nodes: { isResolved: boolean }[] } } } }) => p.data.node.reviewThreads.nodes.some(t => !t.isResolved))
    const checks = (pr.statusCheckRollup ?? []).map(normalizeCheckStatus)
    const result = {
      checks,
      review: pr.reviewDecision,
      unresolved,
      mergeable: pr.mergeable,
      base: pr.baseRefName,
      number: pr.number,
      headSha: pr.headRefOid,
      ...evaluatePrMergeReadiness({
        branch,
        milestone,
        base: pr.baseRefName,
        headSha: pr.headRefOid,
        expectedHeadSha: head,
        checks,
        review: pr.reviewDecision,
        unresolved,
        mergeable: pr.mergeable,
        state: pr.state,
        draft: pr.isDraft,
      }),
    }
    if (!['CLEAN', 'HAS_HOOKS'].includes(pr.mergeStateStatus)) {
      result.ready = false
      result.blockers.push('MERGE_STATE_' + pr.mergeStateStatus)
    }
    if (sub === 'status') return result
    if (sub === 'merge') {
      if (!result.ready) fail(result.blockers.join(', ') + '：pnpm delivery pr status')
      if (v.exec && !dry)
        gh('pr', 'merge', String(pr.number), '--merge', '--match-head-commit', head)
      return result
    }
    const state = JSON.stringify(result)
    if (result.ready) return result
    if (
      result.blockers.some(
        b =>
          ![
            'CHECKS_PENDING',
            'UNKNOWN',
            'REVIEW_REQUIRED',
            'MERGE_STATE_BLOCKED',
            'MERGE_STATE_UNSTABLE',
            'MERGE_STATE_UNKNOWN',
          ].includes(b),
      ) ||
      Date.now() >= deadline
    ) {
      process.exitCode = 3
      return result
    }
    if (previous && previous !== state) return result
    previous = state
    await sleep(Math.min(deadline - Date.now(), delay * 1000))
    delay = Math.min(delay * 2, 120)
  }
}
if (import.meta.filename === resolve(process.argv[1] ?? '')) {
  try {
    console.log(JSON.stringify(await main(), null, process.argv.includes('--json') ? 0 : 2))
  } catch (error) {
    console.error((error as Error).message)
    process.exitCode = (error as { exitCode?: number }).exitCode ?? 2
  }
}
