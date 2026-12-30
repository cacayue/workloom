import { fail, gitAt, worktrees, writeLocalGitConfig } from './repo.mts'

export const MILESTONE_BRANCH_RE = /^milestone\/(m\d+(?:\.\d+)?)$/

const remotePrefix = 'refs/remotes/origin/'
const bindingKey = (branch: string) => 'branch.' + branch + '.workloomDelivery'

function read(cwd: string, ...args: string[]) {
  try {
    return gitAt(cwd, ...args).trimEnd() || undefined
  } catch (err) {
    if ((err as { status?: number }).status === 1) return undefined
    throw err
  }
}

export const originTargetRef = (target: string) => remotePrefix + target
export const refCommit = (cwd: string, ref: string) =>
  read(cwd, 'rev-parse', '--verify', '--quiet', '--end-of-options', ref + '^{commit}')

export function isAncestor(cwd: string, ancestor: string, tip: string) {
  try {
    gitAt(cwd, 'merge-base', '--is-ancestor', ancestor, tip)
    return true
  } catch (err) {
    if ((err as { status?: number }).status === 1) return false
    throw err
  }
}

export function bindDeliveryTarget(cwd: string, branch: string, target: string, start: string) {
  return writeLocalGitConfig(cwd, bindingKey(branch), target + ' ' + start)
}

export const deliveryBinding = (cwd: string, branch: string) =>
  read(cwd, 'config', '--local', '--get-all', bindingKey(branch))

export function resolveDeliveryTarget(cwd: string, branch: string | null, explicit?: string, remoteBranches?: string[]) {
  const configured = branch ? deliveryBinding(cwd, branch) : undefined
  if (configured) {
    const [target, start, ...extra] = configured.split(' ')
    if (!target || !MILESTONE_BRANCH_RE.test(target) || !start || extra.length || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(start))
      fail('INVALID_TARGET_BINDING: ' + branch)
    if (explicit !== undefined && explicit !== target) fail('WRONG_BASE_BRANCH: --base ' + target)
    const tip = refCommit(cwd, originTargetRef(target))
    if (!tip) fail('TARGET_MISSING: ' + originTargetRef(target))
    if (!isAncestor(cwd, start, tip)) fail('BASE_DRIFT: ' + target + ' 不再包含起点 ' + start)
    return { target, ref: originTargetRef(target), start }
  }
  const primary = worktrees(cwd)[0]?.branch
  let target = explicit ?? (primary && MILESTONE_BRANCH_RE.test(primary) ? primary : undefined)
  if (target === undefined) {
    const candidates = (remoteBranches ?? gitAt(cwd, 'for-each-ref', '--format=%(refname:lstrip=3)', remotePrefix + 'milestone/')
      .trim().split('\n')).filter(ref => MILESTONE_BRANCH_RE.test(ref))
    if (candidates.length > 1) fail('AMBIGUOUS_TARGET: --base ' + candidates.join(', '))
    target = candidates[0]
  }
  if (!target) fail('NO_ACTIVE_MILESTONE: 指定 --base milestone/<id>')
  const remoteRef = originTargetRef(target)
  return { target, ref: refCommit(cwd, remoteRef) ? remoteRef : target, start: undefined }
}
