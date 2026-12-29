import { classifyBranch } from '../flow-context.mts'
import { fail, git } from './repo.mts'
import { verifyMergeTree, type MergeInputs } from './delivery-verify.mts'
import { QUERY_TIMEOUT_MS, WRITE_TIMEOUT_MS, runGitRemote, runGhJson, isProcessFailure, readbackPr } from './delivery-remote.mts'

export function lockedBase(branch: string | null, milestone: string) {
  const info = classifyBranch(branch)
  if (info.role === 'milestone') return 'dev'
  if (info.valid && info.role === 'slice' && classifyBranch(milestone).role === 'milestone')
    return milestone
  fail('INVALID_BRANCH: pnpm flow')
}

type ReviewPage = { data: { node: { reviewThreads: { nodes: { isResolved: boolean }[] } } } }
export function hasUnresolvedReviews(pages: ReviewPage[]) {
  return !pages.length || pages.some(p => p.data.node.reviewThreads.nodes.some(t => t.isResolved !== true))
}

type CheckStatus = 'unknown' | 'none' | 'failed' | 'pending' | 'passed' | 'skipped-only'
function checkRollup(checks: string[] | null): { status: CheckStatus; blockers: string[] } {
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
  branch: string; milestone: string; base: string; headSha: string; expectedHeadSha: string; checks: string[] | null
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

type ExpectedPr = { branch: string; milestone: string; head: string }
type PullRequest = {
  id: string; url: string; number: number; headRefOid: string; headRefName: string; isCrossRepository: boolean
  baseRefName: string; reviewDecision: string; mergeable: string; isDraft: boolean; state: string
  statusCheckRollup?: { conclusion?: string; state?: string; status?: string; name?: string; workflowName?: string }[]
  mergeStateStatus: string
}

export async function readPrReadiness(ref: string, expected: ExpectedPr, timeoutMs: number, signal: AbortSignal) {
  const { branch, milestone, head } = expected
  const deadline = Date.now() + timeoutMs
  const pr = await runGhJson<PullRequest>(['pr', 'view', ref, '--json',
    'id,url,number,headRefOid,headRefName,isCrossRepository,baseRefName,reviewDecision,mergeable,isDraft,state,statusCheckRollup,mergeStateStatus'],
    timeoutMs, signal)
  if (pr.headRefName !== branch || pr.isCrossRepository !== false) fail('WRONG_HEAD: 核对 PR')
  const query =
    'query($id:ID!,$endCursor:String){node(id:$id){... on PullRequest{reviewThreads(first:100,after:$endCursor){nodes{isResolved} pageInfo{hasNextPage endCursor}}}}}'
  const pages = await runGhJson<ReviewPage[]>(['api', 'graphql', '--paginate', '--slurp', '-f', 'query=' + query, '-f', 'id=' + pr.id],
    deadline - Date.now(), signal)
  const rollup = pr.statusCheckRollup
  const facts = {
    checks: Array.isArray(rollup) ? rollup.map(normalizeCheckStatus) : null,
    review: pr.reviewDecision, unresolved: hasUnresolvedReviews(pages), mergeable: pr.mergeable,
    base: pr.baseRefName, number: pr.number, headSha: pr.headRefOid,
  }
  const result = evaluatePrMergeReadiness({
    ...facts, branch, milestone, expectedHeadSha: head, state: pr.state, draft: pr.isDraft,
  })
  if (!['CLEAN', 'HAS_HOOKS'].includes(pr.mergeStateStatus))
    result.blockers.push('MERGE_STATE_' + pr.mergeStateStatus)

  const check = Array.isArray(rollup) && rollup.find(c => c?.workflowName === 'Check' && c.name === 'check')
  const milestoneSlice = classifyBranch(branch).role === 'slice' && classifyBranch(facts.base).role === 'milestone'
  if (milestoneSlice && !check && ['none', 'passed'].includes(result.checksStatus)) {
    const repo = githubOriginRepo(git('remote', 'get-url', 'origin'))
    if (pr.url?.toLowerCase() !== `https://github.com/${repo}/pull/${pr.number}`.toLowerCase())
      fail('WRONG_REPOSITORY: 核对 PR 与 origin')
    const missing = result.blockers.indexOf('CHECKS_NONE')
    if (missing !== -1) result.blockers.splice(missing, 1)
    result.blockers.push('LOCAL_VERIFY_REQUIRED')
  } else if ((facts.base === 'dev' || facts.base === 'main' || check) && result.checksStatus === 'passed'
    && (!check || normalizeCheckStatus(check) !== 'pass')) {
    result.blockers.push('CHECK_WORKFLOW_NOT_PASSED')
  }
  return {
    ...facts, ...result,
    ready: !result.blockers.length,
    canVerifyLocally: result.blockers.length === 1 && result.blockers[0] === 'LOCAL_VERIFY_REQUIRED',
  }
}

async function readOriginInputs(base: string, branch: string, signal: AbortSignal): Promise<MergeInputs> {
  const baseRef = 'refs/heads/' + base, headRef = 'refs/heads/' + branch
  const out = await runGitRemote(['ls-remote', '--refs', 'origin', baseRef, headRef], QUERY_TIMEOUT_MS, signal)
  const refs = new Map(out.split('\n').filter(Boolean).map(line => {
    const [sha, ref] = line.split('\t')
    return [ref, sha]
  }))
  const baseSha = refs.get(baseRef), headSha = refs.get(headRef)
  if (!baseSha || !headSha) fail('REMOTE_REFS_MISSING: 核对 origin 目标与来源')
  return { baseSha, headSha }
}

function githubOriginRepo(remote: string) {
  const repo = /^(?:git@github\.com:|ssh:\/\/git@github\.com\/|https:\/\/github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(remote)?.[1]
  if (!repo) fail('LOCAL_VERIFY_ORIGIN: 需要同仓 GitHub origin')
  return repo
}

export async function mergeVerifiedPr(result: Awaited<ReturnType<typeof readPrReadiness>>, expected: ExpectedPr, signal: AbortSignal) {
  const remote = git('remote', 'get-url', 'origin')
  const repo = githubOriginRepo(remote)
  const ref = 'https://github.com/' + repo + '/pull/' + result.number
  const initial = await readPrReadiness(ref, expected, QUERY_TIMEOUT_MS, signal)
  if (!initial.canVerifyLocally) fail('PR_CONDITIONS_CHANGED: ' + initial.blockers.join(', '))
  const inputs = await readOriginInputs(result.base, expected.branch, signal)
  if (inputs.headSha !== expected.head) fail('HEAD_MOVED: 核对 origin 来源')
  const tree = await verifyMergeTree(remote, inputs, signal)

  const latest = await readPrReadiness(ref, expected, QUERY_TIMEOUT_MS, signal)
  if (!latest.canVerifyLocally) fail('PR_CONDITIONS_CHANGED: ' + latest.blockers.join(', '))
  const current = await readOriginInputs(result.base, expected.branch, signal)
  if (current.headSha !== inputs.headSha) fail('HEAD_MOVED: 本地验证已失效')
  if (current.baseSha !== inputs.baseSha) fail('BASE_MOVED: 本地验证已失效')

  let merged: { merged: boolean; sha?: string; message?: string }
  try {
    merged = await runGhJson(['api', '--hostname', 'github.com', '--method', 'PUT',
      `repos/${repo}/pulls/${result.number}/merge`, '-f', 'merge_method=merge', '-f', 'sha=' + inputs.headSha],
      WRITE_TIMEOUT_MS, signal)
  } catch (error) {
    const seen = await readbackPr(ref)
    const hint = seen?.state === 'MERGED' ? '远端已合入 ' + (seen.mergeCommit?.oid ?? '（提交未知）') : '未确认远端已合入'
    const detail = isProcessFailure(error) ? error.error.message : String(error)
    fail(`LOCAL_MERGE_WRITE: ${detail}；${hint}；未重试`)
  }
  if (!merged.merged) fail('LOCAL_MERGE_REJECTED: ' + (merged.message ?? '远端拒绝合并'))
  try {
    if (!merged.sha) throw new Error('远端未返回合并提交')
    const commit = await runGhJson<{ tree: { sha: string }; parents: { sha: string }[] }>(
      ['api', '--hostname', 'github.com', `repos/${repo}/git/commits/${merged.sha}`], QUERY_TIMEOUT_MS, signal)
    if (commit.parents.length !== 2 || commit.parents[0]?.sha !== inputs.baseSha
      || commit.parents[1]?.sha !== inputs.headSha || commit.tree.sha !== tree)
      throw new Error('合并提交的父提交或树与已验证候选不一致')
  } catch (error) {
    fail(`LOCAL_MERGE_READBACK: 已合入 ${merged.sha ?? '（提交未知）'}；${isProcessFailure(error) ? error.error.message : String(error)}；已停止，未重试或回滚`)
  }
  return { ...result, ready: true, canVerifyLocally: false, blockers: [], localVerification: { ...inputs, tree }, mergeCommit: merged.sha }
}
