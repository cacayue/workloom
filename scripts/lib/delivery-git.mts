import { existsSync, readdirSync, rmdirSync, lstatSync } from 'node:fs'
import { resolve } from 'node:path'
import { classifyBranch } from '../flow-context.mts'
import { runProcess } from './process.mts'
import { git, fail, worktrees } from './repo.mts'

const REMOTE_TIMEOUT_MS = 30_000
const nonInteractiveEnv = (extra?: Record<string, string>) => ({
  ...process.env,
  GIT_TERMINAL_PROMPT: '0',
  GH_PROMPT_DISABLED: '1',
  ...extra,
})

async function runGitCmd(args: string[], options: { timeoutMs?: number; signal?: AbortSignal; stdin?: string } = {}) {
  const res = await runProcess('git', args, {
    stdin: options.stdin ?? 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    env: nonInteractiveEnv(),
    ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  })
  if (res.outcome !== 'succeeded') {
    const err = new Error(res.stderr.trim() || res.error?.message || `git ${args[0] ?? ''} 失败 (${res.exitCode})`) as Error & { exitCode?: number }
    if (res.outcome === 'cancelled') err.exitCode = res.exitCode
    throw err
  }
  return res.stdout.trimEnd()
}

async function runGhJson<T = unknown>(args: string[], signal?: AbortSignal, timeoutMs = REMOTE_TIMEOUT_MS): Promise<T> {
  const res = await runProcess('gh', args, {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    env: nonInteractiveEnv(),
    timeoutMs,
    ...(signal ? { signal } : {}),
  })
  if (res.outcome !== 'succeeded') {
    const err = new Error(res.stderr.trim() || res.error?.message || `gh ${args[0] ?? ''} 失败 (${res.exitCode})`) as Error & { exitCode?: number }
    if (res.outcome === 'cancelled') err.exitCode = res.exitCode
    throw err
  }
  return JSON.parse(res.stdout) as T
}

export function planSyncMainActions({ dirty, merged, occupied }: { dirty?: boolean; merged: string[]; occupied: string[] }) {
  if (dirty) fail('DIRTY_MAIN: git status')
  return merged.filter(
    b => classifyBranch(b).role === 'slice' && classifyBranch(b).valid && !occupied.includes(b),
  )
}
export const dirty = (path: string) => Boolean(git('-C', path, 'status', '--porcelain'))
export const branches = (...args: string[]) =>
  git('branch', ...args, '--format=%(refname:short)')
    .split('\n')
    .filter(Boolean)
export function fastForward(root: string, remote: string) {
  if (dirty(root)) fail('DIRTY_MAIN: git status')
  try {
    git('-C', root, 'merge', '--ff-only', remote)
    return git('-C', root, 'rev-parse', 'HEAD') === git('rev-parse', remote) ? 'sync' : 'local-ahead'
  } catch {
    fail('NON_FAST_FORWARD: git status')
  }
}
export async function syncMain(
  trees: ReturnType<typeof worktrees>,
  dry: boolean,
  cleanupRequested: boolean,
  completed: string[],
  failures: string[],
  signal?: AbortSignal,
) {
  const root = trees[0]!.worktree!, milestone = trees[0]!.branch!
  if (dirty(root)) fail('DIRTY_MAIN: git status')
  if (!dry) {
    await runGitCmd(['fetch', 'origin', '--prune', '+refs/heads/*:refs/remotes/origin/*'], { timeoutMs: REMOTE_TIMEOUT_MS, ...(signal ? { signal } : {}) })
    completed.push('fetch origin --prune')
    for (const b of ['dev', 'main']) {
      if (signal?.aborted) throw signal.reason
      try {
        await runGitCmd(['fetch', 'origin', b + ':' + b], { timeoutMs: REMOTE_TIMEOUT_MS, ...(signal ? { signal } : {}) })
        completed.push('sync ' + b)
      } catch (error) {
        if (signal?.aborted) throw error
        failures.push('sync ' + b)
        console.error('未更新 ' + b)
      }
    }
    if (classifyBranch(milestone).role === 'milestone') {
      completed.push(fastForward(root, 'origin/' + milestone) + ' ' + milestone)
    }
  }
  const remoteRef = 'refs/remotes/origin/' + milestone
  const baseline = git('rev-parse', '--verify', remoteRef)
  const tips = new Map(git('for-each-ref', '--merged=' + baseline, '--format=%(refname:lstrip=2) %(objectname)', 'refs/heads/')
    .split('\n').filter(Boolean).map(line => line.split(' ') as [string, string]))
  const merged = [...tips.keys()]
  const candidates = []
  if (cleanupRequested) {
    for (const branch of branches().filter(b => classifyBranch(b).issue && !merged.includes(b))) {
      if (signal?.aborted) throw signal.reason
      const tree = trees.find(t => t.branch === branch)
      if (tree) {
        candidates.push({ branch, state: tree.worktree?.includes('/.t3/worktrees/') ? 'host-owned-worktree' : 'occupied' })
        continue
      }
      const sha = git('rev-parse', branch)
      try {
        const pr = await runGhJson<{ state?: string; isCrossRepository?: boolean; headRefName?: string; baseRefName?: string; headRefOid?: string; mergeCommit?: { oid?: string } }>(
          ['pr', 'view', branch, '--json', 'state,isCrossRepository,headRefName,headRefOid,baseRefName,mergeCommit'],
          signal,
        )
        if (pr.state === 'MERGED' && !pr.isCrossRepository && pr.headRefName === branch && pr.baseRefName === milestone && pr.headRefOid === sha && pr.mergeCommit?.oid) {
          git('merge-base', '--is-ancestor', pr.mergeCommit.oid, baseline)
          candidates.push({ branch, sha, state: 'squashed-match' })
        } else {
          candidates.push({ branch, sha, state: 'diverged' })
        }
      } catch (error) {
        if (signal?.aborted) throw error
        candidates.push({ branch, sha, state: 'unknown' })
      }
    }
  }
  const cleanup = cleanupRequested
    ? planSyncMainActions({
        dirty: dirty(root),
        merged,
        occupied: trees.flatMap(t => t.branch ? [t.branch] : []),
      })
    : []
  // Only remove empty remnants of these slices; registered worktrees belong to their owners.
  const managed = resolve(root, '.worktrees')
  const directories =
    cleanupRequested && existsSync(managed) && lstatSync(managed).isDirectory()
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
  if (!dry && cleanupRequested) {
    if (failures.length) fail('基线同步不完整；未执行清理')
    for (const branch of cleanup) {
      if (signal?.aborted) throw signal.reason
      if (worktrees().some(t => t.branch === branch)) fail('WORKTREE_IN_USE: ' + branch)
      await runGitCmd(['update-ref', '--stdin'], {
        stdin: 'verify ' + remoteRef + ' ' + baseline + '\ndelete refs/heads/' + branch + ' ' + tips.get(branch) + '\n',
        ...(signal ? { signal } : {}),
      })
      completed.push('delete ref ' + branch)
      const path = resolve(managed, classifyBranch(branch).slug!)
      if (directories.includes(path) && existsSync(path) && lstatSync(managed).isDirectory() && !worktrees().some(t => t.worktree === path)) {
        rmdirSync(path)
        completed.push('rmdir ' + path)
      }
    }
  }
  if (failures.length) process.exitCode = 1
  return {
    base: milestone, baseline,
    dryRun: Boolean(dry),
    completed, failures,
    fastForward: completed.filter(s => s.startsWith('sync ')).map(s => s.slice(5)),
    cleanup,
    candidates,
    directories,
  }
}
