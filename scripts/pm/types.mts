export type MilestoneStatus = 'draft' | 'active' | 'shipped'
export type WorkStatus = 'open' | 'verifying' | 'done'

export interface ArchAnchorRecord {
  kind: 'arch_anchor'
  file: string
  anchor: string
  heading: string
  lastCommitAt?: string
}

export interface MilestoneRecord {
  kind: 'milestone'
  file: string
  code: string
  title: string
  status: MilestoneStatus
  order: number
  releasedTag?: string
  goal: string
  nonGoals: string[]
  directions: string[]
}

export interface FeatureRecord {
  kind: 'feature'
  file: string
  line: number
  id: string
  milestone: string
  slug: string
  title: string
  arch: string[]
  accept: string
}

export interface WorkItemRecord {
  kind: 'work_item'
  file: string
  id: string
  title: string
  milestone: string
  feature: string
  status: WorkStatus
  arch: string[]
  ref?: string
  acDone: number
  acTotal: number
  hasEvidence: boolean
  sections: string[]
  activeBranch?: string
  branchConflict?: boolean
  lastCommitAt?: string
  external?: { prUrl?: string; ci?: string; issueState?: string }
}

export type PmRecord = ArchAnchorRecord | MilestoneRecord | FeatureRecord | WorkItemRecord
export interface PmCheckIssue {
  file: string
  line: number
  severity: 'error' | 'warning'
  reason: string
}
export const workSections = ['验收标准', '执行步骤（Tasks）', '验收证据'] as const
export const tracks = ['foundation', 'bugfix']
