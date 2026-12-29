import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { classifyBranch, SLUG_RE, SLICE_TYPES, collectFlowContext } from './flow-context.mts'
import { dirty, branches, fastForward, syncMain } from './lib/delivery-git.mts'
import { createSignalAbortController, runProcess, type ProcessResult } from './lib/process.mts'
import { fail, git, worktrees, pnpmCommand, cliOptions } from './lib/repo.mts'
import { doneErrors } from './pm/check.mts'
import { markdownFiles } from './pm/files.mts'
import { parseWorkItemMarkdown } from './pm/markdown.mts'

export { planSyncMainActions } from './lib/delivery-git.mts'

const QUERY_TIMEOUT_MS = 30_000
const WRITE_TIMEOUT_MS = 60_000

const nonInteractiveEnv = () => ({
  ...process.env,
  GIT_TERMINAL_PROMPT: '0',
  GH_PROMPT_DISABLED: '1',
})

function processError(command: string, res: ProcessResult): Error & { exitCode?: number } {
  const detail = res.stderr.trim() || res.error?.message || `${command} 失败 (${res.exitCode})`
  const err = new Error(detail) as Error & { exitCode?: number }
  if (res.outcome === 'cancelled' || res.outcome === 'timed_out') err.exitCode = res.exitCode
  return err
}

async function runGitRemote(args: string[], timeoutMs: number, signal?: AbortSignal) {
  const res = await runProcess('git', args, {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    env: nonInteractiveEnv(),
    timeoutMs,
    ...(signal ? { signal } : {}),
  })
  if (res.outcome !== 'succeeded') throw { result: res, error: processError('git', res) }
  return res.stdout.trimEnd()
}

async function runGhCmd(args: string[], timeoutMs: number, signal?: AbortSignal) {
  const res = await runProcess('gh', args, {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    env: nonInteractiveEnv(),
    timeoutMs,
    ...(signal ? { signal } : {}),
  })
  if (res.outcome !== 'succeeded') throw { result: res, error: processError('gh', res) }
  return res.stdout.trimEnd()
}

async function runGhJson<T = unknown>(args: string[], timeoutMs: number, signal?: AbortSignal): Promise<T> {
  const out = await runGhCmd(args, timeoutMs, signal)
  return JSON.parse(out) as T
}

function resolveLocalClosePolicy(root: string, issue: number): 'auto-on-merge' | 'human-verify' | undefined {
  for (const file of markdownFiles(root, 'docs/work')) {
    const item = parseWorkItemMarkdown(readFileSync(resolve(root, file), 'utf8'), file)
    const refIssue = /\/issues\/(\d+)\/?$/.exec(item.ref ?? '')?.[1]
    if (refIssue && Number(refIssue) === issue) {
      if (/^A\d+$/i.test(item.milestone)) return 'human-verify'
      return item.status === 'done' && !doneErrors(item).length ? 'auto-on-merge' : 'human-verify'
    }
  }
  return undefined
}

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

type ReviewPage = { data: { node: { reviewThreads: { nodes: { isResolved: boolean }[] } } } }
export function hasUnresolvedReviews(pages: ReviewPage[]) {
  return !pages.length || pages.some(p => p.data.node.reviewThreads.nodes.some(t => t.isResolved !== true))
}

type CheckStatus = 'unknown' | 'none' | 'failed' | 'pending' | 'passed' | 'skipped-only'
function checkRollup(checks: string[]): { status: CheckStatus; blockers: string[] } {
  if (!Array.isArray(checks)) return { status: 'unknown', blockers: ['CHECKS_UNKNOWN'] }
  if (!checks.length) return { status: 'none', blockers: ['CHECKS_NONE'] }
  const pending = checks.includes('pending')
  const failed = checks.some(c => !['pass', 'pending', 'skipped', 'neutral'].includes(c))
  const status = failed ? 'failed' : pending ? 'pending' : checks.includes('pass') ? 'passed' : 'skipped-only'
  const blockers = []
  if (pending) blockers.push('CHECKS_PENDING')
  if (failed) blockers.push('CHECKS_FAILED')
  if (status === 'skipped-only') blockers.push('CHECKS_SKIPPED_ONLY')
  return { status, blockers }
}
export const summarizeChecksStatus = (checks: string[]) => checkRollup(checks).status

