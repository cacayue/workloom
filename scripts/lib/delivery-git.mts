import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, rmdirSync, lstatSync } from 'node:fs'
import { resolve } from 'node:path'
import { classifyBranch } from '../flow-context.mts'

export function fail(message: string, code = 1): never {
  throw Object.assign(new Error(message), { exitCode: code })
}
export const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd()
export const gh = (...args: string[]) => execFileSync('gh', args, { encoding: 'utf8' }).trimEnd()
export function planSyncMainActions({ dirty, merged, occupied }: { dirty?: boolean; merged: string[]; occupied: string[] }) {
  if (dirty) fail('DIRTY_MAIN: git status')
  return merged.filter(
    b => classifyBranch(b).role === 'slice' && classifyBranch(b).valid && !occupied.includes(b),
  )
}
export function worktrees() {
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
export const dirty = (path: string) => Boolean(git('-C', path, 'status', '--porcelain'))
export const branches = (...args: string[]) =>
  git('branch', ...args, '--format=%(refname:short)')
    .split('\n')
    .filter(Boolean)
export function fastForward(root: string, remote: string) {
  if (dirty(root)) fail('DIRTY_MAIN: git status')
  try {
    git('-C', root, 'merge', '--ff-only', remote)
    return git('-C',root,'rev-parse','HEAD') === git('rev-parse',remote) ? 'sync' : 'local-ahead'
  } catch {
    fail('NON_FAST_FORWARD: git status')
  }
}
export function syncMain(trees: ReturnType<typeof worktrees>, dry: boolean, cleanupRequested: boolean, completed: string[], failures: string[]) {
  const root = trees[0]!.worktree!, milestone = trees[0]!.branch!
  if (dirty(root)) fail('DIRTY_MAIN: git status')
  if (!dry) {
    git('fetch', 'origin', '--prune', '+refs/heads/*:refs/remotes/origin/*')
    completed.push('fetch origin --prune')
    for (const b of ['dev', 'main']) {
      try {
        git('fetch', 'origin', b + ':' + b)
        completed.push('sync '+b)
      } catch {
        failures.push('sync '+b)
        console.error('未更新 ' + b)
      }
    }
    if (classifyBranch(milestone).role === 'milestone') {
      completed.push(fastForward(root, 'origin/' + milestone)+' '+milestone)
    }
  }
  const remoteRef = 'refs/remotes/origin/' + milestone
  const baseline = git('rev-parse', '--verify', remoteRef)
  const tips = new Map(git('for-each-ref', '--merged='+baseline, '--format=%(refname:lstrip=2) %(objectname)', 'refs/heads/')
    .split('\n').filter(Boolean).map(line => line.split(' ') as [string, string]))
  const merged = [...tips.keys()]
  const candidates = cleanupRequested ? branches().filter(b => classifyBranch(b).issue && !merged.includes(b)).map(branch => {
    const tree = trees.find(t => t.branch === branch)
    if (tree) return { branch, state: tree.worktree?.includes('/.t3/worktrees/') ? 'host-owned-worktree' : 'occupied' }
    const sha = git('rev-parse', branch)
    try {
      const pr = JSON.parse(gh('pr','view',branch,'--json','state,isCrossRepository,headRefName,headRefOid,baseRefName,mergeCommit'))
      if (pr.state === 'MERGED' && !pr.isCrossRepository && pr.headRefName === branch && pr.baseRefName === milestone && pr.headRefOid === sha && pr.mergeCommit?.oid) {
        git('merge-base','--is-ancestor',pr.mergeCommit.oid,baseline)
        return { branch, sha, state: 'squashed-match' }
      }
      return { branch, sha, state: 'diverged' }
    } catch { return { branch, sha, state: 'unknown' } }
  }) : []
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
      if (worktrees().some(t => t.branch === branch)) fail('WORKTREE_IN_USE: '+branch)
      execFileSync('git', ['update-ref', '--stdin'], {input:
        'verify '+remoteRef+' '+baseline+'\ndelete refs/heads/'+branch+' '+tips.get(branch)+'\n'})
      completed.push('delete ref '+branch)
      const path = resolve(managed, classifyBranch(branch).slug!)
      if (directories.includes(path) && existsSync(path) && lstatSync(managed).isDirectory() && !worktrees().some(t => t.worktree === path)) {
        rmdirSync(path)
        completed.push('rmdir '+path)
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
