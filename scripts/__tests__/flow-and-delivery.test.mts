import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, it } from 'vitest'
import {
  collectFlowContext,
  classifyBranch,
  evaluateCommitGuard,
  evaluatePushGuard,
} from '../flow-context.mts'
import {
  inferSliceTypeFromIssue,
  resolveBranchPlan,
  buildPrPayload,
  evaluatePrMergeReadiness,
  normalizeCheckStatus,
  summarizeChecksStatus,
  planSyncMainActions,
} from '../delivery.mts'

const branch = 'feat/issue-84-delivery-tooling',
  milestone = 'milestone/m1.3'
it.each([
  't3/foo-bar',
  'docs/reference-refresh',
  'feat/issue-0-aa',
  'feat/issue-x-aa',
  'feature/issue-1-aa',
  ...['中文', 'ABC', 'a_b', 'a--b', 'a', 'a'.repeat(49)].map(s => 'feat/issue-1-' + s),
])('rejects %s', name => {
  expect(classifyBranch(name).valid).toBe(false)
  expect(evaluateCommitGuard(name, [], []).reasons).toContain('INVALID_SLICE_BRANCH')
})
it('parses valid branches and issue labels', () => {
  expect(classifyBranch(branch)).toMatchObject({
    issue: 84,
    type: 'feat',
    slug: 'delivery-tooling',
  })
  expect(classifyBranch(milestone).milestoneCode).toBe('m1.3')
  expect(inferSliceTypeFromIssue(['type:feature'])).toBe('feat')
  expect(inferSliceTypeFromIssue([{ name: 'type:bug' }])).toBe('fix')
  expect(() => inferSliceTypeFromIssue([])).toThrow('--type')
})
it('reuses one issue branch and refuses a split', () => {
  const opts = { issue: 76, type: 'docs', slug: 'plan', branches: [] }
  expect(resolveBranchPlan(opts)).toEqual({ action: 'create', branch: 'docs/issue-76-plan' })
  const existing = 'feat/issue-76-provider-policy'
  expect(resolveBranchPlan({ ...opts, branches: [existing] })).toEqual({
    action: 'reuse',
    branch: existing,
  })
  expect(() => resolveBranchPlan({ ...opts, branches: [existing, 'docs/issue-76-plan'] })).toThrow(
    'CONFLICT_MULTIPLE_BRANCHES',
  )
  expect(() => resolveBranchPlan({ ...opts, type: undefined })).toThrow('--type')
})
const root = { isWorktree: false }
it('requires an independent worktree unless explicitly overridden', () => {
  const guard = evaluateCommitGuard(branch, [], [], root)
  expect(guard.reasons).toContain('ROOT_SLICE_FORBIDDEN')
  expect(guard.actionCmd).toMatch(/^pnpm delivery start /)
  expect(evaluateCommitGuard(branch, [], [], { ...root, allowRootSlice: true }).commitAllowed).toBe(
    true,
  )
  expect(evaluateCommitGuard(branch, [], []).commitAllowed).toBe(true)
})
it.each(['main', 'dev'])('protects %s', b => {
  expect(evaluateCommitGuard(b, [], []).track).toBe('BLOCKED_PROTECTED')
  expect(evaluatePushGuard('HEAD 111 refs/heads/' + b + ' 000').pushAllowed).toBe(false)
})
const server = 'apps/server/src/main.ts'
function fixture(run: (cwd: string, git: (...args: string[]) => void) => void) {
  const root = mkdtempSync(join(tmpdir(), 'guard-'))
  const cwd = join(root, 'main')
  const git = (...args: string[]) => { execFileSync('git', ['-C', cwd, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', ...args]) }
  try {
    mkdirSync(cwd)
    git('init', '-q', '-b', milestone)
    for (const dir of ['apps/server', 'apps/desktop', 'packages/contracts']) {
      mkdirSync(join(cwd, dir), {recursive:true})
      writeFileSync(join(cwd, dir, 'package.json'), JSON.stringify({name:dir.split('/')[1]}))
    }
    for (const file of ['PROGRESS.md', 'docs/plans/README.md', server, 'apps/desktop/src/main.ts', 'packages/contracts/index.ts', 'scripts/example.mts']) {
      mkdirSync(dirname(join(cwd,file)), {recursive:true})
      writeFileSync(join(cwd,file), 'base')
    }
    git('add','.')
    git('commit','-qm','base')
    run(cwd,git)
  } finally { rmSync(root,{recursive:true,force:true}) }
}

it.each([
  {files:[server], count:1, track:'DIRECT_FIX'},
  {files:[server,'apps/desktop/src/main.ts'], count:2, track:'PR_REQUIRED'},
  {files:['packages/contracts/index.ts'], count:1, track:'PR_REQUIRED'},
  {files:['scripts/example.mts'], count:0, track:'PR_REQUIRED'},
])('routes $files to $track', ({files,count,track}) => fixture(cwd => {
  for (const file of files) writeFileSync(join(cwd,file),'changed')
  const context = collectFlowContext({cwd})
  expect(context.directPackages).toHaveLength(count)
  expect(context).toMatchObject({track,commitAllowed:track === 'DIRECT_FIX'})
}))
it.each(['PROGRESS.md', 'docs/plans/README.md'])('allows retirement of %s on a slice', file => {
  fixture((cwd,git) => {
    const slice = join(cwd,'../slice')
    git('worktree','add','-q','-b',branch,slice)
    execFileSync('git',['-C',slice,'rm',file])
    expect(collectFlowContext({cwd:slice,stagedOnly:true})).toMatchObject({
      files:[file], deletedFiles:[file], isWorktree:true, commitAllowed:true,
    })
  })
})
it.each([
  [[], false],
  [['docs/work/example.md'], false],
  [['scripts/example.mts'], false],
  [['docs/milestones/M1.5.md'], true],
  [['scripts/pm/view.mts'], true],
] as const)('guards slice roadmap changes with %j', (sources, allowed) => {
  expect(evaluateCommitGuard(branch, ['ROADMAP.md', ...sources], []).commitAllowed).toBe(allowed)
})
it('recognizes milestone closeout without skipping PM implementation checks', () => {
  const facts = ['ROADMAP.md', 'docs/work/example.md', 'docs/milestones/M1.5.md']
  expect(evaluateCommitGuard(milestone, facts, []).closeoutOnly).toBe(true)
  expect(evaluateCommitGuard(milestone, [...facts, 'scripts/pm/view.mts'], []).closeoutOnly).toBe(false)
})
it('guards non-deletion pushes', () => {
  const update = 'HEAD 111 refs/heads/' + branch + ' 000'
  expect(evaluatePushGuard(update, { branch, ...root }).blocked).toContain('ROOT_SLICE_FORBIDDEN')
  expect(evaluatePushGuard(update, { branch: 't3/foo' }).blocked).toContain('INVALID_SLICE_BRANCH')
  expect(evaluatePushGuard('HEAD 111 refs/heads/t3/sneaky 000', { branch }).blocked).toContain(
    'INVALID_SLICE_BRANCH',
  )
  expect(evaluatePushGuard(update, { branch }).pushAllowed).toBe(true)
  expect(
    evaluatePushGuard('(delete) 000 refs/heads/t3/old 111', { branch, ...root }).pushAllowed,
  ).toBe(true)
})
it('normalizes check rollup conclusions without disguising skipped or neutral as pass', () => {
  expect(normalizeCheckStatus({ conclusion: 'SUCCESS' })).toBe('pass')
  expect(normalizeCheckStatus({ conclusion: 'SKIPPED' })).toBe('skipped')
  expect(normalizeCheckStatus({ conclusion: 'NEUTRAL' })).toBe('neutral')
  expect(normalizeCheckStatus({ status: 'IN_PROGRESS' })).toBe('pending')
  expect(normalizeCheckStatus({ conclusion: 'FAILURE' })).toBe('fail')
})
it('summarizes check statuses distinctly and blocks merge on empty or skipped-only checks', () => {
  expect(summarizeChecksStatus([])).toBe('none')
  expect(summarizeChecksStatus(['skipped'])).toBe('skipped-only')
  expect(summarizeChecksStatus(['neutral'])).toBe('skipped-only')
  expect(summarizeChecksStatus(['skipped', 'neutral'])).toBe('skipped-only')
  expect(summarizeChecksStatus(['pass', 'skipped'])).toBe('passed')
  expect(summarizeChecksStatus(['skipped', 'pending'])).toBe('pending')
  expect(summarizeChecksStatus(['neutral', 'fail'])).toBe('failed')

  expect(evaluatePrMergeReadiness({ ...ready, checks: [] })).toMatchObject({
    ready: false,
    checksStatus: 'none',
    blockers: ['CHECKS_NONE'],
  })
  expect(evaluatePrMergeReadiness({ ...ready, checks: ['skipped'] })).toMatchObject({
    ready: false,
    checksStatus: 'skipped-only',
    blockers: ['CHECKS_SKIPPED_ONLY'],
  })
  expect(evaluatePrMergeReadiness({ ...ready, checks: ['neutral'] })).toMatchObject({
    ready: false,
    checksStatus: 'skipped-only',
    blockers: ['CHECKS_SKIPPED_ONLY'],
  })
  expect(evaluatePrMergeReadiness({ ...ready, checks: ['skipped', 'neutral'] })).toMatchObject({
    ready: false,
    checksStatus: 'skipped-only',
    blockers: ['CHECKS_SKIPPED_ONLY'],
  })
  expect(evaluatePrMergeReadiness({ ...ready, checks: ['pass'] })).toMatchObject({
    ready: true,
    checksStatus: 'passed',
    blockers: [],
  })
})
const ready = {
  branch,
  milestone,
  base: milestone,
  headSha: 'abc',
  expectedHeadSha: 'abc',
  checks: ['pass'],
  unresolved: false,
  mergeable: 'MERGEABLE',
}
it('locks merge commits and target base', () => {
  expect(evaluatePrMergeReadiness(ready)).toMatchObject({ ready: true, method: 'merge' })
  expect(() => buildPrPayload({ ...ready, base: 'dev' })).toThrow('WRONG_BASE_BRANCH')
})
it.each([
  [{ base: 'dev' }, 'WRONG_BASE_BRANCH'],
  [{ base: 'main' }, 'WRONG_BASE_BRANCH'],
  [{ branch: milestone, base: 'main' }, 'WRONG_BASE_BRANCH'],
  [{ headSha: 'def' }, 'HEAD_MOVED'],
  [{ checks: ['fail'] }, 'CHECKS_FAILED'],
  [{ checks: ['pending'] }, 'CHECKS_PENDING'],
  [{ unresolved: true }, 'UNRESOLVED_THREADS'],
  [{ review: 'CHANGES_REQUESTED' }, 'CHANGES_REQUESTED'],
  [{ mergeable: 'CONFLICTING' }, 'CONFLICTING'],
])('blocks %j', (change, reason) => {
  expect(evaluatePrMergeReadiness({ ...ready, ...change })).toMatchObject({
    ready: false,
    method: 'merge',
    blockers: [reason],
  })
})
it('only cleans merged, unoccupied slices', () => {
  const opts = { merged: [branch, 'fix/issue-42-done'], occupied: [branch, 'docs/issue-43-work'] }
  expect(planSyncMainActions(opts)).toEqual(['fix/issue-42-done'])
  expect(() => planSyncMainActions({ ...opts, dirty: true })).toThrow('DIRTY_MAIN')
})