type MergeInput = {
  branch: string; milestone: string; base: string; headSha: string; expectedHeadSha: string; checks: string[]
  review?: string; unresolved: boolean; mergeable: string; state?: string; draft?: boolean
}

export function evaluatePrMergeReadiness(input: MergeInput) {
  const { branch, milestone, base, headSha, expectedHeadSha, review, unresolved, mergeable, state = 'OPEN', draft } = input
  const checks = checkRollup(input.checks)
  const blockers = []
  if (base !== lockedBase(branch, milestone)) blockers.push('WRONG_BASE_BRANCH')
  if (!expectedHeadSha || headSha !== expectedHeadSha) blockers.push('HEAD_MOVED')
  blockers.push(...checks.blockers)
  if (review === 'CHANGES_REQUESTED' || review === 'REVIEW_REQUIRED') blockers.push(review)
  if (unresolved !== false) blockers.push('UNRESOLVED_THREADS')
  if (mergeable !== 'MERGEABLE') blockers.push(mergeable || 'UNKNOWN_MERGEABILITY')
  if (state !== 'OPEN' || draft) blockers.push('NOT_OPEN_FOR_MERGE')
  return { ready: !blockers.length, checksStatus: checks.status, blockers, method: 'merge', expectedHeadSha }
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

const retryable = new Set(['CHECKS_NONE', 'CHECKS_PENDING', 'UNKNOWN', 'REVIEW_REQUIRED',
  'MERGE_STATE_BLOCKED', 'MERGE_STATE_UNSTABLE', 'MERGE_STATE_UNKNOWN'])

function isProcessFailure(err: unknown): err is { result: ProcessResult; error: Error & { exitCode?: number } } {
  return Boolean(err && typeof err === 'object' && 'result' in err && 'error' in err)
}

async function readbackPr(ref: string, signal?: AbortSignal) {
  try {
    return await runGhJson<{ url?: string; state?: string; headRefName?: string; baseRefName?: string; mergeCommit?: { oid?: string } }>(
      ['pr', 'view', ref, '--json', 'url,state,headRefName,baseRefName,mergeCommit'],
      15_000,
      signal,
    )
  } catch {
    return null
  }
}

async function main(completed: string[], failures: string[], signal: AbortSignal) {
  const {
    values: v,
    positionals: [verb, sub, number, ...extra],
  } = parseArgs({
    allowPositionals: true,
    options: cliOptions(['issue', 'slug', 'type', 'base', 'interval', 'timeout'],
      ['exec', 'skip-check', 'allow-milestone', 'draft', 'cleanup', 'dry-run', 'json']),
  })
  if (extra.length || (verb !== 'pr' && sub) || (number && !/^[1-9]\d*$/.test(number)))
    fail('无效参数', 2)
  const commands: Record<string, string[]> = {
    start: ['issue', 'slug', 'type', 'base', 'exec'], push: ['skip-check', 'allow-milestone'], sync: ['cleanup'],
    'pr create': ['exec', 'draft', 'base'], 'pr status': ['base'],
    'pr watch': ['base', 'interval', 'timeout'], 'pr merge': ['base', 'exec'],
  }
  const key = [verb, sub].filter(Boolean).join(' ')
  const flags = Object.hasOwn(commands, key) ? commands[key] : undefined
  if (!flags || verb?.includes(' ') || (sub === 'create' && number) || Object.keys(v).some(k => !['json', 'dry-run', ...flags].includes(k)))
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
        const res = await runGhJson<{ labels: { name: string }[] }>(['issue', 'view', v.issue, '--json', 'labels'], QUERY_TIMEOUT_MS, signal)
        type = inferSliceTypeFromIssue(res.labels)
      } catch (err) {
        if (signal.aborted) throw isProcessFailure(err) ? err.error : err
        fail('无法推导类型，请指定 --type', 2)
      }
    }
    const plan = resolveBranchPlan({ ...v, type, branches: local })
    let path = trees.find(t => t.branch === plan.branch)?.worktree ?? null
    if (plan.action === 'create' && !dry) {
      if (base !== milestone && trees.some(t => t.branch === base))
        fail('BASE_IN_USE: 核对基线工作树')
      if (base === milestone) {
        try {
          await runGitRemote(['fetch', 'origin', base], QUERY_TIMEOUT_MS, signal)
        } catch (err) {
          throw isProcessFailure(err) ? err.error : err
        }
        completed.push('fetch ' + base)
        completed.push(fastForward(root, git('rev-parse', 'FETCH_HEAD')) + ' ' + base)
      } else {
        try {
          await runGitRemote(['fetch', 'origin', base + ':refs/heads/' + base], QUERY_TIMEOUT_MS, signal)
        } catch (err) {
          throw isProcessFailure(err) ? err.error : err
        }
        completed.push('sync ' + base)
      }
      if (v.exec) {
        path = resolve(root, '.worktrees', v.slug!)
        try { git('worktree', 'add', '-b', plan.branch, path, base) }
        catch (error) {
          if (branches().includes(plan.branch)) completed.push('ref exists ' + plan.branch)
          if (worktrees().some(t => t.worktree === path)) completed.push('worktree registered ' + path)
          throw error
        }
        completed.push('worktree add ' + plan.branch + ' ' + path)
        const [cmd, cmdArgs] = pnpmCommand(['run', 'worktree:setup'])
        const setupRes = await runProcess(cmd, cmdArgs, { cwd: path, stdin: 'ignore', stdout: 'stderr', stderr: 'inherit', signal })
        if (setupRes.outcome !== 'succeeded') throw processError('worktree:setup', setupRes)
        completed.push('worktree:setup')
      }
    }
    return {
      ...plan,
      completed,
      base,
      head: git('rev-parse', '--verify', plan.action === 'reuse' ? plan.branch : base),
      existingWorktree: path,
    }
  }
  if (verb === 'sync') return syncMain(trees, !!dry, !!v.cleanup, completed, failures, signal)
  const base = lockedBase(branch, milestone)
  if (verb === 'push') {
    if (!ctx.commitAllowed) fail(ctx.reasons.join(' ') + ': ' + ctx.actionCmd)
    if (ctx.role === 'milestone' && !v['allow-milestone']) fail('PUSH_BLOCKED: pnpm flow')
    if (git('status', '--porcelain', '-uall').length) fail('DIRTY_WORKTREE: git status')
    let remoteSha = ''
    try {
      remoteSha = (await runGitRemote(['ls-remote', '--heads', 'origin', 'refs/heads/' + branch], QUERY_TIMEOUT_MS, signal)).split(/\s/)[0] ?? ''
    } catch (err) {
      throw isProcessFailure(err) ? err.error : err
    }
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
      if (!v['skip-check']) {
        const [cmd, cmdArgs] = pnpmCommand(checkArgs)
        const checkRes = await runProcess(cmd, cmdArgs, { stdin: 'ignore', stdout: 'stderr', stderr: 'inherit', signal })
        if (checkRes.outcome !== 'succeeded') throw processError('check:fast', checkRes)
      }
      try {
        await runGitRemote(['push', '-u', 'origin', 'HEAD'], WRITE_TIMEOUT_MS, signal)
      } catch (err) {
        if (isProcessFailure(err) && err.result.outcome === 'timed_out') {
          let readback = ''
          try {
            const out = await runGitRemote(['ls-remote', '--heads', 'origin', 'refs/heads/' + branch], 15_000, signal)
            readback = out.split(/\s/)[0] ? `远端引用为 ${out.split(/\s/)[0]}` : '远端尚未出现该分支'
          } catch { readback = '远端读回不可用' }
          fail(`git push 超时（结果未知，未重试；${readback}，本地 HEAD=${head}）`, 124)
        }
        throw isProcessFailure(err) ? err.error : err
      }
    }
    return { branch, head, base, checkArgs: v['skip-check'] ? null : checkArgs }
  }
  if (verb !== 'pr') fail('需要 start、push、pr 或 sync', 2)
  if (v.base && v.base !== base) fail('WRONG_BASE_BRANCH: --base ' + base)
  if (sub === 'create') {
    const issue = classifyBranch(branch).issue
    const localPolicy = issue ? resolveLocalClosePolicy(process.cwd(), issue) : undefined
    let body = ''
    if (!localPolicy && issue) {
      try {
        body = (await runGhJson<{ body?: string }>(['issue', 'view', String(issue), '--json', 'body'], QUERY_TIMEOUT_MS, signal)).body ?? ''
      } catch (err) {
        throw isProcessFailure(err) ? err.error : err
      }
    }
    const closePolicy = localPolicy ?? body.match(
      /^[-*]?\s*`?close_policy`?\s*:\s*`?(auto-on-merge|human-verify)\b/m,
    )?.[1]
    const payload: ReturnType<typeof buildPrPayload> & { url?: string } = buildPrPayload({
      branch,
      milestone,
      base,
      ...(closePolicy ? { closePolicy } : {}),
      title: git('log', '-1', '--format=%s'),
      commits: git('log', '--format=- %s', base + '..HEAD'),
      draft: v.draft,
    })
    if (v.exec && !dry) {
      try {
        payload.url = await runGhCmd([
          'pr', 'create', '--head', branch, '--base', base, '--title', payload.title!,
          '--body', payload.body, ...(v.draft ? ['--draft'] : []),
        ], WRITE_TIMEOUT_MS, signal)
      } catch (err) {
        if (isProcessFailure(err) && err.result.outcome === 'timed_out') {
          const seen = await readbackPr(branch, signal)
          const hint = seen?.url ? `远端已读回 PR: ${seen.url} (${seen.state ?? 'unknown'})` : '远端读回未见对应 PR'
          fail(`gh pr create 超时（结果未知，未重试；${hint}）`, 124)
        }
        throw isProcessFailure(err) ? err.error : err
      }
    }
    return payload
  }
  if (!['merge', 'watch', 'status'].includes(sub ?? '')) fail('未知 PR 动作', 2)
  const interval = Number(v.interval ?? 30),
    timeout = Number(v.timeout ?? 1800)
  if (!(Number.isFinite(interval) && interval > 0 && Number.isFinite(timeout) && timeout >= 0))
    fail('无效轮询间隔', 2)
  const deadline = Date.now() + timeout * 1000
  let previous: string | undefined,
    lastResult: Record<string, unknown> | undefined,
    delay = interval
  for (;;) {
    if (signal.aborted) throw signal.reason
    const remainingMs = timeout === 0 ? QUERY_TIMEOUT_MS : deadline - Date.now()
    if (timeout > 0 && remainingMs <= 0) {
      process.exitCode = 3
      if (lastResult) return lastResult
      fail('PR_WATCH_TIMEOUT: 已达截止时间', 3)
    }
    const queryTimeoutMs = Math.min(QUERY_TIMEOUT_MS, remainingMs)
    let pr: {
      id: string; number: number; headRefOid: string; headRefName: string; isCrossRepository: boolean
      baseRefName: string; reviewDecision: string; mergeable: string; isDraft: boolean; state: string
      statusCheckRollup?: { conclusion?: string; state?: string; status?: string }[]; mergeStateStatus: string
    }
    let pages: ReviewPage[]
    try {
      pr = await runGhJson(['pr', 'view', number ?? branch, '--json',
        'id,number,headRefOid,headRefName,isCrossRepository,baseRefName,reviewDecision,mergeable,isDraft,state,statusCheckRollup,mergeStateStatus'],
        queryTimeoutMs, signal)
      if (pr.headRefName !== branch || pr.isCrossRepository) fail('WRONG_HEAD: 核对 PR')
      const remainingAfterPr = timeout === 0 ? QUERY_TIMEOUT_MS : deadline - Date.now()
      if (timeout > 0 && remainingAfterPr <= 0) {
        process.exitCode = 3
        if (lastResult) return lastResult
        fail('PR_WATCH_TIMEOUT: 已达截止时间', 3)
      }
      const query =
        'query($id:ID!,$endCursor:String){node(id:$id){... on PullRequest{reviewThreads(first:100,after:$endCursor){nodes{isResolved} pageInfo{hasNextPage endCursor}}}}}'
      pages = await runGhJson(['api', 'graphql', '--paginate', '--slurp', '-f', 'query=' + query, '-f', 'id=' + pr.id],
        Math.min(QUERY_TIMEOUT_MS, remainingAfterPr), signal)
    } catch (err) {
      if (signal.aborted) throw isProcessFailure(err) ? err.error : err
      if (sub === 'watch' && isProcessFailure(err) && err.result.outcome === 'timed_out') {
        process.exitCode = 3
        if (lastResult) return lastResult
        fail('PR_WATCH_TIMEOUT: ' + err.error.message, 3)
      }
      throw isProcessFailure(err) ? err.error : err
    }

    const facts = {
      checks: (pr.statusCheckRollup ?? []).map(normalizeCheckStatus), review: pr.reviewDecision,
      unresolved: hasUnresolvedReviews(pages), mergeable: pr.mergeable, base: pr.baseRefName,
      number: pr.number, headSha: pr.headRefOid,
    }
    const result = {
      ...facts, ...evaluatePrMergeReadiness({
        ...facts, branch, milestone, expectedHeadSha: head, state: pr.state, draft: pr.isDraft,
      }),
    }
    if (!['CLEAN', 'HAS_HOOKS'].includes(pr.mergeStateStatus)) {
      result.ready = false
      result.blockers.push('MERGE_STATE_' + pr.mergeStateStatus)
    }
    if (sub === 'status') return result
    if (sub === 'merge') {
      if (!result.ready) fail(result.blockers.join(', ') + '：pnpm delivery pr status')
      if (v.exec && !dry) {
        try {
          await runGhCmd(['pr', 'merge', String(pr.number), '--merge', '--match-head-commit', head], WRITE_TIMEOUT_MS, signal)
        } catch (err) {
          if (isProcessFailure(err) && err.result.outcome === 'timed_out') {
            const seen = await readbackPr(String(pr.number), signal)
            const hint = seen ? `远端读回状态=${seen.state ?? 'unknown'}${seen.mergeCommit?.oid ? `, mergeCommit=${seen.mergeCommit.oid}` : ''}` : '远端读回不可用'
            fail(`gh pr merge 超时（结果未知，未重试；${hint}）`, 124)
          }
          throw isProcessFailure(err) ? err.error : err
        }
      }
      return result
    }
    lastResult = result
    const state = JSON.stringify(result)
    if (result.ready) return result
    if (result.blockers.some(b => !retryable.has(b)) || Date.now() >= deadline) {
      process.exitCode = 3
      return result
    }
    if (previous && previous !== state) { process.exitCode = 3; return result }
    previous = state
    await sleep(Math.min(Math.max(0, deadline - Date.now()), delay * 1000), undefined, { signal })
    delay = Math.min(delay * 2, 120)
  }
}

if (import.meta.filename === resolve(process.argv[1] ?? '')) {
  const controller = createSignalAbortController()
  const completed: string[] = []
  const failures: string[] = []
  try {
    console.log(JSON.stringify(await main(completed, failures, controller.signal), null, process.argv.includes('--json') ? 0 : 2))
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (process.argv.includes('--json')) console.log(JSON.stringify({ error: message, completed, failures }))
    console.error(message)
    const code = (error as { exitCode?: number } | undefined)?.exitCode
    process.exitCode = controller.receivedSignal()
      ? controller.exitCode(2)
      : typeof code === 'number' && code !== 0
        ? code
        : 2
  } finally {
    if (controller.receivedSignal() && (!process.exitCode || process.exitCode === 0)) {
      process.exitCode = controller.exitCode(2)
    }
    controller.dispose()
  }
}
