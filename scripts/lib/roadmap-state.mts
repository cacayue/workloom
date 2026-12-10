export const STATUS_META = {
  unplanned: { icon: '🟠', label: '🟠 待拆票' },
  verified: { icon: '✅', label: '✅ 已验落地' },
  'pending-verify': { icon: '🔵', label: '🔵 待验收' },
  'in-progress': { icon: '🔄', label: '🔄 进行中' },
  parked: { icon: '⏸', label: '⏸ 已挂起' },
  planned: { icon: '📋', label: '📋 待开工' },
}

export type Evidence = {issue: number; related_issues?: number[]; status?: string; code_status?: string; verify_status?: string}
export type IssueState = {state: string; labels: {name: string}[]; milestone?: {title: string} | null}
export const hasLabel = (issue: IssueState, name: string) => issue.labels.some(l => l.name === name)
export function isVerifiedStatus(verifyStatus: unknown) {
  return (
    typeof verifyStatus === 'string' &&
    /^verified(?:-[a-z0-9][a-z0-9-]*)?$/i.test(verifyStatus.trim())
  )
}

const covers = (p: Evidence, issue: number) => p.issue === issue || p.related_issues?.includes(issue)

function hasVerifiedPlanEvidence(slotArchived: Evidence[]) {
  return slotArchived.length > 0 && slotArchived.every(p => isVerifiedStatus(p.verify_status))
}

export function deriveOfflineSlotStatus(slot: {issues: number[]}, activePlans: Evidence[], archivedPlans: Evidence[]): keyof typeof STATUS_META {
  const slotActive = activePlans.filter(p => p.status !== 'draft' && slot.issues.some(n => covers(p, n)))
  if (slotActive.some(p => p.code_status === 'merged')) return 'pending-verify'
  if (slotActive.length > 0) return 'in-progress'
  const slotArchived = archivedPlans.filter(p => slot.issues.some(n => covers(p, n)))
  if (slotArchived.length === 0) return 'planned'
  const allArchived = slot.issues.every(n => slotArchived.some(p => covers(p, n)))
  if (allArchived && hasVerifiedPlanEvidence(slotArchived)) return 'verified'
  return allArchived || slotArchived.some(p => !isVerifiedStatus(p.verify_status))
    ? 'pending-verify'
    : 'planned'
}

function deriveOpenSlotStatus(openIssues: IssueState[], slotActive: Evidence[]) {
  const pendingVerify =
    openIssues.some(i => hasLabel(i, 'state:pending-verify')) ||
    slotActive.some(p => p.code_status === 'merged')
  if (pendingVerify) return 'pending-verify'
  if (openIssues.some(i => hasLabel(i, 'state:in-progress')) || slotActive.length > 0) return 'in-progress'
  if (openIssues.length > 0 && openIssues.every(i => hasLabel(i, 'state:parked'))) return 'parked'
  return 'planned'
}

export function deriveSlotStatus(slot: {issues: number[]}, remote: {issueMap: ReadonlyMap<number, IssueState>} | null, activePlans: Evidence[], archivedPlans: Evidence[]): keyof typeof STATUS_META {
  if (slot.issues.length === 0) return 'unplanned'
  const local = deriveOfflineSlotStatus(slot, activePlans, archivedPlans)
  if (!remote) return local
  const slotActive = activePlans.filter(p => p.status !== 'draft' && slot.issues.some(n => covers(p, n)))
  const bound = slot.issues.map(n => remote.issueMap.get(n)).filter(i => i !== undefined)
  const openIssues = bound.filter(i => i.state === 'OPEN')
  const allClosed = bound.length === slot.issues.length && bound.every(i => i.state === 'CLOSED')
  if (allClosed && slotActive.length === 0) {
    return local === 'verified' ? 'verified' : 'pending-verify'
  }
  if (!openIssues.length) return local
  return deriveOpenSlotStatus(openIssues, slotActive)
}

