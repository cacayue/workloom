export const STATUS_META = {
  unplanned: '🟠 待拆票',
  verified: '✅ 已验落地',
  'pending-verify': '🔵 待验收',
  'in-progress': '🔄 进行中',
  parked: '⏸ 已挂起',
  planned: '📋 待开工',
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

type Slot = {issues:number[]}
type Status = keyof typeof STATUS_META
export function deriveOfflineSlotStatus(slot: Slot, active: Evidence[], archived: Evidence[]): Status {
  return deriveSlotStatus(slot,null,active,archived)
}
export function deriveSlotStatus({issues}: Slot, remote: {issueMap: ReadonlyMap<number, IssueState>} | null, active: Evidence[], archived: Evidence[]): Status {
  if (!issues.length) return 'unplanned'
  const linked = (p:Evidence) => issues.some(n => covers(p,n))
  const plans = active.filter(p => p.status !== 'draft' && linked(p))
  const bound = issues.map(n => remote?.issueMap.get(n))
  const open = bound.filter(i => i?.state === 'OPEN')
  if (plans.some(p => p.code_status === 'merged') || open.some(i => hasLabel(i!, 'state:pending-verify'))) return 'pending-verify'
  if (plans.length || open.some(i => hasLabel(i!, 'state:in-progress'))) return 'in-progress'
  if (open.length) return open.every(i => hasLabel(i!, 'state:parked')) ? 'parked' : 'planned'
  const history = archived.filter(linked)
  if (history.some(p => !isVerifiedStatus(p.verify_status))) return 'pending-verify'
  if (issues.every(n => history.some(p => covers(p,n)))) return 'verified'
  return bound.every(i => i?.state === 'CLOSED') ? 'pending-verify' : 'planned'
}

export function stageSummaries(codes:string[], caps:{milestone:string;status:Status}[], current:string, forward:string[]) {
  return Object.fromEntries(codes.map((code,i) => {
    const slots = stageSlots(caps,code)
    const waveLabel = forward.includes(code) ? 'Forward Looking' : i < codes.indexOf(current) ? 'Shipped' : code === current ? 'Current (Now)' : 'Next'
    return [code, {waveLabel, completion: slots.filter(c => c.status === 'verified').length + ' / ' + slots.length,
      unsplit: slots.filter(c => c.status === 'unplanned').length}]
  }))
}
export type RoadmapSnapshot = {updatedAt:string; state:{current:string;warnings:string[];stages:ReturnType<typeof stageSummaries>;capabilities:Record<string,string>}}

export type Mile = {number: number; title: string; state: string; open_issues: number; closed_issues: number}
export type StageRemote = {expMiles: Mile[]; open: IssueState[]}
const codeOfMilestone = (m: Mile) => m.title.match(/^(M\d+(?:\.\d+)?)(?=$|[：:\s])/i)?.[1]?.toUpperCase() ?? null
type StageSlot = {milestone:string; status:Status}
export const stageSlots = <T extends StageSlot>(caps:T[], code:string) => caps.filter(c => c.milestone === code)
export function matchMilestone(code:string, milestones:Mile[]) {
  return milestones.find(m => codeOfMilestone(m) === code)
    ?? milestones.find(m => codeOfMilestone(m) === code.split('.')[0]) ?? null
}
function exactMilestone(code:string, remote:StageRemote|null) {
  return remote?.expMiles.find(m => codeOfMilestone(m) === code)
}
export const exactClosed = (code:string, remote:StageRemote|null) => exactMilestone(code,remote)?.state === 'closed'

export function pendingBefore(codes:string[], current:string, caps:StageSlot[], remote:StageRemote|null) {
  return codes.slice(0,codes.indexOf(current)).find(code => !exactClosed(code,remote) &&
    stageSlots(caps,code).some(c => c.status === 'pending-verify')) ?? current
}

export function activeStage(codes:string[], caps:StageSlot[], remote:StageRemote|null, branchCode?:string) {
  if (!remote && branchCode && codes.includes(branchCode)) return pendingBefore(codes,branchCode,caps,null)
  return codes.find(code => {
    const mile = exactMilestone(code,remote)
    if (mile?.state === 'closed') return false
    return stageSlots(caps,code).some(c => c.status !== 'verified') ||
      (mile && remote?.open.some(i => i.milestone?.title === mile.title && !hasLabel(i,'state:parked')))
  }) ?? codes.at(-1)!
}
