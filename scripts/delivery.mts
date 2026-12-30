import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { classifyBranch, collectFlowContext } from './flow-context.mts'
import { lockedBase, readPrReadiness, mergeVerifiedPr } from './lib/delivery-pr.mts'
import { QUERY_TIMEOUT_MS, WRITE_TIMEOUT_MS, runGitRemote, runGhCmd, runGhJson, isProcessFailure, readbackPr, processError } from './lib/delivery-remote.mts'
import { syncMain } from './lib/delivery-git.mts'
import { createSignalAbortController, runProcess } from './lib/process.mts'
import { fail, git, worktrees, pnpmCommand, cliOptions } from './lib/repo.mts'
import { doneErrors } from './pm/check.mts'
import { markdownFiles } from './pm/files.mts'
import { parseWorkItemMarkdown } from './pm/markdown.mts'

export { evaluatePrMergeReadiness, hasUnresolvedReviews, normalizeCheckStatus, summarizeChecksStatus } from './lib/delivery-pr.mts'
export { planSyncMainActions } from './lib/delivery-git.mts'

function findLocalWorkItem(root: string, issue: number) {
  const matches = markdownFiles(root, 'docs/work')
    .map(file => parseWorkItemMarkdown(readFileSync(resolve(root, file), 'utf8'), file))
    .filter(item => Number(/\/issues\/(\d+)\/?$/.exec(item.ref ?? '')?.[1]) === issue)
  if (matches.length > 1) fail('WORK_ITEM_AMBIGUOUS: #' + issue)
  return matches[0]
}

import { isAncestor, originTargetRef, refCommit, resolveDeliveryTarget } from './lib/delivery-target.mts'
import { startSlice } from './lib/delivery-start.mts'

export { inferSliceTypeFromIssue, resolveBranchPlan } from './lib/delivery-start.mts'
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

