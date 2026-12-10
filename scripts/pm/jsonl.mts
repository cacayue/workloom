import type { MilestoneStatus, PmRecord, WorkStatus } from './types.mts'

export function isWorkStatus(value: unknown): value is WorkStatus {
  return value === 'done' || value === 'open' || value === 'verifying'
}
export function isMilestoneStatus(value: unknown): value is MilestoneStatus {
  return value === 'active' || value === 'shipped' || value === 'draft'
}

function decode(value: unknown) {
  if (value === null || typeof value !== 'object') throw Error('记录必须是对象')
  const r = value as Record<string, unknown>
  const string = (v: unknown) => typeof v === 'string'
  const natural = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
  const list = (v: unknown) => Array.isArray(v) && v.every(string)
  const fields = (keys: string[], valid: (v: unknown) => boolean = string) => {
    for (const k of keys) if (!valid(r[k])) throw Error('缺少或无效字段：' + k)
  }
  fields(['file'])
  switch (r.kind) {
    case 'arch_anchor': fields(['anchor', 'heading']); break
    case 'milestone':
      fields(['code', 'title', 'goal'])
      fields(['status'], isMilestoneStatus)
      fields(['order'], natural)
      fields(['nonGoals', 'directions'], list)
      break
    case 'feature':
      fields(['id', 'milestone', 'slug', 'title', 'accept'])
      fields(['arch'], list)
      fields(['line'], natural)
      break
    case 'work_item':
      fields(['id', 'milestone', 'feature', 'title'])
      fields(['status'], isWorkStatus)
      fields(['hasEvidence'], v => typeof v === 'boolean')
      fields(['arch', 'sections'], list)
      fields(['acDone', 'acTotal'], natural)
      if (r.branchConflict !== undefined) fields(['branchConflict'], v => typeof v === 'boolean')
      break
    default: throw Error('未知记录类型：' + r.kind)
  }
  return r as unknown as PmRecord
}

export function parseJsonl(text: string): PmRecord[] {
  if (!text.trim()) throw Error('stdin:1: 空 JSONL 输入，请检查 pm:scan')
  return text.trimEnd().split('\n').map((line, i) => {
    try { return decode(JSON.parse(line)) }
    catch (error) { throw Error('stdin:' + (i + 1) + ': ' + (error as Error).message) }
  })
}
