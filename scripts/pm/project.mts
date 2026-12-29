import type { PmRecord, WorkItemRecord } from './types.mts'

export function indexProject(records: PmRecord[]) {
  const milestones = records.filter(r => r.kind === 'milestone').sort((a, b) => a.order - b.order)
  const features = records.filter(r => r.kind === 'feature').sort((a, b) => a.line - b.line)
  const items = records.filter(r => r.kind === 'work_item')
  return { milestones, features, items,
    children: (milestone: string, feature: string) => items.filter(i => i.milestone === milestone && i.feature === feature) }
}

export function featureProgress(work: WorkItemRecord[]) {
  const done = work.filter(i => i.status === 'done').length
  const state = !work.length ? '待拆解' : done === work.length ? '工作项已完成' :
    work.some(i => i.status === 'verifying') ? '待验收' : done ? '部分完成' : '已拆解'
  return { done, state }
}