const retryable = new Set(['CHECKS_NONE', 'CHECKS_PENDING', 'UNKNOWN', 'REVIEW_REQUIRED',
  'MERGE_STATE_BLOCKED', 'MERGE_STATE_UNSTABLE', 'MERGE_STATE_UNKNOWN'])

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
    start: ['issue', 'slug', 'type', 'base', 'exec'], push: ['base', 'skip-check', 'allow-milestone'], sync: ['cleanup'],
    'pr create': ['exec', 'draft', 'base'], 'pr status': ['base'],
    'pr watch': ['base', 'interval', 'timeout'], 'pr merge': ['base', 'exec'],
  }
  const key = [verb, sub].filter(Boolean).join(' ')
  const flags = Object.hasOwn(commands, key) ? commands[key] : undefined
  if (!flags || verb?.includes(' ') || (sub === 'create' && number) || Object.keys(v).some(k => !['json', 'dry-run', ...flags].includes(k)))
    fail('无效命令或选项', 2)
  const trees = worktrees()
  const dry = v['dry-run']
  if (verb === 'sync') return syncMain(trees, !!dry, !!v.cleanup, completed, failures, signal)
  if (verb === 'start') return startSlice(v, trees, completed, signal, {
    remote: async args => runGitRemote(args, QUERY_TIMEOUT_MS, signal)
      .catch(err => { throw isProcessFailure(err) ? err.error : err }),
    labels: async issue => runGhJson<{ labels: { name: string }[] }>(
      ['issue', 'view', issue, '--json', 'labels'], QUERY_TIMEOUT_MS, signal,
    ).then(result => result.labels).catch(err => { throw isProcessFailure(err) ? err.error : err }),
  })
  const branch = git('branch', '--show-current') || null
  const info = classifyBranch(branch)
  if (!branch || !info.valid || info.role === 'protected') fail('INVALID_BRANCH: pnpm flow')
  const cwd = process.cwd()
  const delivery = info.role === 'slice' ? resolveDeliveryTarget(cwd, branch, v.base) : undefined
  if (delivery && info.issue) {
    const primary = trees[0]!.branch
    const item = findLocalWorkItem(cwd, info.issue)
    const locked = primary && classifyBranch(primary).role === 'milestone' ? primary : undefined
    if (!locked && !item) fail('WORK_ITEM_REQUIRED: #' + info.issue)
    if (!locked && !delivery.start && !v.base) fail('NO_ACTIVE_MILESTONE: 指定 --base')
    if ((locked && !delivery.start && locked !== delivery.target) ||
        (item && 'milestone/' + item.milestone.toLowerCase() !== delivery.target))
      fail('WRONG_BASE_BRANCH: 核对工作项与切片目标')
  }
  const milestone = delivery?.target ?? branch
  const base = lockedBase(branch, milestone)
  if (v.base !== undefined && v.base !== base) fail('WRONG_BASE_BRANCH: --base ' + base)
  const baseRef = delivery?.ref ?? (refCommit(cwd, originTargetRef(base)) ? originTargetRef(base) : base)
  const baseTip = refCommit(cwd, baseRef)
  const head = git('rev-parse', 'HEAD')

  async function verifyWriteTarget() {
    if (delivery) {
      const actual = resolveDeliveryTarget(cwd, branch, base)
      if (actual.start !== delivery.start || actual.ref !== baseRef) fail('BASE_DRIFT: 切片绑定已变化')
    }
    const remote = await runGitRemote(['ls-remote', '--exit-code', '--heads', 'origin', 'refs/heads/' + base], QUERY_TIMEOUT_MS, signal)
      .catch(err => { throw isProcessFailure(err) ? err.error : err })
    if (remote.split(/\s+/)[0] !== baseTip || refCommit(cwd, baseRef) !== baseTip)
      fail('BASE_DRIFT: git fetch origin，核对 ' + base + ' 后重试')
    if (delivery?.start && baseTip && !isAncestor(cwd, baseTip, head))
      fail('BASE_DRIFT: 切片未包含最新 ' + base + '，请核对并 rebase 后重试')
    if (git('branch', '--show-current') !== branch || git('rev-parse', 'HEAD') !== head)
      fail('HEAD_MOVED: 核对当前切片后重试')
  }

  if (verb === 'push') {
    const ctx = collectFlowContext(info.role === 'slice' ? { base } : {})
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
      if (!Number(git('rev-list', '--count', baseRef + '..HEAD')))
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
      await verifyWriteTarget()
      if (!v['skip-check']) {
        const [cmd, cmdArgs] = pnpmCommand(checkArgs)
        const checkRes = await runProcess(cmd, cmdArgs, { stdin: 'ignore', stdout: 'stderr', stderr: 'inherit', signal })
        if (checkRes.outcome !== 'succeeded') throw processError('check:fast', checkRes)
        await verifyWriteTarget()
        if (git('status', '--porcelain', '-uall').length) fail('DIRTY_WORKTREE: git status')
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
  if (sub === 'create') {
    const issue = classifyBranch(branch).issue
    const item = issue ? findLocalWorkItem(process.cwd(), issue) : undefined
    const localPolicy = item
      ? item.status === 'done' && !/^A\d+$/i.test(item.milestone) && !doneErrors(item).length ? 'auto-on-merge' : 'human-verify'
      : undefined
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
      commits: git('log', '--format=- %s', baseRef + '..HEAD'),
      draft: v.draft,
    })
    if (v.exec && !dry) {
      try {
        await verifyWriteTarget()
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
    const expected = { branch, milestone, head }
    let result: Awaited<ReturnType<typeof readPrReadiness>>
    try {
      result = await readPrReadiness(number ?? branch, expected, queryTimeoutMs, signal)
    } catch (err) {
      if (signal.aborted) throw isProcessFailure(err) ? err.error : err
      if (sub === 'watch' && isProcessFailure(err) && err.result.outcome === 'timed_out') {
        process.exitCode = 3
        if (lastResult) return lastResult
        fail('PR_WATCH_TIMEOUT: ' + err.error.message, 3)
      }
      throw isProcessFailure(err) ? err.error : err
    }
    if (sub === 'status') return result
    if (sub === 'merge') {
      if (v.exec && !dry) await verifyWriteTarget()
      if (result.canVerifyLocally) return v.exec && !dry ? mergeVerifiedPr(result, expected, signal) : result
      if (!result.ready) fail(result.blockers.join(', ') + '：pnpm delivery pr status')
      if (v.exec && !dry) {
        try {
          await runGhCmd(['pr', 'merge', String(result.number), '--merge', '--match-head-commit', head], WRITE_TIMEOUT_MS, signal)
        } catch (err) {
          if (isProcessFailure(err) && err.result.outcome === 'timed_out') {
            const seen = await readbackPr(String(result.number), signal)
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
